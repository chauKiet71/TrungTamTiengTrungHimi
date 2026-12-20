/**
 * [VI] Cổng public của module moderation. G5-01: cổng quét ảnh/file dùng chung (bảng ScanRequest, hàng đợi quét của
 *      worker, sự kiện `scan.completed`) và phần chấm kết quả bằng `@ttt/contact-guard`. Sau này thêm "Tin bị gắn cờ"
 *      và đếm vi phạm (6.5). `moderationRuntime()` nối sẵn DB cho app.
 * [EN] Public entry of the moderation module. G5-01: the shared image/file scan gate (ScanRequest table, the worker's
 *      scan queue, the `scan.completed` event) and judging with `@ttt/contact-guard`. Flagged messages and violation
 *      counts (6.5) come later. `moderationRuntime()` wires the DB for apps.
 * @req 6.3.6, 6.5
 * @see ADR-0002, ADR-0003
 */
import type { FileStore } from "../kernel/file-store";
import { getDb, getFileStore, transactionRunner } from "../kernel/runtime";
import type { ModerationDeps } from "./scan-service";

export { createMemoryFileStore, type FileStore } from "../kernel/file-store";
export { MODERATION_CONSUMERS, scanProfilePhotoConsumer } from "./consumers";
export {
  contactKinds,
  judgeScan,
  type ScanExtract,
  type ScanFinding,
  type ScanJudgement,
  type ScanPart,
  type ScanSource,
} from "./judge";
export {
  CLAIM_BATCH,
  STALE_QUEUE_MS,
  claimScansToQueue,
  recordScanFailure,
  recordScanOutcome,
  requestScan,
  scanBacklog,
  scanJob,
  type ModerationDeps,
  type ScanJobView,
  type ScanRecordResult,
  type ScanRequestInput,
  type ScanSubject,
} from "./scan-service";

/**
 * [VI] Phụ thuộc thật của moderation: Prisma client của tiến trình và đồng hồ hệ thống.
 * [EN] Real moderation dependencies: the process Prisma client and the system clock.
 * @req 6.3.6
 */
export function moderationRuntime(): ModerationDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}

/**
 * [VI] Kho file mà bộ quét đọc (cùng bucket riêng tư với nơi tải lên). / [EN] The file store the scanner reads (the
 *      same private bucket uploads go to).
 * @req 6.3.6, 9
 */
export function scanFileStore(): FileStore {
  return getFileStore();
}
