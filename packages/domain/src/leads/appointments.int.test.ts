/**
 * [VI] Test tích hợp lịch hẹn tuyển sinh (G2B-02) với Postgres thật: GV bị chặn; hẹn học thử chuyển lead "Mới" sang
 *      "Hẹn test/học thử", báo người được giao, audit không chứa ghi chú; người được nhắc phải là Chủ TT/Giáo vụ; tác
 *      vụ nhắc không gửi trước giờ, tới giờ gửi đúng một lần (chạy lại không gửi thêm), lời nhắc không có tên lead;
 *      đóng lịch "xong" ghi lần liên hệ, lịch đã đóng không đóng lại được; lịch hôm nay của tôi. Dữ liệu riêng, dọn sạch.
 * [EN] Enrolment appointment integration tests (G2B-02) against a real Postgres: teachers are blocked; booking a trial
 *      moves a "new" lead to "scheduled", notifies the assignee, and audits no notes; the assignee must be owner/staff;
 *      the reminder job sends nothing early and exactly once when due (reruns add nothing), with no lead name; closing
 *      as "done" records a contact and closed ones cannot close again; my appointments today. Own data, cleaned up.
 * @req Q, 7
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  bookAppointment,
  closeAppointment,
  createLead,
  leadAppointments,
  myAppointmentsToday,
  remindDueAppointments,
  type LeadsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const MINUTE_MS = 60_000;
const VN_OFFSET_MS = 7 * 60 * MINUTE_MS;

/** [VI] Ngày và giờ VN của một thời điểm. / [EN] The Vietnam-time day and clock of an instant. */
const vnSlot = (at: Date) => {
  const local = new Date(at.getTime() + VN_OFFSET_MS).toISOString();
  return { day: local.slice(0, 10), time: local.slice(11, 16) };
};

