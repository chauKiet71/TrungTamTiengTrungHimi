/**
 * [VI] Danh mục hợp đồng sự kiện (ADR-0003). Consumer chỉ import từ đây, không import module phát. Khóa là `type`, rồi
 *      `version`. Thêm sự kiện thì thêm vào đây và vào bảng danh mục của ADR-0003 trong cùng thay đổi.
 * [EN] The event contract catalog (ADR-0003). Consumers import from here, never from the emitting module. Keyed by
 *      `type`, then `version`. A new event goes here and into the ADR-0003 catalog table in the same change.
 * @req 3D, 11
 * @see ADR-0003
 */
import type { z } from "zod";
import {
  ClassCancelledV1,
  ClassCreatedV1,
  ClassEndedV1,
  ClassOpenedV1,
  ClassTeacherAssignedV1,
  ClassTeacherUnassignedV1,
  EnrollmentAddedV1,
  EnrollmentRemovedV1,
} from "./classes";

export { ENROLLMENT_BILLINGS, ENROLLMENT_ORIGINS, ENROLLMENT_REMOVAL_REASONS } from "./classes";

/**
 * [VI] Mọi hợp đồng đang dùng: tên sự kiện → version → schema Zod của payload.
 * [EN] Every live contract: event name → version → payload Zod schema.
 */
export const EVENT_CONTRACTS = {
  "class.created": { 1: ClassCreatedV1 },
  "class.opened": { 1: ClassOpenedV1 },
  "class.ended": { 1: ClassEndedV1 },
  "class.cancelled": { 1: ClassCancelledV1 },
  "class.teacherAssigned": { 1: ClassTeacherAssignedV1 },
  "class.teacherUnassigned": { 1: ClassTeacherUnassignedV1 },
  "enrollment.added": { 1: EnrollmentAddedV1 },
  "enrollment.removed": { 1: EnrollmentRemovedV1 },
} as const;

/** [VI] Tên một sự kiện. / [EN] An event name. */
export type EventType = keyof typeof EVENT_CONTRACTS;

/** [VI] Version mới nhất đang phát của mỗi sự kiện. / [EN] The latest emitted version of each event. */
export const CURRENT_VERSION = {
  "class.created": 1,
  "class.opened": 1,
  "class.ended": 1,
  "class.cancelled": 1,
  "class.teacherAssigned": 1,
  "class.teacherUnassigned": 1,
  "enrollment.added": 1,
  "enrollment.removed": 1,
} as const satisfies { [T in EventType]: keyof (typeof EVENT_CONTRACTS)[T] };

/** [VI] Payload của version đang phát. / [EN] The payload of the emitted version. */
export type EventPayload<T extends EventType> = z.infer<
  (typeof EVENT_CONTRACTS)[T][(typeof CURRENT_VERSION)[T]]
>;

/**
 * [VI] Phong bì sự kiện (ADR-0003 mục 1). / [EN] The event envelope (ADR-0003 section 1).
 */
export interface EventEnvelope<T extends EventType = EventType> {
  eventId: string;
  type: T;
  version: number;
  aggregateId: string;
  /** [VI] ISO, UTC. / [EN] ISO, UTC. */
  occurredAt: string;
  actor: { kind: "user" | "system"; id: string };
  correlationId: string;
  payload: EventPayload<T>;
}

/**
 * [VI] Kiểm payload theo hợp đồng của version đang phát. Sai thì ném lỗi: đó là lỗi lập trình, không phải lỗi người
 *      dùng, và sự kiện sai không được vào outbox.
 * [EN] Checks a payload against the emitted version's contract. Throws on mismatch: that is a programming error, not a
 *      user error, and a bad event must never reach the outbox.
 * @req 11
 */
export function checkEventPayload<T extends EventType>(type: T, payload: unknown): EventPayload<T> {
  const contracts: Partial<Record<number, z.ZodType>> = EVENT_CONTRACTS[type];
  const schema = contracts[CURRENT_VERSION[type]];
  if (!schema) throw new Error(`[events] thiếu hợp đồng / missing contract: ${type}`);
  return schema.parse(payload) as EventPayload<T>;
}
