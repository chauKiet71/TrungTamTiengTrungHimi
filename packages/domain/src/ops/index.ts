/**
 * [VI] API công khai của phần giám sát hệ thống (G1-15, mục 9.1): danh sách tác vụ định kỳ, chạy tác vụ kèm nhịp chạy,
 *      sổ lỗi tự host, ô "Tình trạng hệ thống" của Chủ TT. `opsRuntime()` nối sẵn DB cho app.
 * [EN] Public API of system monitoring (G1-15, section 9.1): scheduled job list, job runs with heartbeats, the
 *      self-hosted error log, and the owner's system health tile. `opsRuntime()` wires the DB for apps.
 * @req 9.1
 */
import { getDb } from "../kernel/runtime";
import type { OpsDeps } from "./service";

export {
  BACKUP_MAX_AGE_HOURS,
  CERT_CRITICAL_DAYS,
  CERT_WARNING_DAYS,
  DEAD_LETTER_CRITICAL_HOURS,
  DISK_CRITICAL_PCT,
  DISK_WARNING_PCT,
  ERROR_WINDOW_HOURS,
  PARTITION_CRITICAL_DAYS,
  PARTITION_WARNING_DAYS,
  QUEUE_WARNING_PENDING,
  RESOURCE_HIGH_MINUTES,
  RESOURCE_HIGH_PCT,
  evaluateHealth,
  formatBytes,
  formatVnDateTime,
  type HealthInput,
  type HealthItem,
  type HealthItemKey,
  type HealthLevel,
  type HealthReport,
  type HttpsDetails,
  type MetricsDetails,
} from "./health-rules";
export {
  JOBS,
  JOB_NAMES,
  isJobName,
  type JobDefinition,
  type JobName,
  type JobSchedule,
} from "./jobs";
export { installProcessErrorHandlers } from "./process-errors";
export { scrubError, scrubStack, scrubText } from "./scrub";
export {
  ERROR_LIST_LIMIT,
  ERROR_RETENTION_DAYS,
  lastSuccessfulRuns,
  maintainAuditPartitions,
  pendingEventCount,
  purgeOldErrors,
  recentErrors,
  reportError,
  runJob,
  systemHealth,
  type ErrorGroupRow,
  type JobDetails,
  type JobRunResult,
  type OpsDeps,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app: Prisma client của tiến trình, đồng hồ hệ thống, cờ production từ NODE_ENV.
 * [EN] Real dependencies for apps: the process Prisma client, the system clock, and the production flag from NODE_ENV.
 * @req 9.1
 */
export function opsRuntime(): OpsDeps {
  return { db: getDb(), now: () => new Date(), production: process.env.NODE_ENV === "production" };
}
