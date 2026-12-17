/**
 * [VI] Lời nhắn tiếng Việt cho hai bước bắt buộc ở lần đăng nhập đầu (3A, G1-08): đặt mật khẩu mới và đồng ý điều
 *      khoản. Hàm thuần, chạy được ở máy chủ và trình duyệt, để form và test dùng chung một nguồn chữ.
 * [EN] Vietnamese copy for the two mandatory first-sign-in steps (3A, G1-08): setting a new password and accepting the
 *      terms. Pure functions for server and browser, so the forms and tests share one source of text.
 * @req 3A
 */
import { MIN_PASSWORD_LENGTH, type PasswordIssue } from "@ttt/domain/accounts/client";
import type { Notice } from "./auth-messages";

/** [VI] Lỗi ở bước đổi mật khẩu. / [EN] Failure at the password step. */
export type PasswordStepFailure =
  | { reason: "invalid_input" | "same_as_current" | "mismatch" | "unavailable" }
  | { reason: "weak_password"; issues: PasswordIssue[] }
  | { reason: "wrong_current_password"; failuresLeft: number }
  | { reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number };

/** [VI] Lỗi ở bước đồng ý điều khoản. / [EN] Failure at the terms step. */
export type TermsStepFailure = {
  reason:
    "invalid_input" | "outdated_version" | "change_password_first" | "not_checked" | "unavailable";
};

/**
 * [VI] Các dòng kiểm tra hiện dưới ô mật khẩu mới, theo thứ tự hiển thị. `too_long` chỉ hiện khi vi phạm.
 * [EN] Checklist lines under the new-password field, in display order. `too_long` only shows when violated.
 * @req 3A
 */
export const PASSWORD_RULE_LABEL: Record<PasswordIssue, string> = {
  too_short: `Ít nhất ${String(MIN_PASSWORD_LENGTH)} ký tự`,
  contains_username: "Không chứa tên đăng nhập",
  too_common: "Không phải mật khẩu quá phổ biến (như matkhau123)",
  too_long: "Không quá 128 ký tự",
};

const minutes = (seconds: number) => String(Math.max(1, Math.ceil(seconds / 60)));

/**
 * [VI] Lỗi bước đổi mật khẩu → lời nhắn. / [EN] Password step failure → notice.
 * @req 3A
 */
export function noticeForPasswordFailure(failure: PasswordStepFailure): Notice {
  switch (failure.reason) {
    case "invalid_input":
      return { tone: "warning", title: "Điền đủ ba ô mật khẩu." };
    case "mismatch":
      return {
        tone: "warning",
        title: "Hai ô mật khẩu mới chưa khớp nhau.",
        body: "Gõ lại mật khẩu mới ở ô thứ ba cho giống hệt ô thứ hai.",
      };
    case "weak_password":
      return {
        tone: "warning",
        title: "Mật khẩu mới chưa đủ an toàn.",
        body: failure.issues.map((issue) => PASSWORD_RULE_LABEL[issue]).join(". ") + ".",
      };
    case "same_as_current":
      return { tone: "warning", title: "Mật khẩu mới phải khác mật khẩu tạm." };
    case "wrong_current_password":
      return {
        tone: "danger",
        title: "Mật khẩu tạm không đúng.",
        body:
          failure.failuresLeft <= 2
            ? `Còn ${String(failure.failuresLeft)} lần thử, sai tiếp sẽ bị tạm khóa 15 phút.`
            : "Đây là mật khẩu Giáo vụ đưa cho bạn, cũng là mật khẩu vừa dùng để đăng nhập.",
      };
    case "locked_out":
      return {
        tone: "danger",
        title: "Tài khoản tạm khóa do nhập sai nhiều lần.",
        body: `Thử lại sau ${minutes(failure.retryAfterSeconds)} phút, hoặc liên hệ Giáo vụ.`,
      };
    case "too_many_attempts":
      return {
        tone: "danger",
        title: "Có quá nhiều lần nhập sai từ mạng này.",
        body: `Thử lại sau ${minutes(failure.retryAfterSeconds)} phút.`,
      };
    case "unavailable":
      return { tone: "warning", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/**
 * [VI] Lỗi bước điều khoản → lời nhắn. / [EN] Terms step failure → notice.
 * @req 3A
 */
export function noticeForTermsFailure(failure: TermsStepFailure): Notice {
  switch (failure.reason) {
    case "not_checked":
    case "invalid_input":
      return { tone: "warning", title: "Đánh dấu ô “Tôi đã đọc và đồng ý” để tiếp tục." };
    case "outdated_version":
      return {
        tone: "warning",
        title: "Điều khoản vừa được cập nhật.",
        body: "Trang đã tải bản mới nhất. Đọc lại rồi đồng ý.",
      };
    case "change_password_first":
      return { tone: "warning", title: "Đặt mật khẩu mới trước, rồi mới đồng ý điều khoản." };
    case "unavailable":
      return { tone: "warning", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/** [VI] Lỗi khi bật 2FA hoặc nhập mã 2FA. / [EN] Failure while setting up or entering 2FA. */
export type TwoFactorFailure =
  | { reason: "invalid_input" | "not_started" | "unavailable" }
  | { reason: "wrong_code"; failuresLeft: number }
  | { reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number };

/**
 * [VI] Lỗi 2FA → lời nhắn. `recovery` khi người dùng đang nhập mã dự phòng.
 * [EN] 2FA failure → notice. `recovery` when the user is typing a recovery code.
 * @req 3A
 */
export function noticeForTwoFactorFailure(failure: TwoFactorFailure, recovery = false): Notice {
  switch (failure.reason) {
    case "invalid_input":
      return recovery
        ? { tone: "warning", title: "Mã dự phòng có dạng xxxx-xxxx-xxxx." }
        : { tone: "warning", title: "Nhập đủ 6 chữ số trong ứng dụng xác thực." };
    case "wrong_code":
      return {
        tone: "danger",
        title: recovery ? "Mã dự phòng không đúng hoặc đã dùng rồi." : "Mã không đúng.",
        body:
          failure.failuresLeft <= 2
            ? `Còn ${String(failure.failuresLeft)} lần thử, sai tiếp sẽ bị tạm khóa 15 phút.`
            : recovery
              ? "Mỗi mã dự phòng chỉ dùng được một lần."
              : "Dùng mã đang hiện trong ứng dụng; mã đổi sau mỗi 30 giây. Kiểm tra giờ trên điện thoại có đúng không.",
      };
    case "not_started":
      return {
        tone: "warning",
        title: "Phiên bật xác thực đã hết.",
        body: "Tải lại trang để lấy mã QR mới.",
      };
    case "locked_out":
      return {
        tone: "danger",
        title: "Tạm khóa do nhập sai mã nhiều lần.",
        body: `Thử lại sau ${minutes(failure.retryAfterSeconds)} phút.`,
      };
    case "too_many_attempts":
      return {
        tone: "danger",
        title: "Có quá nhiều lần nhập sai từ mạng này.",
        body: `Thử lại sau ${minutes(failure.retryAfterSeconds)} phút.`,
      };
    case "unavailable":
      return { tone: "warning", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/**
 * [VI] Chia khóa bí mật thành nhóm 4 ký tự cho dễ gõ tay vào ứng dụng. / [EN] Splits the secret into groups of 4 for
 *      typing it into an app by hand.
 * @req 3A
 */
export function groupSecret(secret: string): string {
  return (secret.match(/.{1,4}/g) ?? []).join(" ");
}
