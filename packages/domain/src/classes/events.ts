/**
 * [VI] Phát sự kiện của module classes (ADR-0003). classes là module duy nhất phát `class.*` và `enrollment.*`. Luôn gọi
 *      bên trong transaction của thao tác, để rollback thì không còn sự kiện.
 * [EN] Emits the classes module events (ADR-0003). classes is the only emitter of `class.*` and `enrollment.*`. Always
 *      called inside the operation's transaction, so a rollback leaves no event.
 * @req 3D, Q, 5
 * @see ADR-0003
 */
import type { EventPayload, EventType } from "@ttt/shared/events";
import { emitEvent, type OutboxDb } from "../kernel/events";

/** [VI] Sự kiện mà classes được phát. / [EN] The events classes may emit. */
export type ClassEventType = Extract<EventType, `class.${string}` | `enrollment.${string}`>;

/**
 * [VI] Ghi một sự kiện của lớp vào outbox, người gây ra là tài khoản đang thao tác.
 * [EN] Writes one class event to the outbox, caused by the acting account.
 * @req 3D
 */
export function emitClassEvent<T extends ClassEventType>(
  tx: OutboxDb,
  event: { type: T; aggregateId: string; payload: EventPayload<T>; actorUserId: string; at: Date },
): Promise<string> {
  return emitEvent(tx, {
    type: event.type,
    aggregateId: event.aggregateId,
    payload: event.payload,
    actor: { kind: "user", id: event.actorUserId },
    occurredAt: event.at,
  });
}

/**
 * [VI] Ngày (UTC 0h) thành "YYYY-MM-DD" cho payload. / [EN] A date (UTC midnight) as "YYYY-MM-DD" for payloads.
 * @req 3D
 */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
