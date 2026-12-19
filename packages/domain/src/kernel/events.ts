/**
 * [VI] Ghi sự kiện vào outbox trong cùng transaction với thay đổi nghiệp vụ (ADR-0003 mục 1). Rollback thì không có sự
 *      kiện. Payload được kiểm theo hợp đồng ở `@ttt/shared/events` trước khi ghi; sai là lỗi lập trình và làm hỏng cả
 *      transaction. Dispatcher trong worker (G2-04) đọc bảng này và phát cho consumer. Chỉ module chủ aggregate gọi.
 * [EN] Writes an event to the outbox in the same transaction as the business change (ADR-0003 section 1). A rollback
 *      leaves no event. The payload is checked against its `@ttt/shared/events` contract first; a mismatch is a
 *      programming error and fails the whole transaction. The worker dispatcher (G2-04) reads this table and fans out
 *      to consumers. Only the module owning the aggregate calls it.
 * @req 11, 3D
 * @see ADR-0003
 */
import { randomBytes, randomUUID } from "node:crypto";
import {
  checkEventPayload,
  CURRENT_VERSION,
  type EventPayload,
  type EventType,
} from "@ttt/shared/events";
import type { ModuleDb } from "./runtime";

/** [VI] Phần DB kernel dùng để ghi outbox. / [EN] The kernel DB slice used to write the outbox. */
export type OutboxDb = ModuleDb<"kernel">;

/** [VI] Ai gây ra sự kiện. / [EN] Who caused the event. */
export type EventActor = { kind: "user"; id: string } | { kind: "system"; id: string };

/**
 * [VI] UUIDv7 (RFC 9562): 48 bit mili-giây rồi ngẫu nhiên, nên sắp theo thời gian như khóa chính trong DB.
 * [EN] UUIDv7 (RFC 9562): 48 bits of milliseconds then randomness, so it sorts by time like the DB keys.
 * @req 11
 */
export function uuidv7(now: Date = new Date()): string {
  const bytes = randomBytes(16);
  const ms = BigInt(now.getTime());
  for (let i = 0; i < 6; i += 1) bytes[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * [VI] Ghi một sự kiện vào outbox, trả eventId. `correlationId` là id request gốc; không có thì tạo mới.
 * [EN] Writes one event to the outbox and returns its eventId. `correlationId` is the originating request id; a fresh
 *      one is made when absent.
 * @req 11
 */
export async function emitEvent<T extends EventType>(
  db: OutboxDb,
  event: {
    type: T;
    aggregateId: string;
    payload: EventPayload<T>;
    actor: EventActor;
    occurredAt: Date;
    correlationId?: string;
  },
): Promise<string> {
  const payload = checkEventPayload(event.type, event.payload);
  const eventId = uuidv7(event.occurredAt);
  await db.outbox.create({
    data: {
      eventId,
      type: event.type,
      version: CURRENT_VERSION[event.type],
      aggregateId: event.aggregateId,
      payload,
      actorKind: event.actor.kind,
      actorId: event.actor.id,
      correlationId: event.correlationId ?? randomUUID(),
      occurredAt: event.occurredAt,
    },
  });
  return eventId;
}
