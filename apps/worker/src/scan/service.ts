/**
 * [VI] Ráp bộ quét của worker (G5-01) thành một khối để `index.ts` chỉ cần gọi `startScanning`: đọc cấu hình từ biến
 *      môi trường, tạo tiến trình con quét, hàng đợi `scan`, và vòng nhận yêu cầu từ bảng ScanRequest (hỏi lại mỗi 2
 *      giây, tận dụng `createDispatcher` của G2-04). Cấu hình:
 *      - `SCAN_CONCURRENCY` (mặc định 1, tối đa 4): số file quét cùng lúc.
 *      - `SCAN_TIMEOUT_MS` (mặc định 120000): thời gian tối đa một file.
 *      - `SCAN_NICE` (mặc định 10): độ ưu tiên CPU của tiến trình con quét.
 *      - `SCAN_MAX_MEMORY_MB` (mặc định 768): giới hạn heap của tiến trình con.
 * [EN] Assembles the worker's scanner (G5-01) so `index.ts` only calls `startScanning`: reads environment config,
 *      creates the scanning child process, the `scan` queue, and the loop claiming ScanRequest rows (polling every 2
 *      seconds, reusing G2-04's `createDispatcher`). Configuration:
 *      - `SCAN_CONCURRENCY` (default 1, max 4): files scanned at once.
 *      - `SCAN_TIMEOUT_MS` (default 120000): time limit per file.
 *      - `SCAN_NICE` (default 10): CPU priority of the scanning child.
 *      - `SCAN_MAX_MEMORY_MB` (default 768): the child's heap cap.
 * @req 6.3.6, 9.1
 */
import { fileURLToPath } from "node:url";
import {
  claimScansToQueue,
  moderationRuntime,
  scanFileStore,
  type FileStore,
  type ModerationDeps,
} from "@ttt/domain/moderation";
import { createDispatcher } from "../events/dispatcher";
import { createScanExhausted, createScanProcessor } from "./processor";
import { createScanQueue } from "./queue";
import { createScanRunner } from "./runner";

/** [VI] Cấu hình bộ quét. / [EN] Scanner configuration. */
export interface ScanConfig {
  concurrency: number;
  timeoutMs: number;
  nice: number;
  maxOldSpaceMb: number;
}

const intIn = (value: string | undefined, fallback: number, min: number, max: number) => {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? Math.min(Math.max(parsed, min), max) : fallback;
};

/**
 * [VI] Đọc cấu hình bộ quét; giá trị sai hoặc vượt khoảng thì kẹp về khoảng cho phép.
 * [EN] Reads the scanner configuration; bad or out-of-range values are clamped.
 * @req 6.3.6, 9.1
 */
export function readScanConfig(env: NodeJS.ProcessEnv = process.env): ScanConfig {
  return {
    concurrency: intIn(env.SCAN_CONCURRENCY, 1, 1, 4),
    timeoutMs: intIn(env.SCAN_TIMEOUT_MS, 120_000, 5_000, 600_000),
    nice: intIn(env.SCAN_NICE, 10, 0, 19),
    maxOldSpaceMb: intIn(env.SCAN_MAX_MEMORY_MB, 768, 128, 4096),
  };
}

/**
 * [VI] Đường dẫn file điểm vào của tiến trình con, cạnh file gọi: khi dev là `scan-child.ts` chạy qua tsx, khi chạy
 *      bản build là `scan-child.js`.
 * [EN] The child entry next to the caller: `scan-child.ts` through tsx in dev, `scan-child.js` in the built bundle.
 * @req 6.3.6
 */
export function scanChildEntry(callerUrl: string): { entry: string; execArgv: string[] } {
  const dev = callerUrl.endsWith(".ts");
  return {
    entry: fileURLToPath(new URL(dev ? "./scan-child.ts" : "./scan-child.js", callerUrl)),
    execArgv: dev ? ["--import", "tsx"] : [],
  };
}

/** [VI] Bộ quét đang chạy. / [EN] The running scanner. */
export interface Scanning {
  /** [VI] Dừng nhận yêu cầu, chờ job đang chạy, tắt tiến trình con. / [EN] Stops claiming, awaits jobs, stops the child. */
  stop: () => Promise<void>;
}

/** [VI] Tùy chọn khởi động bộ quét. / [EN] Scanner start options. */
export interface StartScanningOptions {
  redisUrl: string;
  /** [VI] `import.meta.url` của file gọi, để tìm tiến trình con. / [EN] The caller's `import.meta.url`. */
  callerUrl: string;
  config?: ScanConfig;
  moderation?: ModerationDeps;
  files?: FileStore;
  /** [VI] Thay file tiến trình con (test). / [EN] Override the child entry (tests). */
  child?: { entry: string; execArgv: string[] };
  /** [VI] Tiền tố khóa Redis (test). / [EN] Redis key prefix (tests). */
  prefix?: string;
  /** [VI] Bao lâu hỏi bảng ScanRequest một lần. / [EN] How often ScanRequest is polled. */
  pollMs?: number;
  retryDelaysMs?: readonly number[];
}

/**
 * [VI] Khởi động bộ quét: hàng đợi, tiến trình con (tạo khi có job đầu), vòng nhận yêu cầu.
 * [EN] Starts the scanner: the queue, the child (forked on the first job), the claiming loop.
 * @req 6.3.6, 9.1
 */
export async function startScanning(options: StartScanningOptions): Promise<Scanning> {
  const config = options.config ?? readScanConfig();
  const moderation = options.moderation ?? moderationRuntime();
  const files = options.files ?? scanFileStore();
  const child = options.child ?? scanChildEntry(options.callerUrl);
  const runners = Array.from({ length: config.concurrency }, () =>
    createScanRunner({ ...child, ...config }),
  );
  const free = [...runners];
  const processors = new Map(
    runners.map((runner) => [runner, createScanProcessor({ moderation, files, runner })]),
  );
  const queue = createScanQueue({
    redisUrl: options.redisUrl,
    concurrency: config.concurrency,
    process: async (scanId, attempt) => {
      // [VI] Mỗi job mượn một tiến trình con rảnh. / [EN] Each job borrows an idle child.
      const runner = free.pop();
      const process = runner ? processors.get(runner) : undefined;
      if (!runner || !process)
        throw new Error("[scan] không còn tiến trình con rảnh / no idle child");
      try {
        await process(scanId, attempt);
      } finally {
        free.push(runner);
      }
    },
    onExhausted: createScanExhausted(moderation, files),
    ...(options.prefix === undefined ? {} : { prefix: options.prefix }),
    ...(options.retryDelaysMs === undefined ? {} : { retryDelaysMs: options.retryDelaysMs }),
  });
  const claimer = createDispatcher({
    dispatch: async () => queue.enqueue(await claimScansToQueue(moderation)),
    pollMs: options.pollMs ?? 2000,
  });
  queue.start();
  await claimer.start();
  return {
    stop: async () => {
      await claimer.stop();
      await queue.close();
      await Promise.all(runners.map((runner) => runner.close()));
    },
  };
}
