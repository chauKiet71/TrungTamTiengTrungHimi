/**
 * [VI] Hàng đợi consumer sự kiện trên BullMQ (ADR-0003 mục 2–5, G2-04). Mỗi consumer một hàng `ev.<tên consumer>`,
 *      chạy `concurrency 1`. Job có `jobId = <eventId>__<consumer>` cố định nên đẩy trùng bị BullMQ bỏ qua. Thử lại 8
 *      lần, cách 30 giây → 12 giờ (tổng khoảng 23 giờ). `PermanentError` không thử lại. Lần thử cuối vẫn lỗi hoặc lỗi
 *      vĩnh viễn thì ghi dead-letter (đã lọc dữ liệu cá nhân) trước khi BullMQ đánh dấu job thất bại.
 * [EN] Event consumer queues on BullMQ (ADR-0003 sections 2–5, G2-04). One queue `ev.<consumer name>` per consumer,
 *      `concurrency 1`. Jobs carry a fixed `jobId = <eventId>__<consumer>`, so duplicate hand-offs are dropped by
 *      BullMQ. 8 retries spaced 30 seconds → 12 hours (about 23 hours total). `PermanentError` is never retried. A last
 *      failed attempt or a permanent error records a (scrubbed) dead-letter before BullMQ marks the job failed.
 * @req 11, 9.1
 * @see ADR-0003
 */
import { createNodeRedisClient, Queue, UnrecoverableError, Worker, type Job } from "bullmq";
import {
  consumeEvent,
  PermanentError,
  recordDeadLetter,
  type ConsumerRoutes,
  type Enqueue,
  type EventsDeps,
} from "@ttt/domain/events";
import { createClient } from "redis";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** [VI] Khoảng chờ trước mỗi lần thử lại (ADR-0003 mục 5). / [EN] Delay before each retry (ADR-0003 section 5). */
export const RETRY_DELAYS_MS: readonly number[] = [
  30_000,
  2 * MINUTE,
  10 * MINUTE,
  30 * MINUTE,
  HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
];

/** [VI] Job đã xong giữ 7 ngày (để chặn đẩy trùng), job lỗi giữ 30 ngày. / [EN] Done jobs kept 7 days, failed 30. */
const KEEP_DONE_SECONDS = 7 * 24 * 3600;
const KEEP_FAILED_SECONDS = 30 * 24 * 3600;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [VI] Khoảng chờ cho lần thử lại thứ `attemptsMade` (1 = sau lần chạy đầu). Quá danh sách thì dùng khoảng cuối.
 * [EN] Delay before retry number `attemptsMade` (1 = after the first run). Past the list, the last delay is reused.
 * @req 11
 */
export function retryDelay(
  attemptsMade: number,
  delays: readonly number[] = RETRY_DELAYS_MS,
): number {
  const index = Math.min(Math.max(attemptsMade, 1), delays.length) - 1;
  return delays[index] ?? 0;
}

/**
 * [VI] Tên hàng đợi của một consumer (BullMQ không cho dấu ":"). / [EN] A consumer's queue name (no ":" allowed).
 * @req 11
 */
export function queueName(consumer: string): string {
  return `ev.${consumer}`;
}

/**
 * [VI] eventId của một job: lấy từ dữ liệu, không được thì từ jobId. Không phải UUID thì null.
 * [EN] A job's eventId: from its data, else from its jobId. Null when neither is a UUID.
 * @req 11
 */
export function eventIdOfJob(data: unknown, jobId: string | undefined): string | null {
  const fromData = (data as { eventId?: unknown } | null)?.eventId;
  if (typeof fromData === "string" && UUID.test(fromData)) return fromData;
  const fromId = jobId?.split("__")[0];
  return fromId !== undefined && UUID.test(fromId) ? fromId : null;
}

