/**
 * [VI] Phát và nhận sự kiện (ADR-0003 mục 2–5, 9; G2-04). Phát: giữ tối đa 100 sự kiện chưa phát, đẩy cho từng
 *      consumer nghe đúng (type, version), rồi đánh dấu đã phát trong cùng transaction. Đẩy lỗi giữa chừng thì
 *      transaction hủy, sự kiện vẫn "chưa phát" và lần sau phát lại (ít nhất một lần). Nhận: ghi khóa `eventId +
 *      consumer` rồi gọi consumer trong cùng transaction, trùng khóa thì bỏ qua (đúng một lần về tác dụng). Hết lượt thử
 *      hoặc lỗi vĩnh viễn thì ghi dead-letter (đã lọc dữ liệu cá nhân). Phát lại bằng tay có audit.
 * [EN] Event dispatch and consumption (ADR-0003 sections 2–5, 9; G2-04). Dispatch: claim at most 100 undispatched
 *      events, hand each to every consumer of its (type, version), then mark them dispatched in the same transaction.
 *      A failed hand-off rolls the transaction back, the events stay "undispatched" and go out again next time
 *      (at-least-once). Consume: write the `eventId + consumer` key and run the consumer in one transaction; a
 *      duplicate key skips (exactly-once in effect). Exhausted retries or permanent errors become a dead-letter
 *      (scrubbed of personal data). Manual replays are audited.
 * @req 11, 9.1, 8.1
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { parseEventEnvelope, type EventEnvelope } from "@ttt/shared/events";
import { PermanentError, type ConsumerRoutes, type EventConsumer } from "../kernel/consumers";
import type { DbClient } from "../kernel/runtime";
import { scrubText } from "../ops";
import * as repo from "./repo";

/** [VI] Phụ thuộc của module sự kiện. / [EN] Events module dependencies. */
export interface EventsDeps {
  db: DbClient;
  now: () => Date;
}

/** [VI] Đẩy một sự kiện cho một consumer (worker: thêm job BullMQ). / [EN] Hands one event to one consumer (worker: a BullMQ job). */
export type Enqueue = (consumer: string, event: EventEnvelope) => Promise<void>;

/** [VI] Số sự kiện mỗi lượt phát (ADR-0003 mục 2). / [EN] Events per dispatch batch (ADR-0003 section 2). */
export const DISPATCH_BATCH = 100;

/** [VI] Giữ outbox đã phát, khóa idempotent, dead-letter đã xử lý bao nhiêu ngày. / [EN] Retention days. */
export const EVENT_RETENTION_DAYS = 30;

/** [VI] Tên job hệ thống ghi audit khi phát lại. / [EN] The system job name audited on replays. */
export const REPLAY_JOB = "worker.events-replay";

const DAY_MS = 86_400_000;

/**
 * [VI] Dựng phong bì từ một dòng outbox. / [EN] Builds the envelope from an outbox row.
 * @req 11
 */
export function envelopeOf(row: repo.OutboxRow): EventEnvelope {
  return {
    eventId: row.eventId,
    type: row.type as EventEnvelope["type"],
    version: row.version,
    aggregateId: row.aggregateId,
    occurredAt: row.occurredAt.toISOString(),
    actor: { kind: row.actorKind, id: row.actorId },
    correlationId: row.correlationId,
    payload: row.payload as EventEnvelope["payload"],
  };
}

/** [VI] Kết quả một lượt phát. / [EN] One dispatch batch result. */
export interface DispatchResult {
  /** [VI] Số sự kiện đã đánh dấu đã phát. / [EN] Events marked dispatched. */
  events: number;
  /** [VI] Số job đã đẩy cho consumer. / [EN] Jobs handed to consumers. */
  jobs: number;
}

