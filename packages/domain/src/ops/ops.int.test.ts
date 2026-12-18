/**
 * [VI] Test tích hợp phần giám sát (G1-15) với Postgres thật: chạy tác vụ ghi nhịp chạy (thành công, lỗi, lỗi liên
 *      tiếp), sổ lỗi gom theo dấu vân tay và không giữ SĐT, xóa nhóm lỗi quá 30 ngày, xóa phiên đăng nhập kết thúc quá
 *      30 ngày (giữ phiên đang dùng và phiên mới kết thúc), tạo partition audit, và chỉ Chủ TT xem được tình trạng.
 *      Dòng nhịp chạy có sẵn được khôi phục, dữ liệu thử bị xóa sau khi chạy.
 * [EN] Monitoring integration tests (G1-15) against a real Postgres: job runs write heartbeats (success, failure,
 *      repeated failure), the error log groups by fingerprint and keeps no phone number, error groups older than 30 days
 *      are deleted, sessions that ended over 30 days ago are deleted (live and recently ended ones stay), audit
 *      partitions are created, and only the owner sees system health. Existing heartbeat rows are restored and test
 *      data is deleted afterwards.
 * @req 9.1, 8.1, 3M
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { purgeEndedSessions, type SessionView } from "../accounts";
import { getDb, type DbClient } from "../kernel/runtime";
import {
  maintainAuditPartitions,
  pendingEventCount,
  purgeOldErrors,
  recentErrors,
  reportError,
  runJob,
  systemHealth,
  type JobName,
  type OpsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const run = randomBytes(4).toString("hex");
const DAY = 86_400_000;
const TOUCHED_JOBS: JobName[] = ["error-log-cleanup", "https-certificate"];

function sessionFor(role: "OWNER" | "STAFF"): SessionView {
  return {
    sessionId: "00000000-0000-7000-8000-000000000000",
    user: {
      id: "00000000-0000-7000-8000-000000000001",
      username: `ops${run}`,
      displayName: "Thử giám sát",
      mustChangePassword: false,
      pendingSteps: [],
      twoFactorEnabled: true,
      roles: [role],
      grants: [{ role, branchId: null }],
    },
    idleTimeoutSeconds: 900,
    lastSeenAt: new Date(),
    expiresAt: new Date(Date.now() + DAY),
    twoFactorVerifiedAt: new Date(),
  };
}

describe.skipIf(!hasInfra)("monitoring (integration)", () => {
  let db: DbClient;
  let deps: OpsDeps;
  const service = `test-${run}`;
  let saved: Awaited<ReturnType<DbClient["jobHeartbeat"]["findMany"]>> = [];

  beforeAll(async () => {
    db = getDb();
    deps = { db, now: () => new Date(), production: false };
    saved = await db.jobHeartbeat.findMany({ where: { job: { in: TOUCHED_JOBS } } });
  });

  afterAll(async () => {
    await db.errorEvent.deleteMany({ where: { service: { startsWith: "test-" } } });
    await db.user.deleteMany({ where: { username: { startsWith: `ops${run}` } } });
    await db.jobHeartbeat.deleteMany({ where: { job: { in: TOUCHED_JOBS } } });
    for (const row of saved) {
      await db.jobHeartbeat.create({
        data: { ...row, details: row.details ?? undefined },
      });
    }
  });

  it("records a successful run with its details", async () => {
    const result = await runJob(deps, "https-certificate", () =>
      Promise.resolve({ configured: false }),
    );
    expect(result.ok).toBe(true);
    const row = await db.jobHeartbeat.findUniqueOrThrow({ where: { job: "https-certificate" } });
    expect(row.lastStatus).toBe("OK");
    expect(row.lastSuccessAt).not.toBeNull();
    expect(row.consecutiveFailures).toBe(0);
    expect(row.details).toEqual({ configured: false });
  });

  it("records failures, keeps the last good details and scrubs the message", async () => {
    const fail = () => Promise.reject(new Error("SMS tới 0912345678 thất bại"));
    const first = await runJob(deps, "https-certificate", fail);
    const second = await runJob(deps, "https-certificate", fail);
    expect(first).toMatchObject({ ok: false, error: "SMS tới [số] thất bại" });
    expect(second.ok).toBe(false);
    const row = await db.jobHeartbeat.findUniqueOrThrow({ where: { job: "https-certificate" } });
    expect(row.lastStatus).toBe("FAILED");
    expect(row.consecutiveFailures).toBe(2);
    expect(row.lastError).toBe("SMS tới [số] thất bại");
    expect(row.details).toEqual({ configured: false });
    // [VI] Lỗi tác vụ cũng vào sổ lỗi, gom thành một nhóm. / [EN] Job errors also reach the error log, as one group.
    const group = await db.errorEvent.findFirstOrThrow({
      where: {
        service: "worker",
        location: "job:https-certificate",
        message: "SMS tới [số] thất bại",
      },
    });
    expect(group.count).toBeGreaterThanOrEqual(2);
    await db.errorEvent.delete({ where: { id: group.id } });
  });

  it("groups repeated errors and never stores the phone number", async () => {
    const boom = (phone: string) => new Error(`không gửi được tới ${phone}`);
    await reportError(deps, boom("0912345678"), { service, location: "/quan-tri" });
    await reportError(deps, boom("0987654321"), { service, location: "/quan-tri" });
    const rows = await db.errorEvent.findMany({ where: { service } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(2);
    expect(JSON.stringify(rows)).not.toMatch(/0912345678|0987654321/);
  });

  it("never throws when the error log cannot be written", async () => {
    const broken = {
      ...deps,
      db: {
        errorEvent: { upsert: () => Promise.reject(new Error("db down")) },
      } as unknown as DbClient,
    };
    await expect(reportError(broken, new Error("x"), { service })).resolves.toBeUndefined();
  });

  it("deletes error groups last seen more than 30 days ago", async () => {
    const now = new Date();
    const make = (suffix: string, daysAgo: number) =>
      db.errorEvent.create({
        data: {
          fingerprint: randomBytes(32).toString("hex"),
          service: `${service}-${suffix}`,
          name: "Error",
          message: "old",
          firstSeenAt: new Date(now.getTime() - 40 * DAY),
          lastSeenAt: new Date(now.getTime() - daysAgo * DAY),
        },
      });
    await make("old", 31);
    await make("recent", 29);
    expect(await purgeOldErrors(deps)).toBeGreaterThanOrEqual(1);
    const left = await db.errorEvent.findMany({
      where: { service: { startsWith: `${service}-` } },
    });
    expect(left.map((row) => row.service)).toEqual([`${service}-recent`]);
  });

  it("deletes sessions that ended more than 30 days ago and keeps the rest", async () => {
    const now = new Date();
    const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY);
    const user = await db.user.create({
      data: { username: `ops${run}.s`, displayName: "Thử phiên", passwordHash: "x" },
    });
    const make = (label: string, data: { revokedAt?: Date; expiresAt: Date; lastSeenAt: Date }) =>
      db.authSession.create({
        data: {
          tokenHash: randomBytes(32).toString("hex"),
          userId: user.id,
          idleTimeoutSeconds: 1800,
          userAgent: label,
          // [VI] Ràng buộc DB: hết hạn phải sau lúc tạo. / [EN] DB check: expiry must follow creation.
          createdAt: new Date(data.lastSeenAt.getTime() - 3_600_000),
          endReason: data.revokedAt ? "SIGNED_OUT" : null,
          ...data,
        },
      });
    await make("revoked-31", { revokedAt: at(31), expiresAt: at(30.9), lastSeenAt: at(31) });
    await make("revoked-29", { revokedAt: at(29), expiresAt: at(28.9), lastSeenAt: at(29) });
    await make("expired-31", { expiresAt: at(31), lastSeenAt: at(31.2) });
    await make("idle-31", { expiresAt: at(-1), lastSeenAt: at(31) });
    await make("live", { expiresAt: at(-0.4), lastSeenAt: at(0) });

    await purgeEndedSessions({ db, now: () => now });
    const left = await db.authSession.findMany({
      where: { userId: user.id },
      orderBy: { userAgent: "asc" },
    });
    expect(left.map((s) => s.userAgent)).toEqual(["live", "revoked-29"]);
  });

  it("keeps audit partitions ahead and reports how far", async () => {
    const result = await maintainAuditPartitions(deps);
    expect(result.created).toBeGreaterThanOrEqual(0);
    expect(result.lastDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const ahead = (Date.parse(`${result.lastDay ?? ""}T00:00:00Z`) - Date.now()) / DAY;
    expect(ahead).toBeGreaterThan(50);
    expect(await pendingEventCount(deps)).toBeGreaterThanOrEqual(0);
  });

  it("shows system health and errors to the owner only", async () => {
    const report = await systemHealth(deps, sessionFor("OWNER"));
    expect(report?.items.map((item) => item.key)).toContain("backup");
    expect(report?.items.find((item) => item.key === "auditPartitions")?.level).toBe("ok");
    expect(await systemHealth(deps, sessionFor("STAFF"))).toBeNull();
    expect(Array.isArray(await recentErrors(deps, sessionFor("OWNER")))).toBe(true);
    expect(await recentErrors(deps, sessionFor("STAFF"))).toBeNull();
  });
});
