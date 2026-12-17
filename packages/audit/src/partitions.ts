/**
 * [VI] Quản lý partition theo ngày của audit log: tạo trước, dọn phần quá 12 tháng, xem đang phủ tới ngày nào.
 *      Logic nằm trong 2 hàm SQL của migration G1-05. Ở đây chỉ gọi chúng, nên quyền do DB quyết định:
 *      tài khoản app chỉ tạo được, chỉ tài khoản `retention_owner` dọn được.
 * [EN] Daily partition upkeep for the audit log: pre-create, purge those past 12 months, report coverage.
 *      The logic lives in 2 SQL functions from the G1-05 migration; this file only calls them, so the DB decides
 *      who may do what: the app role can only create, and only `retention_owner` can purge.
 * @req 3M, 8.1
 */
import type { DbClient } from "@ttt/db";

/** [VI] Số ngày tạo sẵn mặc định. / [EN] Default number of days created ahead. */
export const DEFAULT_PARTITION_DAYS_AHEAD = 60;

/**
 * [VI] Tạo partition còn thiếu từ hôm qua tới `daysAhead` ngày sau (UTC). Trả về số partition vừa tạo.
 *      Worker gọi hằng ngày (G1-15). Thiếu partition thì việc ghi audit, và cả nghiệp vụ đi kèm, sẽ lỗi.
 * [EN] Creates missing partitions from yesterday to `daysAhead` days ahead (UTC). Returns how many were created.
 *      The worker calls this daily (G1-15). A missing partition makes the audit write, and its business action, fail.
 */
export async function ensureAuditPartitions(
  db: DbClient,
  daysAhead: number = DEFAULT_PARTITION_DAYS_AHEAD,
): Promise<number> {
  if (!Number.isInteger(daysAhead) || daysAhead < 0 || daysAhead > 366) {
    throw new RangeError("[audit] daysAhead phải từ 0 đến 366 / daysAhead must be 0..366");
  }
  const rows = await db.$queryRaw<{ created: number }[]>`
    SELECT "audit_ensure_partitions"(${daysAhead}::integer) AS created`;
  return rows[0]?.created ?? 0;
}

/**
 * [VI] Bỏ partition quá 12 tháng (mục 8.1). Chỉ chạy được với client đăng nhập bằng `retention_owner`
 *      (RETENTION_DATABASE_URL). Hàm SQL tự ghi một dòng audit `audit.partitions.purged`.
 * [EN] Drops partitions older than 12 months (section 8.1). Only works with a client signed in as `retention_owner`
 *      (RETENTION_DATABASE_URL). The SQL function records its own `audit.partitions.purged` entry.
 */
export async function purgeExpiredAuditPartitions(retentionDb: DbClient): Promise<number> {
  const rows = await retentionDb.$queryRaw<{ dropped: number }[]>`
    SELECT "audit_drop_expired_partitions"() AS dropped`;
  return rows[0]?.dropped ?? 0;
}

/** [VI] Khoảng ngày đang có partition. / [EN] The range of days that have partitions. */
export interface AuditPartitionCoverage {
  count: number;
  /** [VI] Ngày đầu, dạng YYYY-MM-DD (UTC). / [EN] First day, YYYY-MM-DD (UTC). */
  firstDay: string | null;
  /** [VI] Ngày cuối, dạng YYYY-MM-DD (UTC). / [EN] Last day, YYYY-MM-DD (UTC). */
  lastDay: string | null;
}

/**
 * [VI] Cho ô "Tình trạng hệ thống" (G1-15): cảnh báo khi partition chỉ còn phủ ít ngày phía trước.
 * [EN] For the system health tile (G1-15): warn when partitions cover too few days ahead.
 */
export async function getAuditPartitionCoverage(db: DbClient): Promise<AuditPartitionCoverage> {
  const rows = await db.$queryRaw<{ name: string }[]>`
    SELECT c.relname AS name
    FROM pg_inherits i
    JOIN pg_class c ON c.oid = i.inhrelid
    WHERE i.inhparent = 'public."AuditLog"'::regclass
    ORDER BY c.relname`;
  const days = rows
    .map((r) => /^AuditLog_p(\d{4})(\d{2})(\d{2})$/.exec(r.name))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => `${m[1] ?? ""}-${m[2] ?? ""}-${m[3] ?? ""}`);
  return { count: days.length, firstDay: days[0] ?? null, lastDay: days.at(-1) ?? null };
}
