/**
 * [VI] Test tích hợp học thử (G2B-04) với Postgres thật: Giáo vụ gắn lead vào buổi sắp tới (lead sang "Hẹn test/học
 *      thử", GV của buổi được báo), không gắn trùng hay vào buổi đã nghỉ; GV dạy buổi thấy tên người học thử nhưng
 *      không có SĐT/email hay lối mở hồ sơ lead; GV lớp khác không thấy; chưa tới giờ thì chưa ghi nhận xét; ghi "có
 *      đến" kèm nhận xét chuyển lead sang "Đã test/học thử", báo người phụ trách; audit không có tên hay nhận xét; đã
 *      có nhận xét thì không bỏ được. Dữ liệu riêng, dọn sạch.
 * [EN] Trial lesson integration tests (G2B-04) against a real Postgres: staff attach a lead to an upcoming session
 *      (the lead moves to "scheduled", the session's teacher is notified), never twice nor to a cancelled session;
 *      the session's teacher sees the guest's name but no phone/email nor a lead link; another class's teacher sees
 *      nothing; no review before the start time; an "attended" review with a comment moves the lead to "tried" and
 *      notifies the assignee; audits carry no name or comment; reviewed trials cannot be removed. Own data, cleaned.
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
  bookTrial,
  cancelTrial,
  createLead,
  leadDetail,
  reviewTrial,
  sessionTrials,
  trialOverview,
  type LeadsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const HOUR = 60 * 60 * 1000;

describe.skipIf(!hasInfra)("trial lessons (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: LeadsDeps;
  let staff: SessionView;
  let teacher: SessionView;
  let otherTeacher: SessionView;
  let leadId = "";
  const phone = `09${String(randomInt(10_000_000, 99_999_999))}`;
  const users: string[] = [];
  let courseId = "";
  let classId = "";
  const sessions = { upcoming: "", started: "", cancelled: "" };
  let trialId = "";
  let startedTrialId = "";
  let seq = 0;

  async function newUser(role: "STAFF" | "TEACHER") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `ht${run}.${String(seq)}`,
        displayName: `Người thử học thử ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    if (role === "TEACHER") {
      await db.teacher.create({
        data: { userId: user.id, branchId, fullName: `GV học thử ${String(seq)}` },
      });
    }
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newSession(lessonNo: number, startsAt: Date, cancelled = false) {
    const teacherId = (await db.teacher.findUniqueOrThrow({ where: { userId: teacher.user.id } }))
      .id;
    const row = await db.classSession.create({
      data: {
        classId,
        lessonNo,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 1.5 * HOUR),
        teacherId,
        online: true,
        ...(cancelled ? { status: "CANCELLED", cancelledAt: new Date(), cancelReason: "Thử" } : {}),
      },
    });
    return row.id;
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
    deps = { db, transact: transactionRunner(db), now: () => new Date() };
    staff = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    otherTeacher = await newUser("TEACHER");
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const course = await db.course.create({
      data: {
        code: `HT${String(randomInt(1000, 9999))}`,
        name: `Khóa học thử ${run}`,
        level: "HSK2",
        sessionCount: 24,
        sessionMinutes: 90,
        createdById: staff.user.id,
      },
    });
    courseId = course.id;
    const now = Date.now();
    const created = await db.class.create({
      data: {
        branchId,
        courseId,
        name: `Lớp học thử ${run}`,
        mode: "ONLINE",
        startsOn: new Date(now - 7 * 24 * HOUR),
        endsOn: new Date(now + 90 * 24 * HOUR),
        minStudents: 1,
        maxStudents: 10,
        tuitionVnd: 3_000_000,
        status: "ACTIVE",
        openedOn: new Date(now - 7 * 24 * HOUR),
        slots: { create: [{ weekday: 2, startMinute: 18 * 60 + 30, durationMinutes: 90 }] },
      },
    });
    classId = created.id;
    sessions.upcoming = await newSession(5, new Date(now + 48 * HOUR));
    sessions.started = await newSession(4, new Date(now - HOUR / 2));
    sessions.cancelled = await newSession(6, new Date(now + 96 * HOUR), true);
    const lead = await createLead(deps, staff, {
      fullName: `Lead Học Thử ${run}`,
      phone,
      email: `hoc.thu.${run}@example.com`,
      birthYear: "",
      source: "FACEBOOK",
      need: "COMMUNICATION",
      preferredTime: "",
      note: "",
      assigneeId: staff.user.id,
      consentMethod: "IN_PERSON",
    });
    if (!lead.ok) throw new Error(JSON.stringify(lead));
    leadId = lead.leadId;
  });

  afterAll(async () => {
    await db.notification.deleteMany({ where: { userId: { in: users } } });
    await db.lead.deleteMany({ where: { createdById: { in: users } } });
    await db.classSession.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("blocks teachers from booking and from the lead's contact", async () => {
    expect(await bookTrial(deps, teacher, leadId, sessions.upcoming)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await trialOverview(deps, teacher, leadId)).toBeNull();
    expect(await leadDetail(deps, teacher, leadId)).toEqual({ ok: false, reason: "not_found" });
  });

  it("offers open sessions only and refuses cancelled or started ones", async () => {
    const overview = await trialOverview(deps, staff, leadId);
    const ours = overview?.options.filter((option) => option.classId === classId) ?? [];
    expect(ours.map((option) => option.sessionId)).toEqual([sessions.upcoming]);
    expect(await bookTrial(deps, staff, leadId, sessions.cancelled)).toEqual({
      ok: false,
      reason: "session_closed",
    });
    expect(await bookTrial(deps, staff, leadId, sessions.started)).toEqual({
      ok: false,
      reason: "session_closed",
    });
  });

  it("books a trial, moves the lead and notifies the teacher", async () => {
    const result = await bookTrial(deps, staff, leadId, sessions.upcoming);
    if (!result.ok) throw new Error(JSON.stringify(result));
    trialId = result.trialId;
    expect(result.movedTo).toBe("SCHEDULED");
    expect(await bookTrial(deps, staff, leadId, sessions.upcoming)).toEqual({
      ok: false,
      reason: "duplicate",
    });
    const notices = await db.notification.findMany({ where: { userId: teacher.user.id } });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.href).toBe(`/lich-hoc/${sessions.upcoming}/diem-danh`);
    expect(notices[0]?.body).not.toContain(phone);
    expect(notices[0]?.body).not.toContain("Lead Học Thử");
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "lead.trialBooked", resourceId: leadId },
    });
    expect(audit.metadata).toEqual({ trialId, sessionId: sessions.upcoming });
  });

  it("shows the teacher the name only, and nothing to another teacher", async () => {
    const view = await sessionTrials(deps, teacher, sessions.upcoming);
    expect(view?.guests).toEqual([
      {
        trialId,
        fullName: `Lead Học Thử ${run}`,
        status: "BOOKED",
        comment: null,
        reviewedAt: null,
        leadId: null,
      },
    ]);
    expect(JSON.stringify(view)).not.toContain(phone);
    expect(JSON.stringify(view)).not.toContain("example.com");
    expect(view?.blocker).toBe("not_started");
    expect(await sessionTrials(deps, otherTeacher, sessions.upcoming)).toBeNull();
    const staffView = await sessionTrials(deps, staff, sessions.upcoming);
    expect(staffView?.guests[0]?.leadId).toBe(leadId);
  });

  it("refuses a review before the start time or from another teacher", async () => {
    expect(
      await reviewTrial(deps, teacher, trialId, { outcome: "ATTENDED", comment: "Tốt" }),
    ).toEqual({ ok: false, reason: "not_started" });
    expect(
      await reviewTrial(deps, otherTeacher, trialId, { outcome: "ATTENDED", comment: "Tốt" }),
    ).toEqual({ ok: false, reason: "not_found" });
  });

  it("records the teacher's review, moves the lead and keeps audits free of text", async () => {
    // [VI] Gắn thẳng vào buổi đang học (Giáo vụ gắn trước giờ học, ở đây đặt dữ liệu tay).
    // [EN] Attach directly to the running session (staff book before class; here the row is set by hand).
    startedTrialId = (
      await db.trialLesson.create({
        data: { leadId, sessionId: sessions.started, createdById: staff.user.id },
      })
    ).id;
    expect(
      await reviewTrial(deps, teacher, startedTrialId, { outcome: "ATTENDED", comment: "" }),
    ).toEqual({ ok: false, reason: "invalid", errors: { comment: "required" } });
    const result = await reviewTrial(deps, teacher, startedTrialId, {
      outcome: "ATTENDED",
      comment: "Phát âm khá, nên vào lớp HSK 2",
    });
    expect(result).toEqual({ ok: true, sessionId: sessions.started, movedTo: "TRIED" });
    const lead = await db.lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("TRIED");
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "lead.trialReviewed", resourceId: leadId },
    });
    expect(audit.metadata).toEqual({ trialId: startedTrialId, outcome: "ATTENDED" });
    const notices = await db.notification.findMany({
      where: { userId: staff.user.id, title: "Có nhận xét học thử" },
    });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.body).not.toContain("Phát âm");
    const overview = await trialOverview(deps, staff, leadId);
    const reviewed = overview?.trials.find((trial) => trial.id === startedTrialId);
    expect(reviewed).toMatchObject({
      status: "ATTENDED",
      comment: "Phát âm khá, nên vào lớp HSK 2",
      canCancel: false,
    });
  });

  it("removes booked trials but keeps reviewed ones", async () => {
    expect(await cancelTrial(deps, staff, startedTrialId)).toEqual({
      ok: false,
      reason: "reviewed",
    });
    expect(await cancelTrial(deps, teacher, trialId)).toEqual({ ok: false, reason: "forbidden" });
    expect(await cancelTrial(deps, staff, trialId)).toEqual({ ok: true, leadId });
    expect(await db.trialLesson.count({ where: { leadId } })).toBe(1);
  });

  it("shows contact details to staff", async () => {
    const detail = await leadDetail(deps, staff, leadId);
    expect(detail.ok && detail.lead.phone).toBe(phone);
  });
});
