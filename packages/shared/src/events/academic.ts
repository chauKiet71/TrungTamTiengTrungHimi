/**
 * [VI] Hợp đồng sự kiện của module academic (ADR-0003 danh mục v1, G2-21). Payload chỉ có ID và enum; mọi schema đều
 *      `.strict()`.
 * [EN] Event contracts of the academic module (ADR-0003 catalog v1, G2-21). Payloads carry only IDs and enums; every
 *      schema is `.strict()`.
 * @req R, 14.1
 * @see ADR-0003
 */
import { z } from "zod";

/** [VI] Cách xử lý khi hết hạn bảo lưu. / [EN] What happens when a reservation expires. */
export const RESERVATION_EXPIRY_OUTCOMES = ["keepBalance", "partialRefund", "cancel"] as const;

/**
 * [VI] Hết hạn bảo lưu mà HV chưa quay lại (job hằng ngày). Tiền đã xử lý đồng bộ theo `outcome` trong cùng transaction.
 * [EN] A reservation expired before the student came back (daily job). Money was handled synchronously per `outcome`
 *      in the same transaction.
 */
export const ReservationExpiredV1 = z.strictObject({
  reservationId: z.uuid(),
  enrollmentId: z.uuid(),
  studentId: z.uuid(),
  outcome: z.enum(RESERVATION_EXPIRY_OUTCOMES),
});