/**
 * [VI] Một lượt phát: giữ, đẩy cho consumer, đánh dấu đã phát. Sự kiện không có consumer vẫn được đánh dấu. Lỗi khi
 *      đẩy thì ném ra và cả lượt hủy (không dòng nào bị đánh dấu).
 * [EN] One dispatch batch: claim, hand to consumers, mark dispatched. Events without consumers are still marked.
 *      A hand-off error propagates and the whole batch rolls back (no row is marked).
 * @req 11
 */
export async function dispatchBatch(
  deps: EventsDeps,
  routes: ConsumerRoutes,
  enqueue: Enqueue,
  limit: number = DISPATCH_BATCH,
): Promise<DispatchResult> {
  return deps.db.$transaction(
    async (tx) => {
      const rows = await repo.claimPending(tx, limit);
      let jobs = 0;
      for (const row of rows) {
        const listeners = routes.forEvent(row.type, row.version);
        if (listeners.length === 0) continue;
        const event = envelopeOf(row);
        for (const consumer of listeners) {
          await enqueue(consumer.name, event);
          jobs += 1;
        }
      }
      if (rows.length > 0) {
        await repo.markDispatched(
          tx,
          rows.map((row) => row.seq),
          deps.now(),
        );
      }
      return { events: rows.length, jobs };
    },
    { maxWait: 10_000, timeout: 30_000 },
  );
}

/**
 * [VI] Phát hết hàng chờ, tối đa `maxBatches` lượt (tránh chiếm worker mãi khi sự kiện đổ về liên tục).
 * [EN] Drains the backlog, at most `maxBatches` batches (so a steady stream cannot hog the worker).
 * @req 11
 */
export async function dispatchPending(
  deps: EventsDeps,
  routes: ConsumerRoutes,
  enqueue: Enqueue,
  maxBatches = 20,
): Promise<DispatchResult> {
  const total: DispatchResult = { events: 0, jobs: 0 };
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const result = await dispatchBatch(deps, routes, enqueue);
    total.events += result.events;
    total.jobs += result.jobs;
    if (result.events < DISPATCH_BATCH) break;
  }
  return total;
}

/** [VI] "done" = đã xử lý; "duplicate" = đã xử lý từ trước, bỏ qua. / [EN] Handled now, or already handled before. */
export type ConsumeResult = "done" | "duplicate";

/**
 * [VI] Xử lý một sự kiện cho một consumer. Phong bì sai hợp đồng hoặc gửi nhầm consumer thì ném PermanentError (không
 *      thử lại). Lỗi trong consumer làm hủy cả transaction, kể cả khóa idempotent, nên lần thử sau chạy lại từ đầu.
 * [EN] Handles one event for one consumer. A contract-breaking envelope or the wrong consumer throws PermanentError
 *      (no retries). A consumer error rolls back the whole transaction, idempotency key included, so the next attempt
 *      starts clean.
 * @req 11
 */
