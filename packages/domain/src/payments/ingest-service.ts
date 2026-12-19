/**
 * [VI] Nhận một giao dịch ngân hàng từ SePay (webhook G2-16 hoặc đối soát G2-17) và đối chiếu (I.5):
 *      1. Lưu dòng `BankTransaction` với dữ liệu thô TRƯỚC mọi việc khác: trùng mã giao dịch SePay thì unique báo lỗi
 *         ngay, không có khoản đóng nào được ghi hai lần.
 *      2. Tiền ra: đánh dấu bỏ qua.
 *      3. Tìm mã `HM…` trong nội dung (và trường `code`): không có mã, mã lạ, hay nhiều đợt khác nhau → "Giao dịch chưa
 *         khớp" để Giáo vụ gán tay (G2-18).
 *      4. Đúng một đợt: gọi `tuition.recordBankPayment` trong cùng transaction. Thiếu → ghi một phần; thừa → ghi đủ,
 *         phần thừa vào "Cần xử lý"; đợt đã đóng đủ hay khoản thu đã hủy → cả số vào "Cần xử lý". Phát
 *         `payment.matched` / `payment.overpaid`.
 *      Đợt bị thu tiền mặt cùng lúc (xung đột) thì chạy lại cả transaction, tối đa 3 lần.
 * [EN] Takes one bank transaction from SePay (webhook G2-16 or reconciliation G2-17) and matches it (I.5):
 *      1. Store the `BankTransaction` row with its raw data BEFORE anything else: a repeated SePay id hits the unique
 *         key at once, so no payment is ever recorded twice.
 *      2. Money out: marked ignored.
 *      3. Find `HM…` codes in the note (and the `code` field): none, unknown, or several installments → "Unmatched"
 *         for staff to assign by hand (G2-18).
 *      4. Exactly one installment: call `tuition.recordBankPayment` in the same transaction. Short → partial; over →
 *         paid in full with the excess in "Needs review"; paid installment or cancelled charge → the whole amount in
 *         "Needs review". Emits `payment.matched` / `payment.overpaid`.
 *      A concurrent cash payment on the installment (conflict) reruns the whole transaction, up to 3 times.
 * @req I.5, I.3
 * @see ADR-0003
 */
import { emitEvent } from "../kernel/events";
import { isUniqueViolation, type TxClient } from "../kernel/runtime";
import { BankPaymentConflict, recordBankPayment } from "../tuition";
import * as repo from "./repo";
import { findPaymentCodes } from "./rules";
import type { IncomingTransfer } from "./sepay";
import type { PaymentsDeps } from "./service";

/** [VI] Nguồn giao dịch. / [EN] Transaction source. */
export type TransferSource = "WEBHOOK" | "RECONCILE";

/** [VI] Kết quả nhận một giao dịch. / [EN] Outcome of taking one transaction. */
export type IngestResult =
  | { status: "duplicate" }
  | { status: "ignored"; bankTransactionId: string }
  | { status: "matched"; bankTransactionId: string; partial: boolean }
  | {
      status: "unmatched";
      bankTransactionId: string;
      issue: "NO_CODE" | "UNKNOWN_CODE" | "MANY_CODES";
    }
  | {
      status: "needs_review";
      bankTransactionId: string;
      issue: "OVERPAID" | "CLOSED_INSTALLMENT" | "CANCELLED_CHARGE";
    };

const ACTOR = { kind: "system", id: "payments.sepay" } as const;
const MAX_ATTEMPTS = 3;

/**
 * [VI] Mọi mã chuyển khoản khác nhau trong nội dung và trường `code`. / [EN] Distinct codes in the note and `code`.
 * @req I.5
 */
export function codesOf(transfer: Pick<IncomingTransfer, "content" | "code">): string[] {
  return [
    ...new Set([...findPaymentCodes(transfer.content), ...findPaymentCodes(transfer.code ?? "")]),
  ];
}

/** [VI] Các đợt khác nhau ứng với các mã. / [EN] Distinct installments behind the codes. */
async function installmentsOf(tx: TxClient, codes: readonly string[]): Promise<string[]> {
  const found = new Set<string>();
  for (const code of codes) {
    const row = await repo.findInstallmentByCode(tx, code);
    if (row) found.add(row.installmentId);
  }
  return [...found];
}

/**
 * [VI] Nhận và đối chiếu một giao dịch. Gọi lại với cùng mã giao dịch SePay luôn trả `duplicate`.
 * [EN] Takes and matches one transaction. Calling again with the same SePay id always returns `duplicate`.
 * @req I.5, I.3
 */
export async function ingestTransfer(
  deps: PaymentsDeps,
  transfer: IncomingTransfer,
  source: TransferSource,
): Promise<IngestResult> {
  if (await repo.findTransactionBySepayId(deps.db, transfer.sepayId)) {
    return { status: "duplicate" };
  }
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await deps.transact((tx) => ingestIn(tx, deps.now(), transfer, source));
    } catch (error) {
      if (isUniqueViolation(error)) return { status: "duplicate" };
      if (error instanceof BankPaymentConflict && attempt < MAX_ATTEMPTS) continue;
      throw error;
    }
  }
}

