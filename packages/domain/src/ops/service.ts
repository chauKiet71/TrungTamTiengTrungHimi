/**
 * [VI] Dịch vụ giám sát (mục 9.1): chạy tác vụ định kỳ kèm ghi nhịp chạy, ghi lỗi vào sổ lỗi tự host (đã lọc dữ liệu
 *      cá nhân), tính ô "Tình trạng hệ thống" cho Chủ TT, và các việc dọn dẹp hằng ngày của phần giám sát.
 *      Không gửi cảnh báo ra ngoài (email, Telegram): đã chốt ở mục 14.1, chỉ hiện trên ô của Chủ TT.
 * [EN] Monitoring service (section 9.1): runs scheduled jobs with heartbeats, writes errors to the self-hosted error log
 *      (scrubbed of personal data), computes the system health tile for the owner, and does monitoring's daily cleanup.
 *      No external alerts (email, Telegram): decided in section 14.1, shown only on the owner's tile.
 * @req 9.1, 8.1, 3M
 */
import { ensureAuditPartitions, getAuditPartitionCoverage } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, type SessionView } from "../accounts";
import { invoiceHealth } from "../invoicing";
import { countPendingEvents, deadLetterStats } from "../kernel/queue-stats";
import type { DbClient } from "../kernel/runtime";
import { evaluateHealth, ERROR_WINDOW_HOURS, type HealthReport } from "./health-rules";
import type { JobName } from "./jobs";
import * as repo from "./repo";
import type { ErrorGroupRow } from "./repo";

export type { ErrorGroupRow };
import { scrubError, scrubText } from "./scrub";

/** [VI] Phụ thuộc của dịch vụ giám sát. / [EN] Monitoring service dependencies. */
export interface OpsDeps {
  db: DbClient;
  now: () => Date;
  /** [VI] Đang chạy production (NODE_ENV). / [EN] Running in production (NODE_ENV). */
  production: boolean;
}

/** [VI] Giữ nhóm lỗi bao nhiêu ngày (mục 8.1). / [EN] How many days error groups are kept (section 8.1). */
export const ERROR_RETENTION_DAYS = 30;

/** [VI] Số nhóm lỗi tối đa hiện trên trang chi tiết. / [EN] Maximum error groups shown on the detail page. */
export const ERROR_LIST_LIMIT = 50;

/** [VI] Giá trị JSON lưu được vào `details`. / [EN] A JSON value storable in `details`. */
export type JobDetails = { [key: string]: JobDetailsValue };
type JobDetailsValue = string | number | boolean | null | JobDetailsValue[] | JobDetails;

/** [VI] Kết quả một lần chạy tác vụ. / [EN] Outcome of one job run. */
export type JobRunResult =
  | { ok: true; details: JobDetails | null; durationMs: number }
  | { ok: false; error: string; durationMs: number };

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * [VI] Có được xem tình trạng hệ thống không (chỉ Chủ TT). / [EN] Whether the viewer may see system health (owner only).
 */
function mayView(deps: OpsDeps, session: SessionView): boolean {
  return can(toActor(session, deps.now()), "systemHealth.view").allowed;
}

/**
 * [VI] Ghi một lỗi vào sổ lỗi. Không bao giờ ném lỗi: ghi thất bại (ví dụ DB sập) thì chỉ in tên lỗi ra nhật ký, để
 *      việc báo lỗi không gây thêm lỗi.
 * [EN] Writes one error to the error log. Never throws: if writing fails (e.g. the DB is down) only the error name goes
 *      to the log, so reporting an error never causes another one.
 * @req 9.1
 */
export async function reportError(
  deps: Pick<OpsDeps, "db" | "now">,
  error: unknown,
  context: { service: string; location?: string | null },
): Promise<void> {
  const scrubbed = scrubError(error, context);
  try {
    await repo.upsertErrorEvent(deps.db, scrubbed, deps.now());
  } catch (writeError) {
    console.error(
      `[ops] không ghi được lỗi / could not record error: ${scrubbed.service} ${scrubbed.name}`,
      writeError instanceof Error ? writeError.name : typeof writeError,
    );
  }
}

/**
 * [VI] Chạy một tác vụ định kỳ: ghi "đang chạy", chạy `work`, rồi ghi kết quả và thời gian chạy vào JobHeartbeat. Tác
 *      vụ lỗi thì lỗi được lọc rồi ghi vào cả nhịp chạy lẫn sổ lỗi; hàm trả kết quả chứ không ném lỗi.
 * [EN] Runs one scheduled job: marks it running, runs `work`, then records the outcome and duration in JobHeartbeat.
 *      A failing job has its error scrubbed and written to both the heartbeat and the error log; the function returns
 *      the outcome instead of throwing.
 * @req 9.1
 */