export async function consumeEvent(
  deps: EventsDeps,
  consumer: EventConsumer,
  raw: unknown,
): Promise<ConsumeResult> {
  let event: EventEnvelope;
  try {
    event = parseEventEnvelope(raw);
  } catch (error) {
    throw new PermanentError(
      "invalid_envelope",
      error instanceof Error ? error.message : "invalid envelope",
    );
  }
  if (event.type !== consumer.type || event.version !== consumer.version) {
    throw new PermanentError("wrong_consumer", `${event.type}@${String(event.version)}`);
  }
  return deps.db.$transaction(
    async (tx) => {
      if (!(await repo.claimConsumption(tx, event.eventId, consumer.name))) return "duplicate";
      await consumer.handle(tx, event);
      return "done";
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

/**
 * [VI] Mã lỗi ngắn cho dead-letter: `code` của PermanentError, còn lại là tên lỗi. / [EN] Short dead-letter error code.
 * @req 9.1
 */
export function failureCode(error: unknown): string {
  if (error instanceof PermanentError) return scrubText(error.code, 64);
  if (error instanceof Error) return scrubText(error.name || "Error", 64);
  return `Thrown ${typeof error}`;
}

/**
 * [VI] Ghi dead-letter cho (sự kiện, consumer). Thông báo lỗi đã lọc dữ liệu cá nhân (mục 9.1), không có payload.
 * [EN] Records a dead-letter for (event, consumer). The message is scrubbed of personal data (9.1), no payload.
 * @req 9.1, 11
 */
export async function recordDeadLetter(
  deps: EventsDeps,
  failure: { eventId: string; consumer: string; attempts: number; error: unknown },
): Promise<void> {
  await repo.upsertDeadLetter(deps.db, {
    eventId: failure.eventId,
    consumer: failure.consumer,
    attempts: Math.max(1, failure.attempts),
    errorCode: failureCode(failure.error),
    errorMessage: failure.error instanceof Error ? scrubText(failure.error.message, 500) : "",
    at: deps.now(),
  });
}

/** [VI] Kết quả phát lại. / [EN] Replay result. */
export type ReplayResult =
  | { ok: true; outcome: ConsumeResult; resolved: boolean }
  | { ok: false; reason: "unknown_consumer" | "event_not_found" | "not_subscribed" }
  | { ok: false; reason: "failed"; errorCode: string };

/**
 * [VI] Phát lại một sự kiện cho một consumer (lệnh `pnpm events:replay`, chạy trong container worker). Chạy thẳng
 *      consumer (không qua hàng đợi). Thành công thì đóng dead-letter; lỗi thì tăng số lần thử. Mọi lần chạy đều ghi
 *      audit `event.replayed`.
 * [EN] Replays one event for one consumer (the `pnpm events:replay` command, run in the worker container). Runs the
 *      consumer directly (no queue). Success resolves the dead-letter; failure bumps its attempts. Every run is
 *      audited as `event.replayed`.
 * @req 9.1, 11, 3M
 */
export async function replayEvent(
  deps: EventsDeps,
  routes: ConsumerRoutes,
  target: { eventId: string; consumer: string },
): Promise<ReplayResult> {
  const consumer = routes.byName(target.consumer);
  if (!consumer) return { ok: false, reason: "unknown_consumer" };
  const row = await repo.findEvent(deps.db, target.eventId);
  if (!row) return { ok: false, reason: "event_not_found" };
  if (row.type !== consumer.type || row.version !== consumer.version) {
    return { ok: false, reason: "not_subscribed" };
  }
  const audit = (outcome: string) =>
    recordAudit(deps.db, {
      actor: { kind: "system", job: REPLAY_JOB },
      action: "event.replayed",
      resource: { type: "OutboxEvent", id: row.eventId },
      metadata: { consumer: consumer.name, eventType: row.type, outcome },
    });
  try {
    const outcome = await consumeEvent(deps, consumer, envelopeOf(row));
    const resolved = await repo.resolveDeadLetter(deps.db, row.eventId, consumer.name, deps.now());
    await audit(outcome);
    return { ok: true, outcome, resolved };
  } catch (error) {
    const attempts = await repo.deadLetterAttempts(deps.db, row.eventId, consumer.name);
    await recordDeadLetter(deps, {
      eventId: row.eventId,
      consumer: consumer.name,
      attempts: attempts + 1,
      error,
    });
    await audit("failed");
    return { ok: false, reason: "failed", errorCode: failureCode(error) };
  }
}

/**
 * [VI] Dọn bảng sự kiện quá 30 ngày (ADR-0003 mục 9): outbox đã phát, khóa idempotent, dead-letter đã xử lý. Dead-letter
 *      chưa xử lý và sự kiện chưa phát không bao giờ bị xóa.
 * [EN] Purges event tables older than 30 days (ADR-0003 section 9): dispatched outbox rows, idempotency keys, resolved
 *      dead-letters. Unresolved dead-letters and undispatched events are never deleted.
 * @req 8.1
 */
export async function purgeOldEvents(
  deps: EventsDeps,
): Promise<{ outbox: number; consumed: number; deadLetters: number }> {
  return repo.purgeBefore(deps.db, new Date(deps.now().getTime() - EVENT_RETENTION_DAYS * DAY_MS));
}
