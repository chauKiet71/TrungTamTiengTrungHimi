/**
 * [VI] Bộ chạy tiến trình con của bộ quét (G5-01, giới hạn CPU theo 6.3.6):
 *      - `fork` một tiến trình con riêng, hạ độ ưu tiên CPU (nice, mặc định 10) và giới hạn bộ nhớ V8, nên quét ảnh nặng
 *        không giành CPU của web, chat, video và không chặn vòng sự kiện của worker chính.
 *      - Mỗi lần chỉ quét một file. Quá `timeoutMs` thì giết tiến trình con, lần sau tự `fork` lại. Tiến trình con chết
 *        giữa chừng thì báo lỗi cho job đang chạy (hàng đợi thử lại).
 *      - Tiến trình con được giữ ấm giữa các job (nạp dữ liệu OCR một lần).
 * [EN] The scanner's child-process runner (G5-01, CPU limits per 6.3.6):
 *      - `fork`s a dedicated child at lowered CPU priority (nice, default 10) with a V8 memory cap, so heavy image scans
 *        never take CPU from web, chat and video and never block the main worker's event loop.
 *      - One file at a time. Past `timeoutMs` the child is killed and re-forked on the next job. A child dying mid-job
 *        fails that job (the queue retries).
 *      - The child stays warm between jobs (OCR data is loaded once).
 * @req 6.3.6, 9.1
 */
import { fork, type ChildProcess } from "node:child_process";
import { setPriority } from "node:os";
import type { ScanExtract } from "@ttt/domain/moderation";
import type { ScanInput } from "./engine";

/** [VI] Tùy chọn bộ chạy. / [EN] Runner options. */
export interface ScanRunnerOptions {
  /** [VI] File điểm vào của tiến trình con. / [EN] The child entry file. */
  entry: string;
  /** [VI] Cờ Node thêm cho tiến trình con (ví dụ `--import tsx` khi dev). / [EN] Extra Node flags for the child. */
  execArgv?: string[];
  /** [VI] Thời gian tối đa một file. / [EN] Maximum time per file. */
  timeoutMs: number;
  /** [VI] Độ "nice" (0–19, càng lớn càng nhường CPU). / [EN] Niceness (0–19; higher yields more CPU). */
  nice: number;
  /** [VI] Giới hạn heap V8 của tiến trình con (MB). / [EN] The child's V8 heap cap (MB). */
  maxOldSpaceMb: number;
}

/** [VI] Bộ chạy quét. / [EN] A scan runner. */
export interface ScanRunner {
  /** [VI] Trích chữ một file trong tiến trình con. / [EN] Extracts a file's text in the child. */
  extract(input: ScanInput): Promise<ScanExtract>;
  /** [VI] Tắt tiến trình con. / [EN] Stops the child. */
  close(): Promise<void>;
  /** [VI] PID tiến trình con đang sống (test). / [EN] The live child's PID (tests). */
  pid(): number | undefined;
}

/** [VI] Quét quá thời gian. / [EN] A scan ran out of time. */
export class ScanTimeoutError extends Error {
  override name = "ScanTimeoutError";
}

/** [VI] Tiến trình con báo lỗi (chỉ có tên lỗi). / [EN] The child reported an error (name only). */
export class ScanChildError extends Error {
  override name = "ScanChildError";
  constructor(readonly childError: string) {
    super(`[scan] tiến trình con lỗi / child failed: ${childError}`);
  }
}

type Reply =
  | { ready: true }
  | { id: number; ok: true; extract: ScanExtract }
  | { id: number; ok: false; error: string };

interface Pending {
  id: number;
  proc: ChildProcess;
  resolve: (extract: ScanExtract) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/**
 * [VI] Tạo bộ chạy. Tiến trình con chỉ được `fork` khi có job đầu tiên.
 * [EN] Creates a runner. The child is only forked when the first job arrives.
 * @req 6.3.6, 9.1
 */
export function createScanRunner(options: ScanRunnerOptions): ScanRunner {
  let child: ChildProcess | null = null;
  let pending: Pending | null = null;
  let chain: Promise<unknown> = Promise.resolve();
  let seq = 0;

  const settle = (error: Error | null, extract?: ScanExtract) => {
    const current = pending;
    if (!current) return;
    pending = null;
    clearTimeout(current.timer);
    if (error) current.reject(error);
    else if (extract) current.resolve(extract);
  };

  const spawn = (): ChildProcess => {
    const proc = fork(options.entry, [], {
      execArgv: [
        ...(options.execArgv ?? []),
        `--max-old-space-size=${String(options.maxOldSpaceMb)}`,
      ],
      serialization: "advanced",
      stdio: ["ignore", "inherit", "inherit", "ipc"],
    });
    if (proc.pid !== undefined) {
      try {
        setPriority(proc.pid, options.nice);
      } catch (error) {
        console.error(
          "[worker] không hạ được ưu tiên CPU của bộ quét / could not lower scanner priority:",
          error instanceof Error ? error.name : typeof error,
        );
      }
    }
    proc.on("message", (reply: Reply) => {
      if ("ready" in reply) return;
      if (pending?.id !== reply.id) return;
      if (reply.ok) settle(null, reply.extract);
      else settle(new ScanChildError(reply.error));
    });
    proc.on("exit", () => {
      if (child === proc) child = null;
      // [VI] Chỉ báo lỗi cho job của chính tiến trình này (tiến trình cũ bị giết có thể thoát muộn).
      // [EN] Only fail this process's own job (a killed old process may exit late).
      if (pending?.proc === proc) settle(new ScanChildError("ChildExited"));
    });
    proc.on("error", () => {
      if (child === proc) child = null;
    });
    return proc;
  };

  const kill = () => {
    const proc = child;
    child = null;
    proc?.kill("SIGKILL");
  };

  const runOne = (input: ScanInput) =>
    new Promise<ScanExtract>((resolve, reject) => {
      const proc = (child ??= spawn());
      seq += 1;
      const id = seq;
      const timer = setTimeout(() => {
        settle(new ScanTimeoutError(`[scan] quá ${String(options.timeoutMs)}ms / timed out`));
        kill();
      }, options.timeoutMs);
      pending = { id, proc, resolve, reject, timer };
      proc.send({ id, input }, (error) => {
        if (error) {
          settle(new ScanChildError("SendFailed"));
          kill();
        }
      });
    });

  return {
    extract(input) {
      const next = chain.then(() => runOne(input));
      chain = next.catch(() => undefined);
      return next;
    },
    close() {
      const proc = child;
      child = null;
      if (!proc) return Promise.resolve();
      return new Promise<void>((resolve) => {
        proc.once("exit", () => {
          resolve();
        });
        // [VI] Ngắt IPC trước: tiến trình con tự thoát khi mất kết nối (Windows bỏ qua SIGTERM).
        // [EN] Disconnect IPC first: the child exits on disconnect (Windows ignores SIGTERM).
        if (proc.connected) proc.disconnect();
        else proc.kill("SIGTERM");
        setTimeout(() => {
          proc.kill("SIGKILL");
          resolve();
        }, 3000).unref();
      });
    },
    pid: () => child?.pid,
  };
}
