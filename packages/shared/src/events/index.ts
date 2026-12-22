/**
 * [VI] Danh mục hợp đồng sự kiện (ADR-0003). Consumer chỉ import từ đây, không import module phát. Khóa là `type`, rồi
 *      `version`. Thêm sự kiện thì thêm vào đây và vào bảng danh mục của ADR-0003 trong cùng thay đổi.
 * [EN] The event contract catalog (ADR-0003). Consumers import from here, never from the emitting module. Keyed by
 *      `type`, then `version`. A new event goes here and into the ADR-0003 catalog table in the same change.
 * @req 3D, 3E, I.1, I.2, I.5, 4P, 6.1, 6.3.6, 11
 * @see ADR-0003
 */
import type { z } from "zod";
import { ReservationExpiredV1 } from "./academic";
import { ProfilePhotoReviewedV1, ProfilePhotoSubmittedV1 } from "./accounts";
import { CallEndedV1 } from "./calls";
import { MessageFlaggedV1 } from "./chat";
import {
  ClassCancelledV1,
  ClassCreatedV1,
  ClassEndedV1,
  ClassOpenedV1,
  ClassTeacherAssignedV1,
  ClassTeacherUnassignedV1,
  EnrollmentAddedV1,
  EnrollmentRemovedV1,
  EnrollmentReservedV1,
  EnrollmentResumedV1,
  EnrollmentTransferredV1,
} from "./classes";
import { HolidayConfirmedV1 } from "./holidays";
import { ScanCompletedV1 } from "./scans";
import { PaymentMatchedV1, PaymentOverpaidV1 } from "./payments";
import { SessionCancelledV1, SessionRescheduledV1 } from "./schedule";
import { BankAccountChangedV1, RefundPaidV1, TuitionPaymentRecordedV1 } from "./tuition";

export { RESERVATION_EXPIRY_OUTCOMES } from "./academic";
export { PHOTO_DECISIONS } from "./accounts";
export { CALL_END_CAUSES } from "./calls";
export { SCAN_FINDINGS, SCAN_SUBJECTS, SCAN_VERDICTS } from "./scans";
export { ENROLLMENT_BILLINGS, ENROLLMENT_ORIGINS, ENROLLMENT_REMOVAL_REASONS } from "./classes";
export { OVERPAYMENT_KINDS, PAYMENT_MATCHED_BY } from "./payments";
export { SESSION_CHANGE_CAUSES } from "./schedule";
export { INSTALLMENT_PAYMENT_STATUSES, REFUND_SOURCES, TUITION_PAYMENT_METHODS } from "./tuition";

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
  "enrollment.transferred": { 1: EnrollmentTransferredV1 },
  "enrollment.reserved": { 1: EnrollmentReservedV1 },
  "enrollment.resumed": { 1: EnrollmentResumedV1 },
  "reservation.expired": { 1: ReservationExpiredV1 },
  "session.cancelled": { 1: SessionCancelledV1 },
  "session.rescheduled": { 1: SessionRescheduledV1 },
  "tuitionPayment.recorded": { 1: TuitionPaymentRecordedV1 },
  "refund.paid": { 1: RefundPaidV1 },
  "bankAccount.changed": { 1: BankAccountChangedV1 },
  "payment.matched": { 1: PaymentMatchedV1 },
  "payment.overpaid": { 1: PaymentOverpaidV1 },
  "profilePhoto.reviewed": { 1: ProfilePhotoReviewedV1 },
  "profilePhoto.submitted": { 1: ProfilePhotoSubmittedV1 },
  "holiday.confirmed": { 1: HolidayConfirmedV1 },
  "call.ended": { 1: CallEndedV1 },
  "message.flagged": { 1: MessageFlaggedV1 },
  "scan.completed": { 1: ScanCompletedV1 },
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
  "enrollment.transferred": 1,
  "enrollment.reserved": 1,
  "enrollment.resumed": 1,
  "reservation.expired": 1,
  "session.cancelled": 1,
  "session.rescheduled": 1,
  "tuitionPayment.recorded": 1,
  "refund.paid": 1,
  "bankAccount.changed": 1,
  "payment.matched": 1,
  "payment.overpaid": 1,
  "profilePhoto.reviewed": 1,
  "profilePhoto.submitted": 1,
  "holiday.confirmed": 1,
  "call.ended": 1,
  "message.flagged": 1,
  "scan.completed": 1,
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

/**
 * [VI] Kiểm một chuỗi có phải tên sự kiện trong danh mục không. / [EN] Whether a string is a catalogued event name.
 * @req 11
 */
export function isEventType(value: string): value is EventType {
  return Object.hasOwn(EVENT_CONTRACTS, value);
}

/** [VI] Phong bì sự kiện sai hợp đồng (tên lạ, version lạ, payload sai). / [EN] An envelope that breaks its contract. */
export class EventContractError extends Error {
  override name = "EventContractError";
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [VI] Đọc và kiểm phong bì nhận từ hàng đợi (dữ liệu thô từ Redis), theo hợp đồng của đúng version ghi trong phong
 *      bì (không phải version đang phát: sự kiện cũ còn trong hàng đợi vẫn đọc được). Sai thì ném EventContractError,
 *      không bao giờ trả dữ liệu chưa kiểm. Thông báo lỗi chỉ có tên trường, không có giá trị.
 * [EN] Reads and checks an envelope taken from a queue (raw data from Redis) against the contract of the version it
 *      carries (not the emitted one: old events still queued stay readable). Throws EventContractError on mismatch and
 *      never returns unchecked data. Error messages name fields only, never values.
 * @req 11
 */
export function parseEventEnvelope(raw: unknown): EventEnvelope {
  const fail = (what: string): never => {
    throw new EventContractError(`[events] phong bì sai / bad envelope: ${what}`);
  };
  if (typeof raw !== "object" || raw === null) return fail("not an object");
  const value = raw as Record<string, unknown>;
  const { eventId, type, version, aggregateId, occurredAt, actor, correlationId, payload } = value;
  if (typeof eventId !== "string" || !UUID.test(eventId)) fail("eventId");
  if (typeof type !== "string" || !isEventType(type)) return fail("type");
  if (typeof version !== "number" || !Number.isInteger(version)) return fail("version");
  if (typeof aggregateId !== "string" || !UUID.test(aggregateId)) fail("aggregateId");
  if (typeof occurredAt !== "string" || !ISO_INSTANT.test(occurredAt)) fail("occurredAt");
  if (typeof correlationId !== "string" || correlationId === "") fail("correlationId");
  const who = actor as { kind?: unknown; id?: unknown } | null;
  if (
    typeof who !== "object" ||
    who === null ||
    (who.kind !== "user" && who.kind !== "system") ||
    typeof who.id !== "string"
  ) {
    fail("actor");
  }
  const contracts: Partial<Record<number, z.ZodType>> = EVENT_CONTRACTS[type];
  const schema = contracts[version];
  if (!schema) return fail(`no contract for ${type}@${String(version)}`);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    return fail(`payload (${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")})`);
  }
  return {
    ...(value as unknown as EventEnvelope),
    payload: parsed.data as EventPayload<EventType>,
  };
}
