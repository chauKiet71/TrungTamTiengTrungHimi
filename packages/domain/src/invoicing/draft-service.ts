/**
 * [VI] Tạo hóa đơn nháp từ sự kiện (mục U, G2B-07), gọi từ consumer trong transaction của sự kiện:
 *      - Khoản đóng: đúng một hóa đơn gốc cho mỗi khoản đóng (khóa duy nhất), nội dung "Học phí lớp X, đợt n/m".
 *      - Hoàn phí: đúng một hóa đơn điều chỉnh giảm cho mỗi lần hoàn phí, gắn hóa đơn gốc đã phát hành gần nhất.
 *      Người mua theo lựa chọn của HV (HV, phụ huynh, công ty), thuế suất theo cài đặt (mặc định không chịu thuế).
 * [EN] Draft invoices from events (section U, G2B-07), called by consumers inside the event transaction:
 *      - Payment: exactly one original per payment (unique key), line "Tuition for class X, installment n/m".
 *      - Refund: exactly one downward adjustment per refund, linked to the latest issued original.
 *      The buyer follows the student's choice (student, guardian, company), the VAT rate the settings (default none).
 * @req U, I.2, I.5
 */
import type { TxClient } from "../kernel/runtime";
import { firstGuardianName, studentBriefs } from "../students";
import { installmentBrief } from "../tuition";
import * as repo from "./repo";
import { buyerFor, paymentDescription, refundDescription } from "./rules";

// [VI] Trong transaction chỉ có một kết nối nên chạy tuần tự, không Promise.all.
// [EN] A transaction holds one connection, so queries run one after another, never Promise.all.
const buyerOf = async (tx: TxClient, studentId: string) => {
  const profile = await repo.findBuyer(tx, studentId);
  const briefs = await studentBriefs(tx, [studentId]);
  const guardianName = await firstGuardianName(tx, studentId);
  return buyerFor({
    profile,
    studentName: briefs.get(studentId)?.fullName ?? "Học viên",
    guardianName,
  });
};

/**
 * [VI] Tạo hóa đơn nháp cho một khoản đóng (bỏ qua nếu đã có). Trả id hóa đơn hoặc null khi số tiền không dương.
 * [EN] Creates the draft for a payment (kept if it exists). Returns the invoice id, or null for a non-positive amount.
 * @req U
 */
export async function draftForPayment(
  tx: TxClient,
  payment: {
    tuitionPaymentId: string;
    studentId: string;
    installmentId: string;
    amountVnd: number;
  },
): Promise<string | null> {
  if (payment.amountVnd <= 0) return null;
  const settings = await repo.findSettings(tx);
  const installment = await installmentBrief(tx, payment.installmentId);
  const buyer = await buyerOf(tx, payment.studentId);
  return repo.insertDraft(tx, {
    kind: "ORIGINAL",
    studentId: payment.studentId,
    paymentId: payment.tuitionPaymentId,
    refundId: null,
    originalId: null,
    amountVnd: payment.amountVnd,
    description: paymentDescription({
      className: installment?.className ?? "",
      seq: installment?.seq ?? 1,
      count: installment?.count ?? 1,
    }),
    vatRate: settings?.vatRate ?? "KCT",
    buyer,
  });
}

/**
 * [VI] Tạo hóa đơn điều chỉnh giảm cho một lần hoàn phí (bỏ qua nếu đã có). Trả id hoặc null khi số tiền không dương.
 * [EN] Creates the downward adjustment for a refund (kept if it exists). Returns the id, or null for a non-positive amount.
 * @req U
 */
export async function adjustmentForRefund(
  tx: TxClient,
  refund: { refundId: string; studentId: string; amountVnd: number },
): Promise<string | null> {
  if (refund.amountVnd <= 0) return null;
  const settings = await repo.findSettings(tx);
  const original = await repo.latestIssuedOriginal(tx, refund.studentId);
  const buyer = await buyerOf(tx, refund.studentId);
  return repo.insertDraft(tx, {
    kind: "ADJUSTMENT",
    studentId: refund.studentId,
    paymentId: null,
    refundId: refund.refundId,
    originalId: original?.id ?? null,
    amountVnd: refund.amountVnd,
    description: refundDescription(),
    vatRate: settings?.vatRate ?? "KCT",
    buyer,
  });
}
