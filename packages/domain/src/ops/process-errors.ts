/**
 * [VI] Bắt lỗi làm sập tiến trình (realtime, worker): ghi vào sổ lỗi đã lọc dữ liệu cá nhân rồi thoát mã 1 để Docker
 *      khởi động lại. Web không cần, vì Next tự bắt lỗi request và gọi `onRequestError` (instrumentation.ts).
 * [EN] Catches process-crashing errors (realtime, worker): writes them to the scrubbed error log, then exits with code 1
 *      so Docker restarts the process. Web does not need this: Next catches request errors and calls `onRequestError`
 *      (instrumentation.ts).
 * @req 9.1
 */
import { reportError, type OpsDeps } from "./service";

/** [VI] Chờ ghi lỗi tối đa bao lâu trước khi thoát. / [EN] How long to wait for the write before exiting. */
const REPORT_TIMEOUT_MS = 3000;

/**
 * [VI] Đăng ký bắt `uncaughtException` và `unhandledRejection` cho tiến trình hiện tại. Chỉ in tên lỗi ra nhật ký,
 *      không in thông điệp, vì thông điệp có thể chứa dữ liệu cá nhân.
 * [EN] Registers `uncaughtException` and `unhandledRejection` handlers for this process. Only the error name goes to
 *      the log, never the message, which may contain personal data.
 * @req 9.1
 */
export function installProcessErrorHandlers(
  deps: () => Pick<OpsDeps, "db" | "now">,
  service: string,
): void {
  let exiting = false;
  const crash = (kind: string) => (error: unknown) => {
    if (exiting) return;
    exiting = true;
    console.error(`[${service}] ${kind}:`, error instanceof Error ? error.name : typeof error);
    const timeout = new Promise((resolve) => setTimeout(resolve, REPORT_TIMEOUT_MS));
    void Promise.race([reportError(deps(), error, { service, location: kind }), timeout]).finally(
      () => process.exit(1),
    );
  };
  process.on("uncaughtException", crash("uncaughtException"));
  process.on("unhandledRejection", crash("unhandledRejection"));
}
