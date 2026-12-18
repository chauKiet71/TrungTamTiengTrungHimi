/**
 * [VI] Truy cập DB của phần giám sát qua `ModuleDb<"ops">`: chỉ chạm bảng JobHeartbeat và ErrorEvent.
 * [EN] Database access for monitoring through `ModuleDb<"ops">`: touches only JobHeartbeat and ErrorEvent.
 * @req 9.1, 8.1
 * @see ADR-0002
 */
import { Prisma, type JobHeartbeatModel, type ModuleDb } from "@ttt/db";
import type { ScrubbedError } from "./scrub";

export type OpsDb = ModuleDb<"ops">;

/**
 * [VI] Ghi "đang chạy" cho một tác vụ (tạo dòng nếu chưa có). / [EN] Marks a job as running (creates its row if missing).
 * @req 9.1
 */
export async function markJobStarted(db: OpsDb, job: string, now: Date): Promise<void> {
  await db.jobHeartbeat.upsert({
    where: { job },
    create: { job, lastStatus: "RUNNING", lastStartedAt: now },
    update: { lastStatus: "RUNNING", lastStartedAt: now },
  });
}

/**
 * [VI] Ghi kết quả một lần chạy. Thành công thì đặt lại số lần lỗi liên tiếp và lưu `details`. Lỗi thì giữ `details`
 *      cũ (số liệu lần trước vẫn đúng hơn là rỗng) và tăng số lần lỗi.
 * [EN] Records a run's outcome. Success resets the consecutive failure count and stores `details`. Failure keeps the
 *      old `details` (last good numbers beat none) and bumps the failure count.
 * @req 9.1
 */
export async function markJobFinished(
  db: OpsDb,
  job: string,
  outcome:
    | { ok: true; now: Date; durationMs: number; details: Prisma.InputJsonValue | null }
    | { ok: false; now: Date; durationMs: number; error: string },
): Promise<void> {
  await db.jobHeartbeat.update({
    where: { job },
    data: outcome.ok
      ? {
          lastStatus: "OK",
          lastFinishedAt: outcome.now,
          lastSuccessAt: outcome.now,
          lastDurationMs: outcome.durationMs,
          consecutiveFailures: 0,
          lastError: null,
          details: outcome.details ?? Prisma.DbNull,
        }
      : {
          lastStatus: "FAILED",
          lastFinishedAt: outcome.now,
          lastDurationMs: outcome.durationMs,
          consecutiveFailures: { increment: 1 },
          lastError: outcome.error,
        },
  });
}

/**
 * [VI] Mọi dòng nhịp chạy. / [EN] Every heartbeat row.
 * @req 9.1
 */
export async function listHeartbeats(db: OpsDb): Promise<JobHeartbeatModel[]> {
  return db.jobHeartbeat.findMany({ orderBy: { job: "asc" } });
}

/**
 * [VI] Ghi một lỗi: cùng dấu vân tay thì tăng `count` và cập nhật lần gặp cuối, chưa có thì tạo nhóm mới.
 * [EN] Records an error: the same fingerprint bumps `count` and the last-seen time, otherwise a new group is created.
 * @req 9.1
 */
export async function upsertErrorEvent(db: OpsDb, error: ScrubbedError, now: Date): Promise<void> {
  await db.errorEvent.upsert({
    where: { fingerprint: error.fingerprint },
    create: { ...error, count: 1, firstSeenAt: now, lastSeenAt: now },
    update: { count: { increment: 1 }, lastSeenAt: now },
  });
}

/**
 * [VI] Số nhóm lỗi gặp từ `since` tới nay. / [EN] Number of error groups seen since `since`.
 * @req 9.1
 */
export async function countErrorGroupsSince(db: OpsDb, since: Date): Promise<number> {
  return db.errorEvent.count({ where: { lastSeenAt: { gte: since } } });
}

/** [VI] Một nhóm lỗi để hiện. / [EN] An error group for display. */
export interface ErrorGroupRow {
  id: string;
  service: string;
  name: string;
  message: string;
  location: string | null;
  stack: string | null;
  count: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

/**
 * [VI] Các nhóm lỗi gặp gần đây nhất. / [EN] The most recently seen error groups.
 * @req 9.1
 */
export async function listRecentErrorGroups(db: OpsDb, limit: number): Promise<ErrorGroupRow[]> {
  return db.errorEvent.findMany({
    orderBy: { lastSeenAt: "desc" },
    take: limit,
    select: {
      id: true,
      service: true,
      name: true,
      message: true,
      location: true,
      stack: true,
      count: true,
      firstSeenAt: true,
      lastSeenAt: true,
    },
  });
}

/**
 * [VI] Xóa nhóm lỗi gặp lần cuối trước `cutoff`. Trả về số nhóm đã xóa. / [EN] Deletes groups last seen before `cutoff`.
 * @req 8.1
 */
export async function deleteErrorGroupsBefore(db: OpsDb, cutoff: Date): Promise<number> {
  const result = await db.errorEvent.deleteMany({ where: { lastSeenAt: { lt: cutoff } } });
  return result.count;
}
