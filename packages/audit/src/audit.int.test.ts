/**
 * [VI] Tiêu chí nghiệm thu G1-05, chạy với Postgres thật (`pnpm test:int`):
 *      - tài khoản app (ttt_app) chỉ thêm và đọc được audit log; không sửa, xóa, truncate, drop, tắt trigger;
 *      - trigger chặn sửa/xóa kể cả với chủ schema;
 *      - retention_owner không đọc ghi được bảng nào, chỉ gọi được hàm dọn;
 *      - hàm dọn chỉ bỏ partition quá 12 tháng và tự ghi một dòng audit.
 * [EN] G1-05 acceptance tests against a real Postgres (`pnpm test:int`):
 *      - the app role (ttt_app) can only insert and read audit rows; no update, delete, truncate, drop, trigger toggling;
 *      - the trigger blocks edits and deletes even for the schema owner;
 *      - retention_owner cannot read or write any table and may only call the purge function;
 *      - the purge drops only partitions past 12 months and audits itself.
 * @req 3M, 8.1
 */
import { createDbClient, loadRootEnv, type DbClient } from "@ttt/db";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ensureAuditPartitions,
  getAuditPartitionCoverage,
  purgeExpiredAuditPartitions,
} from "./partitions";
import { recordAudit } from "./writer";

loadRootEnv();
const appUrl = process.env.DATABASE_URL ?? "";
const ownerUrl = process.env.MIGRATE_DATABASE_URL ?? "";
const retentionUrl = process.env.RETENTION_DATABASE_URL ?? "";
const ready = appUrl !== "" && ownerUrl !== "" && retentionUrl !== "";

/**
 * [VI] Bắt buộc lỗi đến từ tầng quyền (thiếu GRANT hoặc không phải chủ bảng), không phải từ trigger.
 *      Trigger cũng dùng mã 42501 nên phải kiểm cả nội dung lỗi.
 * [EN] Requires the error to come from the privilege layer (missing GRANT or not the owner), not the trigger.
 *      The trigger also uses code 42501, so the message is checked too.
 */
async function expectDenied(query: Promise<unknown>): Promise<void> {
  const error: unknown = await query.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(Error);
  expect((error as { code?: string }).code).toBe("42501");
  expect((error as Error).message).toMatch(/^(permission denied|must be owner)/);
}

/** [VI] Tên partition của một ngày UTC. / [EN] Partition name for a UTC day. */
function partitionOf(day: Date): string {
  return `AuditLog_p${day.toISOString().slice(0, 10).replaceAll("-", "")}`;
}

