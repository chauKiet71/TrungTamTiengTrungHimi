/**
 * [VI] Khung consumer sự kiện (ADR-0003 mục 3–5). Module nghiệp vụ khai báo consumer bằng `defineConsumer` và xuất từ
 *      index.ts của mình; worker gom lại thành bảng định tuyến (G2-04). Một consumer nghe đúng một loại sự kiện + một
 *      version, chạy trong transaction có khóa idempotent `eventId + tên consumer`. Lỗi tạm thời ném `RetryableError`
 *      (thử lại theo lịch), lỗi không bao giờ tự hết ném `PermanentError` (vào thẳng dead-letter).
 * [EN] The event consumer frame (ADR-0003 sections 3–5). Business modules declare consumers with `defineConsumer` and
 *      export them from their index.ts; the worker gathers them into a routing table (G2-04). A consumer listens to
 *      exactly one event type + version and runs inside a transaction keyed by `eventId + consumer name`. Transient
 *      failures throw `RetryableError` (retried on schedule); failures that never heal throw `PermanentError` (straight
 *      to dead-letter).
 * @req 11
 * @see ADR-0003
 */
import type { EventEnvelope, EventType } from "@ttt/shared/events";
import type { TxClient } from "./runtime";

/** [VI] Tên consumer `<module>.<việc>`, ví dụ `tuition.createCharge`. / [EN] Consumer name `<module>.<task>`. */
export const CONSUMER_NAME_RE = /^[a-z][a-zA-Z]*\.[a-z][a-zA-Z0-9]*$/;

/** [VI] Một consumer sự kiện. / [EN] One event consumer. */
export interface EventConsumer<T extends EventType = EventType> {
  /** [VI] `<module>.<việc>`, duy nhất toàn hệ thống. / [EN] `<module>.<task>`, unique system-wide. */
  name: string;
  type: T;
  version: number;
  /**
   * [VI] Xử lý trong transaction của khóa idempotent. Module thu hẹp `tx` về `ModuleDb` của mình. Không gọi dịch vụ
   *      bên ngoài ở đây (ADR-0003 mục 3).
   * [EN] Runs inside the idempotency-key transaction. The module narrows `tx` to its own `ModuleDb`. No external
   *      calls here (ADR-0003 section 3).
   */
  handle(tx: TxClient, event: EventEnvelope<T>): Promise<void>;
}

/** [VI] Lỗi tạm thời, nên thử lại (thiếu dữ liệu tiền đề, DB bận). / [EN] A transient failure worth retrying. */
export class RetryableError extends Error {
  override name = "RetryableError";
}

/**
 * [VI] Lỗi không tự hết (payload sai, vi phạm bất biến): không thử lại, vào dead-letter ngay. `code` ngắn, không có
 *      dữ liệu cá nhân, được ghi vào `DeadLetter.errorCode`.
 * [EN] A failure that will not heal (bad payload, broken invariant): no retries, straight to dead-letter. `code` is
 *      short, free of personal data, and lands in `DeadLetter.errorCode`.
 */
export class PermanentError extends Error {
  override name = "PermanentError";
  constructor(
    readonly code: string,
    message: string = code,
  ) {
    super(message);
  }
}

/**
 * [VI] Khai báo một consumer, kiểm tên ngay lúc nạp module. / [EN] Declares a consumer, checking its name at load time.
 * @req 11
 */
export function defineConsumer<T extends EventType>(consumer: EventConsumer<T>): EventConsumer<T> {
  if (!CONSUMER_NAME_RE.test(consumer.name)) {
    throw new Error(
      `[events] tên consumer sai dạng "${consumer.name}" / consumer name must look like module.task`,
    );
  }
  if (!Number.isInteger(consumer.version) || consumer.version < 1) {
    throw new Error(`[events] version consumer sai / bad consumer version: ${consumer.name}`);
  }
  return consumer;
}

/** [VI] Bảng định tuyến: tên consumer và (type, version) → consumer. / [EN] Routing table by name and by (type, version). */
export interface ConsumerRoutes {
  /** [VI] Mọi consumer, theo thứ tự khai báo. / [EN] Every consumer, in declaration order. */
  all: readonly EventConsumer[];
  byName: (name: string) => EventConsumer | undefined;
  /** [VI] Các consumer nghe (type, version); rỗng thì sự kiện vẫn được đánh dấu đã phát. / [EN] Listeners; may be empty. */
  forEvent: (type: string, version: number) => readonly EventConsumer[];
}

/**
 * [VI] Gom consumer thành bảng định tuyến. Trùng tên là lỗi lập trình, báo ngay lúc khởi động.
 * [EN] Builds the routing table. A duplicate name is a programming error, reported at startup.
 * @req 11
 */
export function consumerRoutes(consumers: readonly EventConsumer[]): ConsumerRoutes {
  const byName = new Map<string, EventConsumer>();
  const byEvent = new Map<string, EventConsumer[]>();
  for (const consumer of consumers) {
    if (byName.has(consumer.name)) {
      throw new Error(`[events] trùng tên consumer / duplicate consumer: ${consumer.name}`);
    }
    byName.set(consumer.name, consumer);
    const key = `${consumer.type}@${String(consumer.version)}`;
    byEvent.set(key, [...(byEvent.get(key) ?? []), consumer]);
  }
  return {
    all: consumers,
    byName: (name) => byName.get(name),
    forEvent: (type, version) => byEvent.get(`${type}@${String(version)}`) ?? [],
  };
}
