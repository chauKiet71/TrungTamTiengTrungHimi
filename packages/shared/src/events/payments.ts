/**
 * [VI] Hợp đồng sự kiện của module payments (ADR-0003 danh mục v1, G2-16). Payload chỉ có ID, số tiền nguyên đồng,
 *      enum và thời điểm; nội dung chuyển khoản và tên người chuyển không đi theo sự kiện.
 * [EN] Event contracts of the payments module (ADR-0003 catalog v1, G2-16). Payloads carry only IDs, whole-dong
 *      amounts, enums and timestamps; the transfer note and payer name never travel with the event.
 * @req I.5
 * @see ADR-0003
 */
import { z } from "zod";

const Id = z.uuid();

/** [VI] Cách khớp giao dịch. / [EN] How a transaction was matched. */
export const PAYMENT_MATCHED_BY = ["webhook", "reconcile", "manual"] as const;
/** [VI] Loại tiền thừa. / [EN] Kind of overpayment. */
export const OVERPAYMENT_KINDS = ["excess", "closedInstallment", "cancelledCharge"] as const;

/**
 * [VI] Một giao dịch tiền vào khớp một đợt và đã ghi thành khoản đóng (cùng transaction). `amountVnd` là phần ghi vào
 *      đợt.
 * [EN] An incoming transaction matched an installment and was recorded as a payment (same transaction). `amountVnd`
 *      is the part applied to the installment.
 */
export const PaymentMatchedV1 = z.strictObject({
  bankTransactionId: Id,
  installmentId: Id,
  amountVnd: z.number().int().positive(),
  matchedBy: z.enum(PAYMENT_MATCHED_BY),
  receivedAt: z.iso.datetime(),
});

/**
 * [VI] Tiền chuyển thừa, hoặc chuyển vào đợt đã đóng đủ hay khoản thu đã hủy. Giáo vụ xử lý ở "Cần xử lý" (G2-18).
 * [EN] Money sent in excess, or to a fully paid installment or a cancelled charge. Staff handle it in "Needs review".
 */
export const PaymentOverpaidV1 = z.strictObject({
  bankTransactionId: Id,
  studentId: Id,
  installmentId: Id,
  excessAmountVnd: z.number().int().positive(),
  kind: z.enum(OVERPAYMENT_KINDS),
});
