/**
 * [VI] Hàng đợi quét trên BullMQ (G5-01), tách hẳn khỏi các hàng `ev.*` của consumer sự kiện (G2-04): một hàng `scan`
 *      riêng với worker riêng, độ đồng thời thấp (mặc định 1), nên ảnh/file đang quét không bao giờ làm chậm việc phát
 *      sự kiện hay thông báo. Job có `jobId = scanId` nên đẩy trùng bị bỏ qua khi job cũ còn sống. Thử lại 3 lần (30
 *      giây, 2 phút); lỗi không thử lại được (loại file lạ) hoặc hết lượt thì gọi `onExhausted` để ghi FAILED. Job xong
 *      hay lỗi đều xóa khỏi Redis: trạng thái thật nằm ở bảng ScanRequest.
 * [EN] The BullMQ scan queue (G5-01), fully apart from the event consumers' `ev.*` queues (G2-04): its own `scan` queue
 *      and worker with low concurrency (default 1), so files being scanned never slow event dispatch or notifications.
 *      Jobs carry `jobId = scanId`, so a duplicate push is dropped while the old job lives. 3 tries (30 seconds, 2
 *      minutes); an unretryable error (odd file type) or the last try calls `onExhausted` to record FAILED. Finished and
 *      failed jobs leave Redis: the truth lives in the ScanRequest table.
 * @req 6.3.6, 9.1
 */
import { createNodeRedisClient, Queue, UnrecoverableError, Worker, type Job } from "bullmq";
import { createClient } from "redis";

/** [VI] Tên hàng đợi quét. / [EN] The scan queue name. */
export const SCAN_QUEUE = "scan";

/** [VI] Khoảng chờ trước mỗi lần thử lại. / [EN] Delay before each retry. */
export const SCAN_RETRY_DELAYS_MS: readonly number[] = [30_000, 120_000];

/** [VI] Lỗi không thử lại (file lạ, file mất). / [EN] An error not worth retrying (odd or missing file). */
export class PermanentScanError extends Error {
  override name = "PermanentScanError";
}

/** [VI] Tùy chọn hàng đợi quét. / [EN] Scan queue options. */
export interface ScanQueueOptions {
  redisUrl: string;
  /** [VI] Số job quét chạy cùng lúc. / [EN] Scan jobs running at once. */
  concurrency: number;
  /** [VI] Quét một yêu cầu; `attempt` bắt đầu từ 1. / [EN] Scans one request; `attempt` starts at 1. */
  process: (scanId: string, attempt: number) => Promise<void>;
  /** [VI] Hết lượt thử hoặc lỗi vĩnh viễn. / [EN] Out of tries or a permanent error. */
  onExhausted: (scanId: string, attempts: number) => Promise<void>;
  /** [VI] Tiền tố khóa Redis (test). / [EN] Redis key prefix (tests). */
  prefix?: string;
  /** [VI] Thay lịch thử lại (test). / [EN] Override the retry schedule (tests). */
  retryDelaysMs?: readonly number[];
}

/** [VI] Hàng đợi quét đang chạy. / [EN] A running scan queue. */
export interface ScanQueue {
  enqueue: (scanIds: readonly string[]) => Promise<void>;
  start: () => void;
  close: () => Promise<void>;
  /** [VI] Số job đang chờ hoặc đang chạy (test, giám sát). / [EN] Waiting or active jobs (tests, monitoring). */
  depth: () => Promise<number>;
}

const errorName = (error: unknown) => (error instanceof Error ? error.name : typeof error);

/**
 * [VI] Tạo hàng đợi quét. / [EN] Creates the scan queue.
 * @req 6.3.6, 9.1
 */
export function createScanQueue(options: ScanQueueOptions): ScanQueue {
  const delays = options.retryDelaysMs ?? SCAN_RETRY_DELAYS_MS;
  const attempts = delays.length + 1;
  const connection = () => createNodeRedisClient(createClient({ url: options.redisUrl }));
  const prefix = options.prefix === undefined ? {} : { prefix: options.prefix };
  const queue = new Queue(SCAN_QUEUE, { connection: connection(), ...prefix });
  queue.on("error", (error) => {
    console.error("[worker] hàng đợi quét lỗi / scan queue error:", errorName(error));
  });
  let worker: Worker | null = null;

  const handle = async (job: Job<{ scanId: string }>) => {
    const { scanId } = job.data;
    const attempt = job.attemptsMade + 1;
    try {
      await options.process(scanId, attempt);
    } catch (error) {
      const permanent = error instanceof PermanentScanError;
      console.error(
        `[worker] quét lỗi / scan failed (lần / try ${String(attempt)}):`,
        errorName(error),
      );
      if (permanent || attempt >= attempts) {
        await options.onExhausted(scanId, attempt);
        if (permanent) throw new UnrecoverableError(error.name);
      }
      throw error;
    }
  };

  return {
    enqueue: async (scanIds) => {
      if (scanIds.length === 0) return;
      await queue.addBulk(
        scanIds.map((scanId) => ({
          name: "scan",
          data: { scanId },
          opts: {
            jobId: scanId,
            attempts,
            backoff: { type: "custom" },
            removeOnComplete: true,
            removeOnFail: true,
          },
        })),
      );
    },
    start: () => {
      if (worker) return;
      worker = new Worker(SCAN_QUEUE, handle, {
        connection: connection(),
        concurrency: options.concurrency,
        settings: {
          backoffStrategy: (attemptsMade: number) =>
            delays[Math.min(Math.max(attemptsMade, 1), delays.length) - 1] ?? 0,
        },
        // [VI] OCR một ảnh lớn có thể mất cả phút: gia hạn khóa job thưa hơn mặc định.
        // [EN] OCR of a big image may take a minute: renew the job lock less eagerly than the default.
        lockDuration: 180_000,
        ...prefix,
      });
      worker.on("error", (error) => {
        console.error("[worker] bộ quét lỗi / scan worker error:", errorName(error));
      });
    },
    close: async () => {
      await worker?.close();
      await queue.close();
    },
    depth: async () => {
      const counts = await queue.getJobCounts("waiting", "active", "delayed", "prioritized");
      return Object.values(counts).reduce((sum, value) => sum + value, 0);
    },
  };
}
