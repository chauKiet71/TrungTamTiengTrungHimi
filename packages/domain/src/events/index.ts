/**
 * [VI] API công khai của phần phát/nhận sự kiện (G2-04, ADR-0003): khung consumer, phát từ outbox, nhận idempotent,
 *      dead-letter, phát lại, dọn theo hạn. Worker là nơi duy nhất chạy các hàm này; module nghiệp vụ chỉ dùng
 *      `defineConsumer` và hai loại lỗi.
 * [EN] Public API of event dispatch/consumption (G2-04, ADR-0003): the consumer frame, outbox dispatch, idempotent
 *      consumption, dead-letters, replays and retention cleanup. Only the worker runs these; business modules only use
 *      `defineConsumer` and the two error types.
 * @req 11
 * @see ADR-0003
 */
import { getDb } from "../kernel/runtime";
import type { EventsDeps } from "./service";

export {
  CONSUMER_NAME_RE,
  PermanentError,
  RetryableError,
  consumerRoutes,
  defineConsumer,
  type ConsumerRoutes,
  type EventConsumer,
} from "../kernel/consumers";
// [VI] Ghi sự kiện vào outbox (module nghiệp vụ gọi trong transaction của mình; test worker dùng để tạo sự kiện thật).
// [EN] Writes an event to the outbox (modules call it inside their own transaction; worker tests use it for real events).
export { emitEvent } from "../kernel/events";
export {
  DISPATCH_BATCH,
  EVENT_RETENTION_DAYS,
  REPLAY_JOB,
  consumeEvent,
  dispatchBatch,
  dispatchPending,
  envelopeOf,
  failureCode,
  purgeOldEvents,
  recordDeadLetter,
  replayEvent,
  type ConsumeResult,
  type DispatchResult,
  type Enqueue,
  type EventsDeps,
  type ReplayResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app (DB của tiến trình, giờ hệ thống). / [EN] Real dependencies for apps.
 * @req 11
 */
export function eventsRuntime(): EventsDeps {
  return { db: getDb(), now: () => new Date() };
}
