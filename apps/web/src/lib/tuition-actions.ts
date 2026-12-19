/**
 * [VI] Server action của học phí (I.1, I.2, G2-07): ghi nhận tiền mặt, gia hạn đợt, giảm giá, hủy (hoặc đề nghị hủy)
 *      khoản thu, Chủ TT duyệt/từ chối yêu cầu. Mọi kiểm tra thật (quyền, số tiền, mức giảm, trạng thái) nằm trong
 *      module tuition; ở đây chỉ đọc form, gọi service, xong thì về trang kèm `xong=...`. Không ghi số tiền hay ghi chú
 *      vào log.
 * [EN] Tuition server actions (I.1, I.2, G2-07): record cash, extend an installment, discount, void (or propose a
 *      void), owners approve/reject requests. Every real check (rights, amounts, limits, states) lives in the tuition
 *      module; this file reads the form, calls the service, then redirects with `xong=...`. Amounts and notes are
 *      never logged.
 * @req I.1, I.2
 */
"use server";
import {
  applyDiscount,
  decideApproval,
  extendInstallment,
  recordCashPayment,
  requestVoid,
  tuitionRuntime,
  type DiscountResult,
  type RecordPaymentResult,
  type VoidResult,
} from "@ttt/domain/tuition";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { homeDoneHref } from "./home-messages";
import { requireSession } from "./session";
import {
  chargeHref,
  MY_TUITION_PAGE,
  TUITION_PAGE,
  tuitionHref,
  type TuitionFailureReason,
} from "./tuition-messages";

/** [VI] Trạng thái chung của form học phí. / [EN] Shared tuition form state. */
export interface TuitionFormState {
  attempt: number;
  failure?: TuitionFailureReason;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] tuition ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/** [VI] Làm mới các trang có số liệu học phí. / [EN] Refreshes pages showing tuition. */
function refresh() {
  revalidatePath(TUITION_PAGE, "layout");
  revalidatePath(MY_TUITION_PAGE, "layout");
  revalidatePath("/");
}

/**
 * [VI] Chạy một thao tác: thành công trả `value`, thất bại trả lý do; lỗi hệ thống thành "unavailable".
 * [EN] Runs an action: success gives `value`, failure gives the reason; crashes become "unavailable".
 */
async function attemptWith<S extends { ok: true }>(
  label: string,
  work: () => Promise<S | { ok: false; reason: TuitionFailureReason }>,
): Promise<{ value: S } | { failure: TuitionFailureReason }> {
  try {
    const result = await work();
    return result.ok ? { value: result } : { failure: result.reason };
  } catch (error) {
    logFailure(label, error);
    return { failure: "unavailable" };
  }
}

/**
 * [VI] Ghi nhận tiền mặt vào một đợt rồi về trang khoản thu. / [EN] Records cash into an installment, back to the charge.
 * @req I.2
 */
export async function recordCashAction(
  previous: TuitionFormState,
  form: FormData,
): Promise<TuitionFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const chargeId = field(form, "chargeId");
  const result = await attemptWith<Extract<RecordPaymentResult, { ok: true }>>("cash", () =>
    recordCashPayment(tuitionRuntime(), session, {
      installmentId: field(form, "installmentId"),
      amount: field(form, "amount"),
      note: field(form, "note"),
    }),
  );
  if ("failure" in result) return { attempt, failure: result.failure };
  refresh();
  redirect(`${chargeHref(chargeId, "tien-mat")}&bn=${encodeURIComponent(result.value.receiptId)}`);
}

/**
 * [VI] Gia hạn một đợt rồi về trang khoản thu. / [EN] Extends an installment, back to the charge.
 * @req I.2, I.4
 */
export async function extendAction(
  previous: TuitionFormState,
  form: FormData,
): Promise<TuitionFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const chargeId = field(form, "chargeId");
  const result = await attemptWith("extend", () =>
    extendInstallment(tuitionRuntime(), session, {
      installmentId: field(form, "installmentId"),
      dueOn: field(form, "dueOn"),
      reason: field(form, "reason"),
    }),
  );
  if ("failure" in result) return { attempt, failure: result.failure };
  refresh();
  redirect(chargeHref(chargeId, "gia-han"));
}

/**
 * [VI] Giảm giá (áp thẳng hoặc gửi Chủ TT duyệt) rồi về trang khoản thu. / [EN] Discounts (applied or sent for approval).
 * @req I.1, I.2
 */
export async function discountAction(
  previous: TuitionFormState,
  form: FormData,
): Promise<TuitionFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const chargeId = field(form, "chargeId");
  const result = await attemptWith<Extract<DiscountResult, { ok: true }>>("discount", () =>
    applyDiscount(tuitionRuntime(), session, {
      chargeId,
      kind: field(form, "kind"),
      amount: field(form, "amount"),
      note: field(form, "note"),
    }),
  );
  if ("failure" in result) return { attempt, failure: result.failure };
  refresh();
  redirect(
    chargeHref(chargeId, result.value.outcome === "requested" ? "gui-giam-gia" : "giam-gia"),
  );
}

/**
 * [VI] Hủy khoản thu (Chủ TT) hoặc đề nghị hủy (Giáo vụ). / [EN] Voids a charge (owner) or proposes it (staff).
 * @req I.1, I.2
 */
export async function voidAction(
  previous: TuitionFormState,
  form: FormData,
): Promise<TuitionFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const chargeId = field(form, "chargeId");
  const result = await attemptWith<Extract<VoidResult, { ok: true }>>("void", () =>
    requestVoid(tuitionRuntime(), session, { chargeId, reason: field(form, "reason") }),
  );
  if ("failure" in result) return { attempt, failure: result.failure };
  refresh();
  redirect(chargeHref(chargeId, result.value.outcome === "requested" ? "gui-huy" : "huy"));
}

/**
 * [VI] Chủ TT duyệt hoặc từ chối một yêu cầu; về lại trang đã bấm (khoản thu, thẻ "Chờ duyệt" hoặc trang chủ).
 * [EN] An owner approves or rejects a request; returns to where it was pressed (the charge, the approvals tab or home).
 * @req I.1
 */
export async function decideAction(
  previous: TuitionFormState,
  form: FormData,
): Promise<TuitionFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const approve = field(form, "decision") === "approve";
  const result = await attemptWith("decide", () =>
    decideApproval(tuitionRuntime(), session, {
      approvalId: field(form, "approvalId"),
      approve,
      note: field(form, "note"),
    }),
  );
  if ("failure" in result) return { attempt, failure: result.failure };
  refresh();
  const done = approve ? "duyet" : "tu-choi";
  if (field(form, "from") === "home") redirect(homeDoneHref(done));
  if (field(form, "from") === "queue") redirect(`${tuitionHref("approvals")}&xong=${done}`);
  redirect(chargeHref(field(form, "chargeId"), done));
}
