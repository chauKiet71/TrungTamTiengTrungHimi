/**
 * [VI] Truy cập bảng kỹ thuật của sự kiện (ADR-0003): `Outbox` (giữ dòng chưa phát bằng `FOR UPDATE SKIP LOCKED` để
 *      nhiều dispatcher chạy cùng lúc không lấy trùng), `ConsumedEvent` (khóa idempotent), `DeadLetter`. Chỉ
 *      `events/service.ts` gọi file này.
 * [EN] Access to the event technical tables (ADR-0003): `Outbox` (pending rows held with `FOR UPDATE SKIP LOCKED`, so
 *      concurrent dispatchers never claim the same row), `ConsumedEvent` (idempotency keys), `DeadLetter`. Only
 *      `events/service.ts` calls this file.
 * @req 11
 * @see ADR-0003
 */
import type { ModuleDb, OutboxModel } from "@ttt/db";
import type { TxClient } from "../kernel/runtime";

/** [VI] Phần DB của module sự kiện: các bảng kernel. / [EN] The events module DB slice: kernel tables. */
export type EventsDb = ModuleDb<"kernel">;

/** [VI] Trong transaction, thêm câu SQL thô để khóa dòng. / [EN] Inside a transaction, plus raw SQL for row locks. */
export type EventsTx = EventsDb & Pick<TxClient, "$queryRaw">;

/** [VI] Một dòng outbox đã giữ. / [EN] One claimed outbox row. */
export type OutboxRow = Pick<
  OutboxModel,
  | "seq"
  | "eventId"
  | "type"
  | "version"
  | "aggregateId"
  | "payload"
  | "actorKind"
  | "actorId"
  | "correlationId"
  | "occurredAt"
>;

/**
 * [VI] Giữ tối đa `limit` sự kiện chưa phát, theo `seq`. Dòng đang bị dispatcher khác giữ thì bỏ qua.
 * [EN] Claims at most `limit` undispatched events in `seq` order, skipping rows another dispatcher holds.
 * @req 11
 */
export async function claimPending(tx: EventsTx, limit: number): Promise<OutboxRow[]> {
  return tx.$queryRaw<OutboxRow[]>`
    SELECT "seq", "eventId"::text AS "eventId", "type", "version", "aggregateId"::text AS "aggregateId", "payload",
           "actorKind"::text AS "actorKind", "actorId", "correlationId", "occurredAt"
    FROM "Outbox"
    WHERE "dispatchedAt" IS NULL
    ORDER BY "seq"
    LIMIT ${limit}
    FOR UPDATE SKIP LOCKED`;
}

/**
 * [VI] Đánh dấu các dòng đã phát. / [EN] Marks rows as dispatched.
 * @req 11
 */
export async function markDispatched(tx: EventsDb, seqs: bigint[], at: Date): Promise<void> {
  await tx.outbox.updateMany({ where: { seq: { in: seqs } }, data: { dispatchedAt: at } });
}

/**
 * [VI] Tìm một sự kiện theo eventId (để phát lại). / [EN] Finds one event by eventId (for replays).
 * @req 11
 */
export async function findEvent(db: EventsDb, eventId: string): Promise<OutboxRow | null> {
  return db.outbox.findUnique({
    where: { eventId },
    select: {
      seq: true,
      eventId: true,
      type: true,
      version: true,
      aggregateId: true,
      payload: true,
      actorKind: true,
      actorId: true,
      correlationId: true,
      occurredAt: true,
    },
  });
}

/**
 * [VI] Ghi khóa idempotent `eventId + consumer`. Trả false khi đã có (sự kiện này consumer này đã xử lý rồi).
 * [EN] Writes the `eventId + consumer` idempotency key. Returns false when it already exists (already handled).
 * @req 11
 */
export async function claimConsumption(
  tx: EventsDb,
  eventId: string,
  consumer: string,
): Promise<boolean> {
  const result = await tx.consumedEvent.createMany({
    data: [{ eventId, consumer }],
    skipDuplicates: true,
  });
  return result.count === 1;
}

/** [VI] Một lần ghi dead-letter. / [EN] One dead-letter write. */
export interface DeadLetterWrite {
  eventId: string;
  consumer: string;
  attempts: number;
  errorCode: string;
  errorMessage: string;
  at: Date;
}

/**
 * [VI] Số lần đã thử của dead-letter hiện có (0 nếu chưa có). / [EN] Attempts of an existing dead-letter (0 if none).
 * @req 11
 */
export async function deadLetterAttempts(
  db: EventsDb,
  eventId: string,
  consumer: string,
): Promise<number> {
  const row = await db.deadLetter.findUnique({
    where: { eventId_consumer: { eventId, consumer } },
    select: { attempts: true },
  });
  return row?.attempts ?? 0;
}

/**
 * [VI] Ghi hoặc cập nhật dead-letter; lỗi lại sau khi đã xử lý thì mở lại (xóa `resolvedAt`).
 * [EN] Creates or updates a dead-letter; failing again after a resolve reopens it (clears `resolvedAt`).
 * @req 11
 */
export async function upsertDeadLetter(db: EventsDb, row: DeadLetterWrite): Promise<void> {
  await db.deadLetter.upsert({
    where: { eventId_consumer: { eventId: row.eventId, consumer: row.consumer } },
    create: {
      eventId: row.eventId,
      consumer: row.consumer,
      attempts: row.attempts,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      firstFailedAt: row.at,
      lastFailedAt: row.at,
    },
    update: {
      attempts: row.attempts,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      lastFailedAt: row.at,
      resolvedAt: null,
      resolvedById: null,
    },
  });
}

/**
 * [VI] Đánh dấu dead-letter đã xử lý (sau khi phát lại thành công). Trả true nếu có dòng được đóng.
 * [EN] Marks a dead-letter resolved (after a successful replay). Returns true when a row was closed.
 * @req 11
 */
export async function resolveDeadLetter(
  db: EventsDb,
  eventId: string,
  consumer: string,
  at: Date,
): Promise<boolean> {
  const result = await db.deadLetter.updateMany({
    where: { eventId, consumer, resolvedAt: null },
    data: { resolvedAt: at },
  });
  return result.count > 0;
}

/**
 * [VI] Xóa outbox đã phát, khóa idempotent và dead-letter đã xử lý cũ hơn `before` (ADR-0003 mục 9).
 * [EN] Deletes dispatched outbox rows, idempotency keys and resolved dead-letters older than `before` (ADR-0003
 *      section 9).
 * @req 8.1
 */
export async function purgeBefore(
  db: EventsDb,
  before: Date,
): Promise<{ outbox: number; consumed: number; deadLetters: number }> {
  const [outbox, consumed, deadLetters] = await Promise.all([
    db.outbox.deleteMany({ where: { dispatchedAt: { lt: before } } }),
    db.consumedEvent.deleteMany({ where: { consumedAt: { lt: before } } }),
    db.deadLetter.deleteMany({ where: { resolvedAt: { lt: before } } }),
  ]);
  return { outbox: outbox.count, consumed: consumed.count, deadLetters: deadLetters.count };
}
