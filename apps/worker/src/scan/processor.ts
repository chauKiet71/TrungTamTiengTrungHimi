/**
 * [VI] Việc quét một yêu cầu (G5-01): đọc yêu cầu, lấy file từ kho, trích chữ trong tiến trình con, chấm bằng
 *      `judgeScan` (gọi `@ttt/contact-guard`), ghi kết quả. Yêu cầu đã có kết quả thì bỏ qua. File không còn trong kho
 *      hoặc quá lớn là lỗi vĩnh viễn (ghi FAILED để người duyệt). Không ghi nội dung file hay chữ trích ra vào nhật ký.
 * [EN] Scanning one request (G5-01): read the request, fetch the file, extract text in the child process, judge it with
 *      `judgeScan` (which calls `@ttt/contact-guard`), record the outcome. A finished request is skipped. A file missing
 *      from the store or too large is a permanent error (FAILED for human review). File content and extracted text are
 *      never logged.
 * @req 6.3.6
 */
import { performance } from "node:perf_hooks";
import {
  judgeScan,
  recordScanFailure,
  recordScanOutcome,
  scanJob,
  type FileStore,
  type ModerationDeps,
} from "@ttt/domain/moderation";
import { UnsupportedFileError } from "./engine";
import { PermanentScanError } from "./queue";
import { ScanChildError, type ScanRunner } from "./runner";

/** [VI] File lớn nhất được quét (bằng giới hạn file chat/tài liệu). / [EN] Largest scanned file (the upload cap). */
export const MAX_SCAN_FILE_BYTES = 25 * 1024 * 1024;

/** [VI] Phụ thuộc của việc quét. / [EN] Scan processing dependencies. */
export interface ScanProcessorDeps {
  moderation: ModerationDeps;
  files: FileStore;
  runner: ScanRunner;
  maxBytes?: number;
}

/**
 * [VI] Tạo hàm quét một yêu cầu cho hàng đợi. / [EN] Builds the queue's scan-one-request function.
 * @req 6.3.6
 */
export function createScanProcessor(deps: ScanProcessorDeps) {
  return async (scanId: string, attempt: number): Promise<void> => {
    const job = await scanJob(deps.moderation, scanId);
    if (!job || job.done) return;
    let bytes: Uint8Array | null;
    try {
      bytes = await deps.files.get(job.fileKey, deps.maxBytes ?? MAX_SCAN_FILE_BYTES);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("[files] file quá lớn")) {
        throw new PermanentScanError("FileTooLarge");
      }
      throw error;
    }
    if (!bytes) throw new PermanentScanError("FileMissing");
    const started = performance.now();
    let extract;
    try {
      extract = await deps.runner.extract({
        bytes,
        contentType: job.contentType,
        fileName: job.fileName,
      });
    } catch (error) {
      if (error instanceof ScanChildError && error.childError === UnsupportedFileError.name) {
        throw new PermanentScanError("UnsupportedFile");
      }
      throw error;
    }
    const judged = judgeScan(extract);
    await recordScanOutcome(deps.moderation, scanId, {
      ...judged,
      attempts: attempt,
      durationMs: performance.now() - started,
    });
  };
}

/**
 * [VI] Hết lượt thử: ghi FAILED (file vẫn ẩn, chờ người duyệt). / [EN] Out of tries: record FAILED (the file stays
 *      hidden for human review).
 * @req 6.3.6
 */
export function createScanExhausted(moderation: ModerationDeps) {
  return async (scanId: string, attempts: number): Promise<void> => {
    await recordScanFailure(moderation, scanId, { attempts });
  };
}
