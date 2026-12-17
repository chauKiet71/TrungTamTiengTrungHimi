/**
 * [VI] Server action cho các bước bắt buộc trước khi vào app (3A): đặt mật khẩu mới, đồng ý điều khoản (G1-08), bật
 *      và nhập mã 2FA (G1-09).
 *      Mọi kiểm tra thật nằm trong module accounts; ở đây chỉ đọc form, gọi service và chuyển trang.
 *      Không bao giờ ghi mật khẩu hay mã ra log.
 * [EN] Server actions for the mandatory steps before using the app (3A): set a new password, accept the terms (G1-08),
 *      set up and enter 2FA (G1-09).
 *      All real checks live in the accounts module; this file only reads the form, calls the service and
 *      redirects. Passwords and codes are never logged.
 * @req 3A
 * @see ADR-0005
 */
"use server";
import {
  acceptTerms,
  accountsRuntime,
  changePassword,
  confirmTwoFactorSetup,
  verifyTwoFactor,
} from "@ttt/domain/accounts";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNextPath } from "./auth-messages";
import type {
  PasswordStepFailure,
  TermsStepFailure,
  TwoFactorFailure,
} from "./onboarding-messages";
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
 * [VI] Đường dẫn quay lại /bat-dau, giữ trang định vào sau khi xong. `buoc=2` báo đang giữa chuỗi bước để thanh tiến
 *      trình hiện đủ các bước. / [EN] Back to /bat-dau, keeping the destination. `buoc=2` says the user is mid-flow,
 *      so the progress bar shows every step.
 */
function onboardingPath(next: string, midFlow = false): string {
  const params = new URLSearchParams();
  if (midFlow) params.set("buoc", "2");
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
  // [VI] Admin còn bước bật 2FA; trang /bat-dau tự đi tiếp khi không còn bước nào.
  // [EN] Admins still have the 2FA step; /bat-dau moves on by itself when nothing is left.
  if (result.ok) redirect(onboardingPath(next, true));
  if (result.reason === "no_session") redirect("/dang-nhap");
  if (result.reason === "change_password_first") redirect(onboardingPath(next));
  return { failure: result };
}

/** [VI] Trạng thái form bật 2FA. Thành công thì có mã dự phòng để hiện đúng một lần. / [EN] 2FA setup form state. */
export interface TwoFactorSetupState {
  failure?: TwoFactorFailure;
  attempt: number;
  recoveryCodes?: string[];
}

/** [VI] Trạng thái form nhập mã 2FA. / [EN] 2FA code form state. */
export interface TwoFactorVerifyState {
  failure?: TwoFactorFailure;
  attempt: number;
}

/**
 * [VI] Bật 2FA bằng mã đầu tiên từ ứng dụng. Thành công thì trả mã dự phòng (không chuyển trang) để người dùng lưu
 *      trước khi vào app.
 * [EN] Turns 2FA on with the first code from the app. On success it returns the recovery codes (no redirect) so the
 *      user can save them before entering the app.
 * @req 3A
 */
export async function confirmTwoFactorAction(
  previous: TwoFactorSetupState,
  form: FormData,
): Promise<TwoFactorSetupState> {
  const attempt = previous.attempt + 1;
  const next = safeNextPath(form.get("tiep"));
  let result: Awaited<ReturnType<typeof confirmTwoFactorSetup>>;
  try {
    result = await confirmTwoFactorSetup(
      await accountsRuntime(),
      (await cookies()).get(SESSION_COOKIE)?.value,
      { code: String(form.get("code") ?? ""), ipAddress: clientIp(await headers()) },
    );
  } catch (error) {
    console.error("[web] 2FA setup failed", error instanceof Error ? error.message : "unknown");
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (result.ok) return { attempt, recoveryCodes: result.recoveryCodes };
  if (result.reason === "no_session") redirect("/dang-nhap");
  if (result.reason === "already_enabled") redirect(onboardingPath(next));
  return { attempt, failure: result };
}

/**
 * [VI] Nhập mã 2FA (hoặc mã dự phòng) sau khi đăng nhập. Đúng thì đi tiếp.
 * [EN] Enters the 2FA code (or a recovery code) after sign-in. Correct means moving on.
 * @req 3A
 */
export async function verifyTwoFactorAction(
  previous: TwoFactorVerifyState,
  form: FormData,
): Promise<TwoFactorVerifyState> {
  const attempt = previous.attempt + 1;
  const next = safeNextPath(form.get("tiep"));
  let result: Awaited<ReturnType<typeof verifyTwoFactor>>;
  try {
    result = await verifyTwoFactor(
      await accountsRuntime(),
      (await cookies()).get(SESSION_COOKIE)?.value,
      { code: String(form.get("code") ?? ""), ipAddress: clientIp(await headers()) },
    );
  } catch (error) {
    console.error("[web] 2FA verify failed", error instanceof Error ? error.message : "unknown");
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (result.ok || result.reason === "not_enabled") redirect(onboardingPath(next));
  if (result.reason === "no_session") redirect("/dang-nhap");
  return { attempt, failure: result };
}
