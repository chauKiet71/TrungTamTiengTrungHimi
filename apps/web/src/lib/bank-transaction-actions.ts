/**
 * [VI] Server action xử lý giao dịch ngân hàng (I.5, I.2, G2-18): gán tay giao dịch chưa khớp, trừ tiền thừa vào đợt
 *      khác, đề xuất hoàn tiền, Chủ TT xác nhận/từ chối hoàn, đánh dấu không phải học phí. Mọi kiểm tra thật (quyền,
 *      trạng thái, cùng HV) nằm trong module payments; ở đây chỉ đọc form, gọi service, xong thì về trang giao dịch kèm
 *      `xong=...`. Không ghi số tiền hay ghi chú vào log.
 * [EN] Bank transaction server actions (I.5, I.2, G2-18): assign unmatched transactions, apply excess elsewhere, propose
 *      a refund, owners confirm/reject it, mark as not tuition. Every real check (rights, state, same student) lives
 *      in the payments module; this file reads the form, calls the service, then redirects with `xong=...`. Amounts
 *      and notes are never logged.
 * @req I.5, I.2
 */
"use server";
import {
  applyBankExcess,
  assignBankTransaction,
  decideBankRefund,
  dismissBankTransaction,
  paymentsRuntime,
  proposeBankRefund,
  type ApplyResult,
  type AssignResult,
} from "@ttt/domain/payments";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  BANK_PAGE,
  bankTransactionHref,
  type BankFailureReason,
} from "./bank-transaction-messages";
import { homeDoneHref } from "./home-messages";
import { requireSession } from "./session";
import { MY_TUITION_PAGE, TUITION_PAGE } from "./tuition-messages";

/** [VI] Trạng thái chung của form. / [EN] Shared form state. */
export interface BankFormState {
  attempt: number;
  failure?: BankFailureReason;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Làm mới các trang có số liệu học phí. / [EN] Refreshes pages showing tuition figures. */
function refresh() {
  revalidatePath(BANK_PAGE, "layout");
  revalidatePath(TUITION_PAGE, "layout");
  revalidatePath(MY_TUITION_PAGE, "layout");
  revalidatePath("/");
}

/**
 * [VI] Chạy một thao tác: thành công trả `value`, thất bại trả lý do; lỗi hệ thống thành "unavailable".
 * [EN] Runs an action: success gives `value`, failure gives the reason; crashes become "unavailable".
 */
async function attempt<S extends { ok: true }>(
  label: string,
  work: () => Promise<S | { ok: false; reason: BankFailureReason }>,
): Promise<{ value: S } | { failure: BankFailureReason }> {
  try {
    const result = await work();
    return result.ok ? { value: result } : { failure: result.reason };
  } catch (error) {
    console.error(`[web] bank ${label} failed`, error instanceof Error ? error.message : "unknown");
    return { failure: "unavailable" };
  }
}

/**
 * [VI] Gán tay giao dịch chưa khớp vào một đợt. / [EN] Assigns an unmatched transaction to an installment.
 * @req I.5, I.2
 */
export async function assignBankAction(
  previous: BankFormState,
  form: FormData,
): Promise<BankFormState> {
  const session = await requireSession();
  const id = field(form, "bankTransactionId");
  const result = await attempt<Extract<AssignResult, { ok: true }>>("assign", () =>
    assignBankTransaction(paymentsRuntime(), session, {
      bankTransactionId: id,
      installmentId: field(form, "installmentId"),
    }),
  );
  if ("failure" in result) return { attempt: previous.attempt + 1, failure: result.failure };
  refresh();
  redirect(bankTransactionHref(id, result.value.excessVnd > 0 ? "gan-thua" : "gan"));
}

/**
 * [VI] Trừ tiền thừa vào đợt khác của cùng HV. / [EN] Applies excess to another installment of the same student.
 * @req I.5, I.2
 */
export async function applyExcessAction(
  previous: BankFormState,
  form: FormData,
): Promise<BankFormState> {
  const session = await requireSession();
  const id = field(form, "bankTransactionId");
  const result = await attempt<Extract<ApplyResult, { ok: true }>>("apply", () =>
    applyBankExcess(paymentsRuntime(), session, {
      bankTransactionId: id,
      installmentId: field(form, "installmentId"),
    }),
  );
  if ("failure" in result) return { attempt: previous.attempt + 1, failure: result.failure };
  refresh();
  redirect(bankTransactionHref(id, result.value.leftVnd > 0 ? "tru-mot-phan" : "tru"));
}

/**
 * [VI] Đề xuất hoàn phần tiền thừa. / [EN] Proposes refunding the excess.
 * @req I.5, I.2
 */
export async function proposeRefundAction(
  previous: BankFormState,
  form: FormData,
): Promise<BankFormState> {
  const session = await requireSession();
  const id = field(form, "bankTransactionId");
  const result = await attempt("propose", () =>
    proposeBankRefund(paymentsRuntime(), session, {
      bankTransactionId: id,
      note: field(form, "note"),
    }),
  );
  if ("failure" in result) return { attempt: previous.attempt + 1, failure: result.failure };
  refresh();
  redirect(bankTransactionHref(id, "de-xuat"));
}

/**
 * [VI] Chủ TT xác nhận đã hoàn hoặc từ chối. / [EN] An owner confirms the refund or rejects it.
 * @req I.5, I.1
 */
export async function decideRefundAction(
  previous: BankFormState,
  form: FormData,
): Promise<BankFormState> {
  const session = await requireSession();
  const id = field(form, "bankTransactionId");
  const approve = field(form, "decision") === "approve";
  const result = await attempt("decide", () =>
    decideBankRefund(paymentsRuntime(), session, {
      bankTransactionId: id,
      approve,
      note: field(form, "note"),
    }),
  );
  if ("failure" in result) return { attempt: previous.attempt + 1, failure: result.failure };
  refresh();
  if (field(form, "from") === "home") redirect(homeDoneHref(approve ? "hoan" : "tu-choi-hoan"));
  redirect(bankTransactionHref(id, approve ? "hoan" : "tu-choi"));
}

/**
 * [VI] Đánh dấu giao dịch không phải tiền học phí. / [EN] Marks a transaction as not tuition money.
 * @req I.5
 */
export async function dismissBankAction(
  previous: BankFormState,
  form: FormData,
): Promise<BankFormState> {
  const session = await requireSession();
  const id = field(form, "bankTransactionId");
  const result = await attempt("dismiss", () =>
    dismissBankTransaction(paymentsRuntime(), session, {
      bankTransactionId: id,
      note: field(form, "note"),
    }),
  );
  if ("failure" in result) return { attempt: previous.attempt + 1, failure: result.failure };
  refresh();
  redirect(bankTransactionHref(id, "bo-qua"));
}
