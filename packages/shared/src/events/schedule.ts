/**
 * [VI] Hợp đồng sự kiện của module schedule (ADR-0003 danh mục v1, G2-05). Payload chỉ có ID, giờ, enum; lý do báo nghỉ gõ
 *      tay không đi theo sự kiện (ADR-0003 mục 6). Mọi schema đều `.strict()`.
 * [EN] Event contracts of the schedule module (ADR-0003 catalog v1, G2-05). Payloads carry only IDs, times and enums;
 *      typed cancellation reasons never travel with the event (ADR-0003 section 6). Every schema is `.strict()`.
 * @req 3E, S, R
 * @see ADR-0003
 */
import { z } from "zod";

const Id = z.uuid();
const Instant = z.iso.datetime();

/** [VI] Vì sao buổi nghỉ/dời: ngày nghỉ lễ (G2-19) hay Giáo vụ làm tay. / [EN] Holiday (G2-19) or done by hand. */
export const SESSION_CHANGE_CAUSES = ["holiday", "manual"] as const;
const Cause = z.enum(SESSION_CHANGE_CAUSES);

/** [VI] Admin báo nghỉ một buổi. / [EN] An admin cancelled a session. */
export const SessionCancelledV1 = z.strictObject({
  sessionId: Id,
  classId: Id,
  startsAt: Instant,
  cause: Cause,
});

/** [VI] Giáo vụ dời một buổi sang giờ khác. / [EN] Staff moved a session to another time. */
export const SessionRescheduledV1 = z.strictObject({
  sessionId: Id,
  classId: Id,
  fromStartsAt: Instant,
  toStartsAt: Instant,
  toEndsAt: Instant,
  cause: Cause,
  holidayId: Id.optional(),
});