function daysAgo(days: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

describe.skipIf(!ready)("audit log (integration)", () => {
  let appDb: DbClient;
  let retentionDb: DbClient;
  let app: Client;
  let owner: Client;
  let retention: Client;
  const today = partitionOf(daysAgo(0));

  beforeAll(async () => {
    appDb = createDbClient({ connectionString: appUrl, maxConnections: 2 });
    retentionDb = createDbClient({ connectionString: retentionUrl, maxConnections: 1 });
    app = new Client({ connectionString: appUrl });
    owner = new Client({ connectionString: ownerUrl });
    retention = new Client({ connectionString: retentionUrl });
    await Promise.all([app.connect(), owner.connect(), retention.connect()]);
    await ensureAuditPartitions(appDb);
  });

  afterAll(async () => {
    await Promise.all([appDb.$disconnect(), retentionDb.$disconnect()]);
    await Promise.all([app.end(), owner.end(), retention.end()]);
  });

  it("app role writes and reads through recordAudit", async () => {
    const row = await recordAudit(appDb, {
      actor: { kind: "system", job: "test.audit" },
      action: "auditLog.tested",
      resource: { type: "AuditLog" },
      metadata: { note: "integration" },
    });
    const found = await appDb.auditLog.findFirst({ where: { id: row.id } });
    expect(found?.metadata).toEqual({ note: "integration", job: "test.audit" });
  });

  it("app role cannot update, delete or truncate", async () => {
    await expectDenied(app.query(`UPDATE "AuditLog" SET "action" = 'x.y'`));
    await expectDenied(app.query(`DELETE FROM "AuditLog"`));
    await expectDenied(app.query(`TRUNCATE "AuditLog"`));
  });

  it("app role cannot reach partitions directly", async () => {
    await expectDenied(app.query(`DELETE FROM "${today}"`));
    await expectDenied(app.query(`UPDATE "${today}" SET "action" = 'x.y'`));
    await expectDenied(app.query(`DROP TABLE "${today}"`));
  });

  it("app role cannot disable the trigger, drop the table or purge", async () => {
    await expectDenied(
      app.query(`ALTER TABLE "AuditLog" DISABLE TRIGGER "AuditLog_block_update_delete"`),
    );
    await expectDenied(app.query(`DROP TABLE "AuditLog"`));
    await expectDenied(app.query(`SELECT "audit_drop_expired_partitions"()`));
  });

  it("trigger blocks the schema owner too", async () => {
    await expect(owner.query(`UPDATE "AuditLog" SET "action" = 'x.y'`)).rejects.toThrow(
      /append-only/,
    );
    await expect(owner.query(`DELETE FROM "AuditLog"`)).rejects.toThrow(/append-only/);
    await expect(owner.query(`TRUNCATE "AuditLog"`)).rejects.toThrow(/append-only/);
  });

  it("retention_owner has no table access", async () => {
    await expectDenied(retention.query(`SELECT 1 FROM "AuditLog" LIMIT 1`));
    await expectDenied(retention.query(`DELETE FROM "AuditLog"`));
    await expectDenied(retention.query(`SELECT 1 FROM "User" LIMIT 1`));
    await expectDenied(retention.query(`SELECT "audit_ensure_partitions"(1)`));
  });

  it("an insert outside any partition fails instead of being lost", async () => {
    await expect(
      app.query(
        `INSERT INTO "AuditLog" ("id", "occurredAt", "actorKind", "action", "resourceType")
         VALUES (uuidv7(), now() + interval '2 years', 'system', 'auditLog.tested', 'AuditLog')`,
      ),
    ).rejects.toThrow(/no partition/);
  });

  it("purge drops only partitions past 12 months and audits itself", async () => {
    const expired = daysAgo(400);
    const kept = daysAgo(330);
    for (const day of [expired, kept]) {
      const next = new Date(day.getTime() + 86_400_000);
      await owner.query(
        `CREATE TABLE IF NOT EXISTS "${partitionOf(day)}" PARTITION OF "AuditLog"
         FOR VALUES FROM ('${day.toISOString()}') TO ('${next.toISOString()}')`,
      );
    }
    await owner.query(
      `INSERT INTO "AuditLog" ("id", "occurredAt", "actorKind", "action", "resourceType")
       VALUES (uuidv7(), $1, 'system', 'auditLog.tested', 'AuditLog')`,
      [expired.toISOString()],
    );

    const dropped = await purgeExpiredAuditPartitions(retentionDb);
    expect(dropped).toBeGreaterThanOrEqual(1);

    const exists = async (name: string): Promise<boolean> => {
      const res = await owner.query<{ reg: string | null }>(`SELECT to_regclass($1)::text AS reg`, [
        `public."${name}"`,
      ]);
      return res.rows[0]?.reg != null;
    };
    expect(await exists(partitionOf(expired))).toBe(false);
    expect(await exists(partitionOf(kept))).toBe(true);
    expect(await exists(today)).toBe(true);

    const purgeLog = await appDb.auditLog.findFirst({
      where: { action: "audit.partitions.purged" },
      orderBy: { occurredAt: "desc" },
    });
    expect(JSON.stringify(purgeLog?.metadata)).toContain(partitionOf(expired));

    // [VI] Dọn partition thử 330 ngày (rỗng) do test tạo. / [EN] Remove the empty 330-day test partition.
    await owner.query(`DROP TABLE "${partitionOf(kept)}"`);
  });

  it("keeps at least 60 days of partitions ahead", async () => {
    expect(await ensureAuditPartitions(appDb)).toBe(0);
    const coverage = await getAuditPartitionCoverage(appDb);
    const horizon = new Date(daysAgo(-59).getTime()).toISOString().slice(0, 10);
    expect(coverage.lastDay !== null && coverage.lastDay >= horizon).toBe(true);
  });
});
