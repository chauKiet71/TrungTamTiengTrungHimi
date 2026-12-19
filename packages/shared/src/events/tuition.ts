/**
 * [VI] Hợp đồng sự kiện của module tuition (ADR-0003 danh mục v1, G2-07). Payload chỉ có ID, số tiền nguyên đồng và
 *      enum; ghi chú gõ tay không đi theo sự kiện (ADR-0003 mục 6). Mọi schema đều `.strict()`.
 * [EN] Event contracts of the tuition module (ADR-0003 catalog v1, G2-07). Payloads carry only IDs, whole-dong amounts
 *      and enums; typed notes never travel with the event (ADR-0003 section 6). Every schema is `.strict()`.
 * @req I.2, I.3, U
 * @see ADR-0003
 */
import { z } from "zod";

const Id = z.uuid();
const Vnd = z.number().int().positive();

/** [VI] Cách đóng tiền. / [EN] How the money came in. */
export const TUITION_PAYMENT_METHODS = ["cash", "bankTransfer", "balance"] as const;
/** [VI] Đợt sau khoản đóng: đủ hay còn thiếu. / [EN] The installment after the payment: paid or partial. */
export const INSTALLMENT_PAYMENT_STATUSES = ["paid", "partial"] as const;

/**
 * [VI] Ghi nhận một khoản đóng (tiền mặt, chuyển khoản đã khớp, trừ số dư). `invoicing` lập đúng 1 hóa đơn nháp.
 * [EN] A payment was recorded (cash, matched transfer, balance). `invoicing` drafts exactly one invoice.
 */
export const TuitionPaymentRecordedV1 = z.strictObject({
  tuitionPaymentId: Id,
  receiptId: Id,
  chargeId: Id,
  installmentId: Id,
  studentId: Id,
  userId: Id,
  amountVnd: Vnd,
  method: z.enum(TUITION_PAYMENT_METHODS),
  installmentStatus: z.enum(INSTALLMENT_PAYMENT_STATUSES),
});

/**
 * [VI] Chủ TT đổi tài khoản ngân hàng nhận học phí (I.1, G2-12). `notifications` báo mọi Chủ TT. Không mang số tài
 *      khoản; nơi nhận đọc tài khoản hiện tại qua `paymentOptions`/`tuitionSettingsPage` nếu cần.
 * [EN] An owner changed the bank account receiving tuition (I.1, G2-12). `notifications` alerts every owner. Carries no
 *      account number; a consumer reads the current account through the tuition API if needed.
 */
export const BankAccountChangedV1 = z.strictObject({
  changedById: Id,
});

/** [VI] Nguồn của khoản hoàn. / [EN] Where a refund came from. */
export const REFUND_SOURCES = ["withdrawal", "overpayment", "reservationExpiry"] as const;

/**
 * [VI] Giáo vụ ghi nhận đã chi tiền hoàn sau khi Chủ TT duyệt (R, G2-21). Sổ số dư đã trừ trong cùng transaction.
 *      `invoicing` (G4) lập hóa đơn điều chỉnh nếu cần.
 * [EN] Staff recorded paying out a refund after an owner approved it (R, G2-21). The balance ledger was debited in the
 *      same transaction. `invoicing` (G4) issues an adjustment when needed.
 */
export const RefundPaidV1 = z.strictObject({
  refundId: Id,
  studentId: Id,
  chargeId: Id.optional(),
  amountVnd: Vnd,
  source: z.enum(REFUND_SOURCES),
  bankTransactionId: Id.optional(),
});