export async function runJob(
  deps: Pick<OpsDeps, "db" | "now">,
  job: JobName,
  work: () => Promise<JobDetails | null>,
): Promise<JobRunResult> {
  const started = deps.now();
  await repo.markJobStarted(deps.db, job, started);
  try {
    const details = await work();
    const durationMs = deps.now().getTime() - started.getTime();
    await repo.markJobFinished(deps.db, job, { ok: true, now: deps.now(), durationMs, details });
    return { ok: true, details, durationMs };
  } catch (error) {
    const durationMs = deps.now().getTime() - started.getTime();
    const message = scrubText(
      error instanceof Error ? error.message : "Lỗi không rõ / unknown error",
    );
    await reportError(deps, error, { service: "worker", location: `job:${job}` });
    await repo.markJobFinished(deps.db, job, {
      ok: false,
      now: deps.now(),
      durationMs,
      error: message,
    });
    return { ok: false, error: message, durationMs };
  }
}

/**
 * [VI] Tình trạng hệ thống cho ô trên trang chủ. Trả về null khi người xem không phải Chủ TT.
 * [EN] System health for the home tile. Returns null when the viewer is not the owner.
 * @req 9.1
 */
export async function systemHealth(
  deps: OpsDeps,
  session: SessionView,
): Promise<HealthReport | null> {
  if (!mayView(deps, session)) return null;
  const now = deps.now();
  const [heartbeats, coverage, recentErrorGroups, deadLetters, invoices] = await Promise.all([
    repo.listHeartbeats(deps.db),
    getAuditPartitionCoverage(deps.db),
    repo.countErrorGroupsSince(deps.db, new Date(now.getTime() - ERROR_WINDOW_HOURS * HOUR_MS)),
    deadLetterStats(deps.db),
    invoiceHealth({ db: deps.db, now }),
  ]);
  return evaluateHealth({
    now,
    production: deps.production,
    heartbeats,
    partitionLastDay: coverage.lastDay,
    recentErrorGroups,
    deadLetters,
    invoices,
  });
}

/**
 * [VI] Các nhóm lỗi gặp gần đây (tối đa 50) cho trang chi tiết. Null khi người xem không phải Chủ TT.
 * [EN] Recently seen error groups (at most 50) for the detail page. Null when the viewer is not the owner.
 * @req 9.1
 */
export async function recentErrors(
  deps: OpsDeps,
  session: SessionView,
): Promise<ErrorGroupRow[] | null> {
  if (!mayView(deps, session)) return null;
  return repo.listRecentErrorGroups(deps.db, ERROR_LIST_LIMIT);
}

/**
 * [VI] Xóa nhóm lỗi gặp lần cuối quá 30 ngày (mục 8.1). Trả về số nhóm đã xóa.
 * [EN] Deletes error groups last seen more than 30 days ago (section 8.1). Returns how many were deleted.
 * @req 8.1
 */
export async function purgeOldErrors(deps: Pick<OpsDeps, "db" | "now">): Promise<number> {
  return repo.deleteErrorGroupsBefore(
    deps.db,
    new Date(deps.now().getTime() - ERROR_RETENTION_DAYS * DAY_MS),
  );
}

/**
 * [VI] Tạo trước partition audit cho 60 ngày tới rồi báo đang phủ tới ngày nào.
 * [EN] Pre-creates audit partitions for the next 60 days, then reports how far they reach.
 * @req 3M, 9.1
 */
export async function maintainAuditPartitions(
  deps: Pick<OpsDeps, "db">,
): Promise<{ created: number; lastDay: string | null }> {
  const created = await ensureAuditPartitions(deps.db);
  const coverage = await getAuditPartitionCoverage(deps.db);
  return { created, lastDay: coverage.lastDay };
}

/**
 * [VI] Số sự kiện đang chờ trong hàng đợi. / [EN] Number of events waiting in the queue.
 * @req 9.1
 */
export async function pendingEventCount(deps: Pick<OpsDeps, "db">): Promise<number> {
  return countPendingEvents(deps.db);
}

/**
 * [VI] Lần chạy thành công gần nhất của từng tác vụ, để worker vừa khởi động biết tác vụ hằng ngày nào đã chạy hôm nay.
 * [EN] Each job's latest successful run, so a freshly started worker knows which daily jobs already ran today.
 * @req 9.1
 */
export async function lastSuccessfulRuns(deps: Pick<OpsDeps, "db">): Promise<Map<string, Date>> {
  const rows = await repo.listHeartbeats(deps.db);
  return new Map(
    rows.flatMap((row) =>
      row.lastSuccessAt === null ? [] : [[row.job, row.lastSuccessAt] as const],
    ),
  );
}
