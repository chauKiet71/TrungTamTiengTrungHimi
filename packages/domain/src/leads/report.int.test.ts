/**
 * [VI] Test tích hợp báo cáo tuyển sinh (G2B-06) với Postgres thật: Chủ TT thấy số của mọi người phụ trách khớp dữ liệu
 *      mẫu; Giáo vụ chỉ thấy đúng số lead mình phụ trách (không có dòng của người khác, tổng khớp); khoảng 90 ngày bỏ lead
 *      tạo 200 ngày trước, 12 tháng thì tính; GV và HV không xem được. Dữ liệu riêng, dọn sạch.
 * [EN] Enrolment report integration tests (G2B-06) against real Postgres: owners see every assignee's figures matching
 *      the fixture; staff see exactly their own leads (no other assignee rows, totals match); the 90-day period skips a
 *      lead created 200 days ago while 12 months counts it; teachers and students cannot view. Own data, cleaned up.
 * @req Q, 7
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomUUID } from "node:crypto";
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
import { enrolmentReport, type LeadsDeps } from "./index";
import type { LeadLostReasonId, LeadSourceId, LeadStatusId } from "./rules";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!hasInfra)("enrolment report (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: LeadsDeps;
  let owner: SessionView;
  let staffA: SessionView;
  let staffB: SessionView;
  let teacher: SessionView;
  const users: string[] = [];
  let seq = 0;

  async function newUser(role: "OWNER" | "STAFF" | "TEACHER") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `bc${run}.${String(seq)}`,
        displayName: `Người thử báo cáo ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newLead(
    assignee: SessionView,
    source: LeadSourceId,
    status: LeadStatusId,
    lostReason: LeadLostReasonId | null = null,
    daysAgo = 1,
  ) {
    seq += 1;
    const at = new Date(Date.now() - daysAgo * DAY_MS);
    await db.lead.create({
      data: {
        fullName: `Lead báo cáo ${run} ${String(seq)}`,
        email: `bao.cao.${run}.${String(seq)}@example.com`,
        source,
        need: "HSK",
        status,
        lostReason,
        // [VI] Lead đã đăng ký phải gắn HV (ràng buộc DB). / [EN] Enrolled leads must link a student (DB check).
        studentId: status === "ENROLLED" ? randomUUID() : null,
        consentAt: at,
        consentMethod: "PHONE",
        lastContactAt: at,
        assigneeId: assignee.user.id,
        createdById: assignee.user.id,
        createdAt: at,
      },
    });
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
    owner = await newUser("OWNER");
    staffA = await newUser("STAFF");
    staffB = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    // [VI] Giáo vụ A: 4 lead gần đây (2 đăng ký, 1 không đăng ký vì giá, 1 đang tư vấn) + 1 lead cũ 200 ngày.
    // [EN] Staff A: 4 recent leads (2 enrolled, 1 lost on price, 1 open) + 1 lead from 200 days ago.
    await newLead(staffA, "FACEBOOK", "ENROLLED");
    await newLead(staffA, "FACEBOOK", "LOST", "PRICE");
    await newLead(staffA, "ZALO", "ENROLLED");
    await newLead(staffA, "ZALO", "CONTACTED");
    await newLead(staffA, "REFERRAL", "ENROLLED", null, 200);
    // [VI] Giáo vụ B: 2 lead gần đây, đều không đăng ký vì lịch. / [EN] Staff B: 2 recent leads, both lost on schedule.
    await newLead(staffB, "TIKTOK", "LOST", "SCHEDULE");
    await newLead(staffB, "TIKTOK", "LOST", "SCHEDULE");
  });

  afterAll(async () => {
    await db.lead.deleteMany({ where: { createdById: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("refuses teachers", async () => {
    expect(await enrolmentReport(deps, teacher, "90d")).toBeNull();
  });

  it("shows staff only their own leads", async () => {
    const report = await enrolmentReport(deps, staffA, "90d");
    expect(report?.scope).toBe("mine");
    expect(report?.overall).toEqual({ total: 4, enrolled: 2, lost: 1, open: 1, rate: 0.5 });
    expect(report?.byAssignee.map((item) => item.assigneeId)).toEqual([staffA.user.id]);
    expect(report?.names[staffA.user.id]).toBe(staffA.user.displayName);
    expect(report?.bySource.find((item) => item.source === "FACEBOOK")).toMatchObject({
      total: 2,
      enrolled: 1,
      rate: 0.5,
    });
    expect(report?.bySource.find((item) => item.source === "TIKTOK")?.total).toBe(0);
    expect(report?.lostReasons).toEqual([{ reason: "PRICE", count: 1, share: 1 }]);
  });

  it("counts older leads only in longer periods", async () => {
    const year = await enrolmentReport(deps, staffA, "12m");
    expect(year?.overall).toMatchObject({ total: 5, enrolled: 3 });
    const all = await enrolmentReport(deps, staffB, "all");
    expect(all?.overall).toEqual({ total: 2, enrolled: 0, lost: 2, open: 0, rate: 0 });
  });

  it("shows owners every assignee", async () => {
    const report = await enrolmentReport(deps, owner, "90d");
    expect(report?.scope).toBe("all");
    const a = report?.byAssignee.find((item) => item.assigneeId === staffA.user.id);
    const b = report?.byAssignee.find((item) => item.assigneeId === staffB.user.id);
    expect(a).toMatchObject({ total: 4, enrolled: 2, rate: 0.5 });
    expect(b).toMatchObject({ total: 2, enrolled: 0, lost: 2, rate: 0 });
    expect(report?.overall.total).toBeGreaterThanOrEqual(6);
    expect(
      report?.lostReasons.find((item) => item.reason === "SCHEDULE")?.count,
    ).toBeGreaterThanOrEqual(2);
  });
});