describe.skipIf(!hasInfra)("lead appointments (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let colleague: SessionView;
  let teacher: SessionView;
  let leadId = "";
  const users: string[] = [];
  let seq = 0;
  /** [VI] Mốc giờ giả, phút chẵn. / [EN] A fake clock on a whole minute. */
  const t0 = new Date(Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS);
  const depsAt = (at: Date): LeadsDeps => ({ db, transact: transactionRunner(db), now: () => at });

  async function newUser(role: "STAFF" | "TEACHER") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `lh${run}.${String(seq)}`,
        displayName: `Người thử lịch hẹn ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  beforeAll(async () => {
    db = getDb();
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    staff = await newUser("STAFF");
    colleague = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    const created = await createLead(depsAt(t0), staff, {
      fullName: `Lead Hẹn ${run}`,
      phone: `09${String(randomInt(10_000_000, 99_999_999))}`,
      email: "",
      birthYear: "",
      source: "ZALO",
      need: "COMMUNICATION",
      preferredTime: "",
      note: "",
      assigneeId: "",
      consentMethod: "PHONE",
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    leadId = created.leadId;
  });

  afterAll(async () => {
    await db.lead.deleteMany({ where: { createdById: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("blocks teachers", async () => {
    const slot = vnSlot(new Date(t0.getTime() + 60 * MINUTE_MS));
    expect(
      await bookAppointment(depsAt(t0), teacher, leadId, {
        kind: "CALLBACK",
        ...slot,
        note: "",
        assigneeId: teacher.user.id,
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await leadAppointments(depsAt(t0), teacher, leadId)).toBeNull();
  });

  it("rejects an assignee who is not owner or staff", async () => {
    const slot = vnSlot(new Date(t0.getTime() + 60 * MINUTE_MS));
    expect(
      await bookAppointment(depsAt(t0), staff, leadId, {
        kind: "CALLBACK",
        ...slot,
        note: "",
        assigneeId: teacher.user.id,
      }),
    ).toEqual({ ok: false, reason: "invalid", errors: { assigneeId: "invalid" } });
  });

  it("books a trial, moves the lead to scheduled, notifies the assignee, audits no note", async () => {
    const at = new Date(t0.getTime() + 30 * MINUTE_MS);
    const booked = await bookAppointment(depsAt(t0), staff, leadId, {
      kind: "TRIAL_LESSON",
      ...vnSlot(at),
      note: "Bí mật ghi chú thử",
      assigneeId: colleague.user.id,
    });
    if (!booked.ok) throw new Error(JSON.stringify(booked));
    expect(booked.movedTo).toBe("SCHEDULED");
    const lead = await db.lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("SCHEDULED");
    const appointment = await db.leadAppointment.findUniqueOrThrow({
      where: { id: booked.appointmentId },
    });
    expect(appointment).toMatchObject({ status: "PLANNED", at, remindedAt: null });
    const notices = await db.notification.findMany({ where: { userId: colleague.user.id } });
    expect(notices.map((n) => n.title)).toEqual(["Bạn có lịch hẹn tuyển sinh mới"]);
    const audits = await db.auditLog.findMany({
      where: { resourceType: "Lead", resourceId: leadId, action: { startsWith: "lead." } },
    });
    expect(audits.map((a) => a.action).sort()).toEqual([
      "lead.appointmentBooked",
      "lead.created",
      "lead.statusChanged",
    ]);
    expect(JSON.stringify(audits.map((a) => a.metadata))).not.toContain("Bí mật");
    const list = await leadAppointments(depsAt(t0), staff, leadId);
    expect(list?.map((row) => row.kind)).toEqual(["TRIAL_LESSON"]);
  });

  it("reminds nothing early, then exactly once when due, without the lead name", async () => {
    const early = await remindDueAppointments(depsAt(new Date(t0.getTime() + 29 * MINUTE_MS)));
    const mine = () => db.notification.findMany({ where: { userId: colleague.user.id } });
    expect((await mine()).filter((n) => n.title.startsWith("Đến giờ"))).toHaveLength(0);
    expect(early.reminded).toBeGreaterThanOrEqual(0);

    const due = depsAt(new Date(t0.getTime() + 30 * MINUTE_MS));
    await remindDueAppointments(due);
    await remindDueAppointments(due);
    const reminders = (await mine()).filter((n) => n.title.startsWith("Đến giờ"));
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.title).toMatch(/^Đến giờ học thử: lead TS-\d{6}$/);
    expect(`${reminders[0]?.title ?? ""} ${reminders[0]?.body ?? ""}`).not.toContain("Lead Hẹn");
    expect(reminders[0]?.href).toBe(`/quan-tri/tuyen-sinh/${leadId}`);
  });

  it("closes an appointment once and records the contact", async () => {
    const [row] = (await leadAppointments(depsAt(t0), staff, leadId)) ?? [];
    if (!row) throw new Error("missing appointment");
    const later = new Date(t0.getTime() + 90 * MINUTE_MS);
    expect(await closeAppointment(depsAt(later), staff, row.id, "LATER")).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(await closeAppointment(depsAt(later), staff, row.id, "DONE")).toEqual({
      ok: true,
      leadId,
    });
    expect(await closeAppointment(depsAt(later), staff, row.id, "CANCELLED")).toEqual({
      ok: false,
      reason: "closed",
    });
    const lead = await db.lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.lastContactAt).toEqual(later);
    const closed = await db.leadAppointment.findUniqueOrThrow({ where: { id: row.id } });
    expect(closed).toMatchObject({ status: "DONE", closedAt: later });
  });

  it("lists my planned appointments up to the end of today, overdue first", async () => {
    const soon = new Date(t0.getTime() + 5 * MINUTE_MS);
    const booked = await bookAppointment(depsAt(t0), staff, leadId, {
      kind: "CALLBACK",
      ...vnSlot(soon),
      note: "",
      assigneeId: staff.user.id,
    });
    if (!booked.ok) throw new Error(JSON.stringify(booked));
    expect(booked.movedTo).toBeNull();
    const list = await myAppointmentsToday(depsAt(new Date(soon.getTime() + MINUTE_MS)), staff);
    expect(list.map((row) => [row.id, row.overdue])).toEqual([[booked.appointmentId, true]]);
    expect(await myAppointmentsToday(depsAt(t0), teacher)).toEqual([]);
  });
});
