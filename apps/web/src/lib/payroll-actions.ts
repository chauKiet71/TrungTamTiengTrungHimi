/**
 * [VI] Server action của lương GV (3J, G6-02): Chủ TT chốt lương một tháng và mở lại tháng đã chốt. Mọi kiểm tra thật
 *      (chỉ Chủ TT, tháng đã qua hết, chưa chốt) nằm trong module payroll; ở đây đọc form, gọi service, xong thì về
 *      trang bảng lương kèm `xong=...`. Không ghi số tiền vào log.
 * [EN] Payroll server actions (3J, G6-02): owners close a month's payroll and reopen a closed one. Every real check
 *      (owners only, month over, not yet closed) lives in the payroll module; this file reads the form, calls the
 *      service and returns to the payroll page with `xong=...`. Amounts are never logged.
 * @req 3J
 */
"use server";
import {
  closePayroll,
  monthKey,
  parseMonth,
  payrollRuntime,
  reopenPayroll,
} from "@ttt/domain/payroll";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PAYROLL_PAGE, payrollHref, type PayrollFailureReason } from "./payroll-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái form lương. / [EN] Payroll form state. */
export interface PayrollFormState {
  attempt: number;
  failure?: PayrollFailureReason;
}

/** [VI] Tháng gửi lên trong form. / [EN] The month sent in the form. */
function monthOfForm(form: FormData): Date | null {
  const value = form.get("month");
  return parseMonth(typeof value === "string" ? value : undefined);
}

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] payroll ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/**
 * [VI] Chốt lương một tháng. / [EN] Closes a month's payroll.
 * @req 3J
 */
export async function closePayrollAction(
  previous: PayrollFormState,
  form: FormData,
): Promise<PayrollFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const month = monthOfForm(form);
  if (!month) return { attempt, failure: "not_over" };
  try {
    const result = await closePayroll(payrollRuntime(), session, month);
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("close", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(PAYROLL_PAGE);
  redirect(`${payrollHref(PAYROLL_PAGE, monthKey(month))}&xong=chot`);
}

/**
 * [VI] Mở lại tháng đã chốt để tính lại. / [EN] Reopens a closed month to recompute.
 * @req 3J
 */
export async function reopenPayrollAction(
  previous: PayrollFormState,
  form: FormData,
): Promise<PayrollFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const month = monthOfForm(form);
  if (!month) return { attempt, failure: "not_closed" };
  try {
    const result = await reopenPayroll(payrollRuntime(), session, month);
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("reopen", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(PAYROLL_PAGE);
  redirect(`${payrollHref(PAYROLL_PAGE, monthKey(month))}&xong=mo-lai`);
}