/** [VI] Tùy chọn của bus sự kiện. / [EN] Event bus options. */
export interface EventBusOptions {
  redisUrl: string;
  routes: ConsumerRoutes;
  deps: EventsDeps;
  /** [VI] Tiền tố khóa Redis (test dùng tiền tố riêng). / [EN] Redis key prefix (tests use their own). */
  prefix?: string;
  /** [VI] Thay lịch thử lại (chỉ test). / [EN] Override the retry schedule (tests only). */
  retryDelaysMs?: readonly number[];
}

/** [VI] Bus sự kiện của worker. / [EN] The worker event bus. */
export interface EventBus {
  /** [VI] Đẩy sự kiện cho consumer (dispatcher gọi). / [EN] Hands an event to a consumer (called by the dispatcher). */
  enqueue: Enqueue;
  /** [VI] Bắt đầu chạy consumer. / [EN] Starts the consumers. */
  startConsumers: () => void;
  /** [VI] Dừng consumer (chờ job đang chạy) rồi đóng hàng đợi. / [EN] Stops consumers (awaiting running jobs), then queues. */
  close: () => Promise<void>;
}

/**
 * [VI] Tạo bus: một hàng đợi + một worker BullMQ cho mỗi consumer. Lỗi kết nối Redis chỉ ghi tên lỗi, client tự nối lại.
 * [EN] Builds the bus: one BullMQ queue + worker per consumer. Redis connection errors only log the error name; the
 *      client reconnects by itself.
 * @req 11
 */
export function createEventBus(options: EventBusOptions): EventBus {
  const delays = options.retryDelaysMs ?? RETRY_DELAYS_MS;
  const attempts = delays.length + 1;
  const connection = () => createNodeRedisClient(createClient({ url: options.redisUrl }));
  const logError = (where: string) => (error: unknown) => {
    console.error(`[worker] ${where}:`, error instanceof Error ? error.name : typeof error);
  };
  const prefix = options.prefix === undefined ? {} : { prefix: options.prefix };

  const queues = new Map<string, Queue>();
  for (const consumer of options.routes.all) {
    const queue = new Queue(queueName(consumer.name), { connection: connection(), ...prefix });
    queue.on("error", logError(`queue ${consumer.name}`));
    queues.set(consumer.name, queue);
  }
  const workers: Worker[] = [];

  const enqueue: Enqueue = async (consumer, event) => {
    const queue = queues.get(consumer);
    if (!queue) throw new Error(`[worker] không có hàng đợi / no queue for ${consumer}`);
    await queue.add(event.type, event, {
      jobId: `${event.eventId}__${consumer}`,
      attempts,
      backoff: { type: "custom" },
      removeOnComplete: { age: KEEP_DONE_SECONDS },
      removeOnFail: { age: KEEP_FAILED_SECONDS },
    });
  };

  const startConsumers = () => {
    for (const consumer of options.routes.all) {
      const handle = async (job: Job) => {
        try {
          return await consumeEvent(options.deps, consumer, job.data);
        } catch (error) {
          const permanent = error instanceof PermanentError;
          if (permanent || job.attemptsMade + 1 >= attempts) {
            const eventId = eventIdOfJob(job.data, job.id);
            if (eventId === null) {
              console.error(
                `[worker] job không có eventId / job without eventId: ${consumer.name}`,
              );
            } else {
              await recordDeadLetter(options.deps, {
                eventId,
                consumer: consumer.name,
                attempts: job.attemptsMade + 1,
                error,
              });
            }
          }
          // [VI] Lỗi vĩnh viễn: báo BullMQ đừng thử lại. / [EN] Permanent: tell BullMQ not to retry.
          if (permanent) throw new UnrecoverableError(error.code);
          throw error;
        }
      };
      const worker = new Worker(queueName(consumer.name), handle, {
        connection: connection(),
        concurrency: 1,
        settings: { backoffStrategy: (attemptsMade: number) => retryDelay(attemptsMade, delays) },
        ...prefix,
      });
      worker.on("error", logError(`consumer ${consumer.name}`));
      workers.push(worker);
    }
  };

  const close = async () => {
    await Promise.all(workers.map((worker) => worker.close()));
    await Promise.all([...queues.values()].map((queue) => queue.close()));
  };

  return { enqueue, startConsumers, close };
}
