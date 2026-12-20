/**
 * [VI] Test tích hợp tuyển sinh (G2B-01) với Postgres thật: GV/HV bị chặn; Giáo vụ thêm lead có ghi đồng ý lưu dữ liệu,
 *      audit không chứa họ tên/SĐT; giao cho người khác thì người đó nhận thông báo; trùng SĐT phải bấm "Vẫn lưu"; đổi
 *      trạng thái ghi lần liên hệ cuối, không đặt tay "Đã đăng ký", "Không đăng ký" cần lý do; lọc "của tôi", tìm theo
 *      mã; tác vụ dọn chỉ xóa lead chưa đăng ký có lần liên hệ cuối quá 12 tháng. Dữ liệu riêng mỗi lần chạy, dọn sạch.
 * [EN] Enrolment integration tests (G2B-01) against a real Postgres: teachers/students are blocked; staff add leads with
 *      the consent recorded and audits hold no name/phone; assigning to someone else notifies them; a duplicate phone
 *      needs "Save anyway"; status changes record the last contact, "enrolled" cannot be set by hand and "lost" needs a
 *      reason; "mine" filter and code search; the sweep deletes only non-enrolled leads last contacted over 12 months
 *      ago. Each run uses and cleans its own data.
 * @req Q, 8.1, 7
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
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
  changeLeadStatus,
  createLead,
  leadDetail,
  leadList,
  sweepLeads,
  updateLead,
  type LeadInput,
  type LeadsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY_MS = 24 * 60 * 60 * 1000;
const phone = () => `09${String(randomInt(10_000_000, 99_999_999))}`;

describe.skipIf(!hasInfra)("leads (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: LeadsDeps;
  let staff: SessionView;
  let colleague: SessionView;
  let teacher: SessionView;
  const users: string[] = [];
  let seq = 0;
  const mainPhone = phone();

  async function newUser(role: "STAFF" | "TEACHER") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `ld${run}.${String(seq)}`,
        displayName: `Người thử tuyển sinh ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  const input = (over: Partial<LeadInput> = {}): LeadInput => ({
    fullName: `Lead Thử ${run}`,
    phone: mainPhone,
    email: "",
    birthYear: "2000",
    source: "FACEBOOK",
    need: "HSK",
    preferredTime: "Tối T2, T4",
    note: "",
    assigneeId: "",
    consentMethod: "PHONE",
    ...over,
  });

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
    colleague = await newUser("STAFF");
    teacher = await newUser("TEACHER");
  });

  afterAll(async () => {
    await db.lead.deleteMany({ where: { createdById: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("blocks teachers", async () => {
    expect(await leadList(deps, teacher, {})).toEqual({ ok: false, reason: "forbidden" });
    expect(await createLead(deps, teacher, input())).toEqual({ ok: false, reason: "forbidden" });
  });

  it("creates a lead with consent, notifies the assignee, audits without identities", async () => {
    const before = Date.now();
    const created = await createLead(deps, staff, input({ assigneeId: colleague.user.id }));
    if (!created.ok) throw new Error(JSON.stringify(created));
    const row = await db.lead.findUniqueOrThrow({ where: { id: created.leadId } });
    expect(row).toMatchObject({
      status: "NEW",
      consentMethod: "PHONE",
      assigneeId: colleague.user.id,
      phone: mainPhone,
    });
    expect(row.consentAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    const notices = await db.notification.findMany({ where: { userId: colleague.user.id } });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.href).toBe(`/quan-tri/tuyen-sinh/${created.leadId}`);
    expect(notices[0]?.body).not.toContain(mainPhone);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "lead.created", resourceId: created.leadId },
    });
    expect(JSON.stringify(audit.metadata)).not.toContain(run);
    expect(JSON.stringify(audit.metadata)).not.toContain(mainPhone);

    const detail = await leadDetail(deps, staff, created.leadId);
    if (!detail.ok) throw new Error(detail.reason);
    expect(detail.lead.code).toMatch(/^TS-\d{6,}$/);
    expect(detail.lead.assigneeName).toContain("Người thử tuyển sinh");
    expect(detail.lead.purgeOn?.getUTCFullYear()).toBe(row.lastContactAt.getUTCFullYear() + 1);
    expect(await leadDetail(deps, teacher, created.leadId)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("warns on a duplicate phone until saved anyway", async () => {
    const twin = await createLead(deps, staff, input({ fullName: `Lead Trùng ${run}` }));
    expect(twin).toMatchObject({ ok: false, reason: "duplicate" });
    const forced = await createLead(deps, staff, {
      ...input({ fullName: `Lead Trùng ${run}` }),
      allowDuplicate: true,
    });
    expect(forced.ok).toBe(true);
  });

  it("changes status, records the last contact and guards enrol/lost", async () => {
    const created = await createLead(
      deps,
      staff,
      input({ phone: phone(), fullName: `Lead Trạng Thái ${run}` }),
    );
    if (!created.ok) throw new Error(JSON.stringify(created));
    const id = created.leadId;
    await db.lead.update({
      where: { id },
      data: { lastContactAt: new Date(Date.now() - 100 * DAY_MS) },
    });
    expect(await changeLeadStatus(deps, staff, id, { status: "CONTACTED" })).toEqual({ ok: true });
    const contacted = await db.lead.findUniqueOrThrow({ where: { id } });
    expect(Date.now() - contacted.lastContactAt.getTime()).toBeLessThan(60_000);
    expect(await changeLeadStatus(deps, staff, id, { status: "ENROLLED" })).toEqual({
      ok: false,
      reason: "manual_enroll",
    });
    expect(await changeLeadStatus(deps, staff, id, { status: "LOST" })).toEqual({
      ok: false,
      reason: "reason_required",
    });
    expect(
      await changeLeadStatus(deps, staff, id, { status: "LOST", lostReason: "PRICE" }),
    ).toEqual({ ok: true });
    expect(await db.lead.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "LOST",
      lostReason: "PRICE",
    });
    expect(await changeLeadStatus(deps, staff, id, { status: "CONTACTED" })).toEqual({ ok: true });
    expect(await db.lead.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: "CONTACTED",
      lostReason: null,
    });

    const edited = await updateLead(deps, staff, id, input({ phone: mainPhone, note: "Gọi lại" }));
    expect(edited).toMatchObject({ ok: false, reason: "duplicate" });
    const kept = await updateLead(deps, staff, id, {
      ...input({ phone: contacted.phone ?? "", fullName: "Lead Đã Sửa", note: "Gọi lại" }),
    });
    expect(kept).toEqual({ ok: true, leadId: id });
    expect(await db.auditLog.count({ where: { action: "lead.updated", resourceId: id } })).toBe(1);
  });

  it("filters mine and finds by code", async () => {
    const mine = await leadList(deps, colleague, { mine: true });
    if (!mine.ok) throw new Error(mine.reason);
    expect(mine.view.rows.map((row) => row.fullName)).toEqual([`Lead Thử ${run}`]);
    expect(mine.view.counts.NEW).toBe(1);
    const code = mine.view.rows[0]?.code ?? "";
    const found = await leadList(deps, staff, { q: code.toLowerCase() });
    if (!found.ok) throw new Error(found.reason);
    expect(found.view.rows.map((row) => row.code)).toEqual([code]);
  });

  it("purges only non-enrolled leads last contacted over 12 months ago", async () => {
    const base = {
      source: "ZALO" as const,
      need: "WORK" as const,
      consentAt: new Date(),
      consentMethod: "PAPER" as const,
      createdById: staff.user.id,
    };
    const old = new Date();
    old.setUTCMonth(old.getUTCMonth() - 12);
    old.setUTCDate(old.getUTCDate() - 1);
    const recent = new Date();
    recent.setUTCMonth(recent.getUTCMonth() - 11);
    const [stale, fresh, enrolled] = await Promise.all([
      db.lead.create({
        data: { ...base, fullName: `Cũ ${run}`, phone: phone(), lastContactAt: old },
      }),
      db.lead.create({
        data: { ...base, fullName: `Mới ${run}`, phone: phone(), lastContactAt: recent },
      }),
      db.lead.create({
        data: {
          ...base,
          fullName: `Đã học ${run}`,
          phone: phone(),
          lastContactAt: old,
          status: "ENROLLED",
          studentId: randomUUID(),
        },
      }),
    ]);
    const swept = await sweepLeads(deps);
    expect(swept.deleted).toBeGreaterThanOrEqual(1);
    expect(await db.lead.count({ where: { id: stale.id } })).toBe(0);
    expect(await db.lead.count({ where: { id: { in: [fresh.id, enrolled.id] } } })).toBe(2);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "lead.purged" },
      orderBy: { occurredAt: "desc" },
    });
    expect(audit.actorKind).toBe("system");
  });
});