/** [VI] Phần chạy trong transaction. / [EN] The transactional part. */
async function ingestIn(
  tx: TxClient,
  now: Date,
  transfer: IncomingTransfer,
  source: TransferSource,
): Promise<IngestResult> {
  const outgoing = transfer.direction === "OUT";
  // [VI] Lưu trước với trạng thái tạm hợp lệ, rồi ghi kết quả. / [EN] Store first with a valid interim state.
  const { id } = await repo.insertTransaction(tx, {
    sepayId: transfer.sepayId,
    source,
    direction: transfer.direction,
    amountVnd: BigInt(transfer.amountVnd),
    content: transfer.content,
    referenceCode: transfer.referenceCode,
    gateway: transfer.gateway,
    accountNumber: transfer.accountNumber,
    transactionAt: transfer.transactionAt,
    raw: JSON.parse(JSON.stringify(transfer.raw)) as object,
    status: outgoing ? "IGNORED" : "UNMATCHED",
    issue: outgoing ? null : "NO_CODE",
    receivedAt: now,
  });
  if (outgoing) return { status: "ignored", bankTransactionId: id };

  const unmatched = async (issue: "NO_CODE" | "UNKNOWN_CODE" | "MANY_CODES") => {
    await repo.finishTransaction(tx, id, { status: "UNMATCHED", issue });
    return { status: "unmatched" as const, bankTransactionId: id, issue };
  };
  const codes = codesOf(transfer);
  if (codes.length === 0 || transfer.amountVnd <= 0) return unmatched("NO_CODE");
  const installments = await installmentsOf(tx, codes);
  if (installments.length === 0) return unmatched("UNKNOWN_CODE");
  if (installments.length > 1) return unmatched("MANY_CODES");
  const installmentId = installments[0] ?? "";

  const outcome = await recordBankPayment(tx, {
    installmentId,
    amountVnd: transfer.amountVnd,
    bankTransactionId: id,
    receivedAt: transfer.transactionAt,
  });
  if (outcome.status === "missing") return unmatched("UNKNOWN_CODE");

  if (outcome.status === "closed") {
    const issue = outcome.reason === "void" ? "CANCELLED_CHARGE" : "CLOSED_INSTALLMENT";
    await repo.finishTransaction(tx, id, {
      status: "NEEDS_REVIEW",
      issue,
      installmentId,
      excessVnd: BigInt(transfer.amountVnd),
    });
    await emitOverpaid(tx, now, {
      bankTransactionId: id,
      studentId: outcome.studentId,
      installmentId,
      excessAmountVnd: transfer.amountVnd,
      kind: outcome.reason === "void" ? "cancelledCharge" : "closedInstallment",
    });
    return { status: "needs_review", bankTransactionId: id, issue };
  }

  await repo.finishTransaction(tx, id, {
    status: outcome.excessVnd > 0 ? "NEEDS_REVIEW" : "MATCHED",
    issue: outcome.excessVnd > 0 ? "OVERPAID" : null,
    installmentId,
    matchedVnd: outcome.appliedVnd,
    excessVnd: BigInt(outcome.excessVnd),
  });
  await emitEvent(tx, {
    type: "payment.matched",
    aggregateId: id,
    payload: {
      bankTransactionId: id,
      installmentId,
      amountVnd: outcome.appliedVnd,
      matchedBy: source === "WEBHOOK" ? "webhook" : "reconcile",
      receivedAt: transfer.transactionAt.toISOString(),
    },
    actor: ACTOR,
    occurredAt: now,
  });
  if (outcome.excessVnd > 0) {
    await emitOverpaid(tx, now, {
      bankTransactionId: id,
      studentId: outcome.studentId,
      installmentId,
      excessAmountVnd: outcome.excessVnd,
      kind: "excess",
    });
    return { status: "needs_review", bankTransactionId: id, issue: "OVERPAID" };
  }
  return {
    status: "matched",
    bankTransactionId: id,
    partial: outcome.installmentStatus === "partial",
  };
}

/** [VI] Phát `payment.overpaid`. / [EN] Emits `payment.overpaid`. */
async function emitOverpaid(
  tx: TxClient,
  now: Date,
  payload: {
    bankTransactionId: string;
    studentId: string;
    installmentId: string;
    excessAmountVnd: number;
    kind: "excess" | "closedInstallment" | "cancelledCharge";
  },
): Promise<void> {
  await emitEvent(tx, {
    type: "payment.overpaid",
    aggregateId: payload.bankTransactionId,
    payload,
    actor: ACTOR,
    occurredAt: now,
  });
}

/**
 * [VI] Lần cuối nhận webhook (cho cảnh báo 3 ngày ở G2-17). / [EN] Last webhook receipt (for G2-17's 3-day alert).
 * @req I.5, 9.1
 */
export function lastWebhookAt(deps: Pick<PaymentsDeps, "db">): Promise<Date | null> {
  return repo.lastReceivedAt(deps.db, "WEBHOOK");
}
