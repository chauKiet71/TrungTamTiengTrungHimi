/**
 * [VI] Server action cho hai bước bắt buộc ở lần đăng nhập đầu (3A, G1-08): đặt mật khẩu mới, rồi đồng ý điều khoản.
 *      Mọi kiểm tra thật nằm trong module accounts; ở đây chỉ đọc form, gọi service và chuyển trang.
 *      Không bao giờ ghi mật khẩu ra log.
 * [EN] Server actions for the two mandatory first-sign-in steps (3A, G1-08): set a new password, then accept the
 *      terms. All real checks live in the accounts module; this file only reads the form, calls the service and
 *      redirects. Passwords are never logged.
 * @req 3A
 * @see ADR-0005
 */
"use server";
import { acceptTerms, accountsRuntime, changePassword } from "@ttt/domain/accounts";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNextPath } from "./auth-messages";
import type { PasswordStepFailure, TermsStepFailure } from "./onboarding-messages";
import { clientIp } from "./request-info";
import { SESSION_COOKIE } from "./session-cookie";

/** [VI] Trạng thái form đổi mật khẩu. / [EN] Password form state. */
export interface PasswordStepState {
  failure?: PasswordStepFailure;
  /** [VI] Tăng mỗi lần gửi để form biết mà đưa con trỏ về. / [EN] Bumped per submit so the form can refocus. */
  attempt: number;
}

/** [VI] Trạng thái form điều khoản. / [EN] Terms form state. */
export interface TermsStepState {
  failure?: TermsStepFailure;
}

/**
 * [VI] Đường dẫn quay lại /bat-dau, giữ trang định vào sau khi xong. `buoc=2` báo vừa xong bước 1 để thanh tiến
 *      trình hiện đủ hai bước. / [EN] Back to /bat-dau, keeping the destination. `buoc=2` says step 1 was just done,
 *      so the progress bar shows both steps.
 */
function onboardingPath(next: string, justChangedPassword = false): string {
  const params = new URLSearchParams();
  if (justChangedPassword) params.set("buoc", "2");
  if (next !== "/") params.set("tiep", next);
  const query = params.toString();
  return query ? `/bat-dau?${query}` : "/bat-dau";
}

/**
 * [VI] Bước 1: đặt mật khẩu mới. Hai ô mật khẩu mới phải khớp (kiểm ở đây vì service chỉ nhận một giá trị).
 * [EN] Step 1: set a new password. The two new-password fields must match (checked here, as the service takes one).
 * @req 3A
 */
export async function changePasswordAction(
  previous: PasswordStepState,
  form: FormData,
): Promise<PasswordStepState> {
  const attempt = previous.attempt + 1;
  const currentPassword = String(form.get("currentPassword") ?? "");
  const newPassword = String(form.get("newPassword") ?? "");
  const next = safeNextPath(form.get("tiep"));
  if (newPassword !== String(form.get("confirmPassword") ?? "")) {
    return { attempt, failure: { reason: "mismatch" } };
  }

  let result: Awaited<ReturnType<typeof changePassword>>;
  try {
    result = await changePassword(
      await accountsRuntime(),
      (await cookies()).get(SESSION_COOKIE)?.value,
      { currentPassword, newPassword, ipAddress: clientIp(await headers()) },
    );
  } catch (error) {
    console.error(
      "[web] change password failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (result.ok) redirect(onboardingPath(next, true));
  if (result.reason === "no_session") redirect("/dang-nhap");
  return { attempt, failure: result };
}

/**
 * [VI] Bước 2: đồng ý điều khoản. Xong thì vào trang định vào (mặc định trang chủ).
 * [EN] Step 2: accept the terms. When done, go to the intended page (home by default).
 * @req 3A
 */
export async function acceptTermsAction(
  _previous: TermsStepState,
  form: FormData,
): Promise<TermsStepState> {
  const next = safeNextPath(form.get("tiep"));
  if (form.get("agree") !== "on") return { failure: { reason: "not_checked" } };

  const requestHeaders = await headers();
  let result: Awaited<ReturnType<typeof acceptTerms>>;
  try {
    result = await acceptTerms(
      await accountsRuntime(),
      (await cookies()).get(SESSION_COOKIE)?.value,
      {
        termsVersion: String(form.get("termsVersion") ?? ""),
        ipAddress: clientIp(requestHeaders),
        userAgent: requestHeaders.get("user-agent") ?? undefined,
      },
    );
  } catch (error) {
    console.error("[web] accept terms failed", error instanceof Error ? error.message : "unknown");
    return { failure: { reason: "unavailable" } };
  }
  if (result.ok) redirect(next);
  if (result.reason === "no_session") redirect("/dang-nhap");
  if (result.reason === "change_password_first") redirect(onboardingPath(next));
  return { failure: result };
}
