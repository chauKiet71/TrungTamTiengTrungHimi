/**
 * [VI] Ghi nhận tiền chuyển khoản vào một đợt (I.5, G2-16). `payments` gọi hàm này trong cùng transaction lưu giao dịch
 *      SePay (đúng chiều tầng: payments → tuition), nên khớp mã và ghi nhận tiền không bao giờ lệch nhau:
 *      - Ghi tối đa số còn thiếu của đợt; phần thừa trả lại để `payments` đưa vào "Cần xử lý".
 *      - Đợt đã đóng đủ hay khoản thu đã hủy thì không ghi gì, trả lý do.
 *      - Có biên nhận, phát `tuitionPayment.recorded` (method `bankTransfer`), ghi audit (người làm là hệ thống) và báo
 *        HV "Đã nhận học phí" kèm link biên nhận. Mỗi giao dịch ngân hàng chỉ thành một khoản đóng (unique
 *        `bankTransactionId`).
 * [EN] Records transferred money into an installment (I.5, G2-16). `payments` calls this inside the transaction that
 *      stores the SePay transaction (the right tier direction: payments → tuition), so matching and recording never
 *      drift apart:
 *      - Applies at most what the installment still owes; the excess is returned for "Needs review".
 *      - A fully paid installment or a cancelled charge records nothing and says why.
 *      - Issues a receipt, emits `tuitionPayment.recorded` (method `bankTransfer`), audits (actor: system) and tells
 *        the student "Tuition received" with a receipt link. Each bank transaction becomes at most one payment
 *        (unique `bankTransactionId`).
 * @req I.5, I.3, U
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { classNamesById } from "../classes";
import { emitEvent } from "../kernel/events";
import type { TxClient } from "../kernel/runtime";
import { notify } from "../notifications";
import { studentBriefs } from "../students";
import * as repo from "./repo";

/** [VI] Kết quả ghi tiền chuyển khoản. / [EN] Bank payment outcome. */
export type BankPaymentOutcome =
  | {
      status: "recorded";
      studentId: string;
      paymentId: string;
      receiptId: string;
      appliedVnd: number;
      excessVnd: number;
      installmentStatus: "paid" | "partial";
    }
  | { status: "closed"; reason: "paid" | "void"; studentId: string }
  | { status: "missing" };

/**
 * [VI] Đợt hay khoản thu vừa bị người khác đổi (thu tiền mặt cùng lúc): bên gọi chạy lại cả transaction.
 * [EN] The installment or charge changed underneath (cash recorded at the same moment): the caller reruns the
 *      whole transaction.
 */
export class BankPaymentConflict extends Error {
  override name = "BankPaymentConflict";
}

const VND = new Intl.NumberFormat("vi-VN");

/**
 * [VI] Chữ thông báo "Đã nhận học phí". / [EN] The "Tuition received" notification copy.
 * @req I.5, 3K
 */
export function paymentReceivedText(input: {
  className: string;
  seq: number;
  count: number;
  appliedVnd: number;
  remainingVnd: number;
}): { title: string; body: string } {
  const part = input.count > 1 ? ` đợt ${String(input.seq)}/${String(input.count)}` : "";
  const after =
    input.remainingVnd > 0
      ? `Đợt này còn thiếu ${VND.format(input.remainingVnd)}đ.`
      : "Đợt này đã đóng đủ.";
  return {
    title: `Đã nhận ${VND.format(input.appliedVnd)}đ học phí`,
    body: `Trung tâm đã nhận tiền chuyển khoản cho lớp ${input.className}${part}. ${after} Bấm để xem biên nhận.`,
  };
}

/**
 * [VI] Ghi tiền chuyển khoản vào đợt, trong transaction của bên gọi. / [EN] Records a transfer into an installment,
 *      inside the caller's transaction.
 * @req I.5, I.3, U
 */
export async function recordBankPayment(
  tx: TxClient,
  input: { installmentId: string; amountVnd: number; bankTransactionId: string; receivedAt: Date },
): Promise<BankPaymentOutcome> {
  const row = await repo.findInstallment(tx, input.installmentId);
  if (!row) return { status: "missing" };
  const studentId = row.charge.studentId;
  if (row.charge.status === "VOID") return { status: "closed", reason: "void", studentId };
  const remaining = row.amountVnd - row.paidVnd;
  if (row.charge.status !== "OPEN" || remaining <= 0) {
    return { status: "closed", reason: "paid", studentId };
  }
  const appliedVnd = Math.min(input.amountVnd, remaining);
  const excessVnd = input.amountVnd - appliedVnd;
  const userId = (await studentBriefs(tx, [studentId])).get(studentId)?.userId;
  if (!userId) throw new Error("[tuition] HV không có tài khoản / student has no account");

  if ((await repo.addInstallmentPayment(tx, row, appliedVnd, input.receivedAt)) === 0) {
    throw new BankPaymentConflict();
  }
  if ((await repo.addChargePayment(tx, row.charge, appliedVnd)) === 0) {
    throw new BankPaymentConflict();
  }
  const payment = await repo.insertPayment(tx, {
    chargeId: row.chargeId,
    installmentId: row.id,
    studentId,
    amountVnd: appliedVnd,
    method: "BANK_TRANSFER",
    receivedAt: input.receivedAt,
    recordedById: null,
    note: null,
    bankTransactionId: input.bankTransactionId,
  });
  if (!payment.receipt) throw new Error("[tuition] thiếu biên nhận / receipt missing");
  const installmentStatus: "paid" | "partial" = appliedVnd >= remaining ? "paid" : "partial";

  await emitEvent(tx, {
    type: "tuitionPayment.recorded",
    aggregateId: payment.id,
    payload: {
      tuitionPaymentId: payment.id,
      receiptId: payment.receipt.id,
      chargeId: row.chargeId,
      installmentId: row.id,
      studentId,
      userId,
      amountVnd: appliedVnd,
      method: "bankTransfer",
      installmentStatus,
    },
    actor: { kind: "system", id: "payments.sepay" },
    occurredAt: input.receivedAt,
  });
  await recordAudit(tx, {
    actor: { kind: "system", job: "payments.sepay" },
    action: "tuition.bankRecorded",
    resource: { type: "TuitionPayment", id: payment.id },
    metadata: {
      chargeId: row.chargeId,
      installmentId: row.id,
      bankTransactionId: input.bankTransactionId,
      amountVnd: appliedVnd,
    },
  });
  const className = (await classNamesById(tx, [row.charge.classId])).get(row.charge.classId) ?? "";
  await notify(tx, {
    userIds: [userId],
    kind: "PAYMENT_RECEIVED",
    ...paymentReceivedText({
      className,
      seq: row.seq,
      count: row.charge.installments.length,
      appliedVnd,
      remainingVnd: remaining - appliedVnd,
    }),
    href: `/hoc-phi/bien-nhan/${payment.receipt.id}`,
    dedupeKey: `nhan:${payment.id}`,
  });
  return {
    status: "recorded",
    studentId,
    paymentId: payment.id,
    receiptId: payment.receipt.id,
    appliedVnd,
    excessVnd,
    installmentStatus,
  };
}
