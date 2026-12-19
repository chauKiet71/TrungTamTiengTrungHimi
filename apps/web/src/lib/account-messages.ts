/**
 * [VI] Chữ tiếng Việt cho màn hình quản lý tài khoản (3A, G1-11): nhãn vai trò, trạng thái, các thao tác (khóa, mở,
 *      reset mật khẩu, mở khóa sớm, đặt lại 2FA) kèm câu hỏi xác nhận, và lời nhắn cho từng lỗi. Hàm thuần, chạy được ở
 *      máy chủ và trình duyệt, để form và test dùng chung một nguồn chữ.
 * [EN] Vietnamese copy for the account administration screens (3A, G1-11): role and status labels, the actions (lock,
 *      unlock, password reset, early unlock, 2FA reset) with their confirmation text, and a notice per failure. Pure
 *      functions for server and browser, so forms and tests share one source of text.
 * @req 3A, 10
 */
import type { Notice } from "./auth-messages";

/** [VI] Vai trò. / [EN] Roles. */
export type RoleKey = "OWNER" | "STAFF" | "TEACHER" | "STUDENT";

/** [VI] Trạng thái tài khoản. / [EN] Account statuses. */
export type StatusKey = "ACTIVE" | "PENDING_CONSENT" | "LOCKED" | "DEACTIVATED";

/** [VI] Mô tả ngắn mỗi vai trò trên thẻ chọn vai trò. / [EN] One-line description per role on the role picker. */
export const ROLE_HINT: Record<RoleKey, string> = {
  OWNER: "Toàn quyền, xem tài chính, duyệt mọi việc.",
  STAFF: "Xếp lớp, thu học phí, quản lý HV và GV.",
  TEACHER: "Điểm danh, nhập điểm, nhắn tin với lớp.",
  STUDENT: "Xem lịch, điểm, học phí. Cần ngày sinh.",
};

/** [VI] Nhãn trạng thái và màu. / [EN] Status label and tone. */
export const STATUS_BADGE: Record<
  StatusKey,
  { label: string; tone: "success" | "warning" | "danger" | "muted" }
> = {
  ACTIVE: { label: "Hoạt động", tone: "success" },
  PENDING_CONSENT: { label: "Chờ đồng ý", tone: "warning" },
  LOCKED: { label: "Đang khóa", tone: "danger" },
  DEACTIVATED: { label: "Ngừng hoạt động", tone: "muted" },
};

/** [VI] Các thao tác trên một tài khoản. / [EN] Actions on one account. */
export type AccountOp = "lock" | "unlock" | "reset-password" | "clear-sign-in-lock" | "reset-2fa";

/** [VI] Mọi thao tác hợp lệ (form gửi lên chuỗi tùy ý). / [EN] Every valid action (forms send arbitrary strings). */
export const ACCOUNT_OPS: readonly AccountOp[] = [
  "lock",
  "unlock",
  "reset-password",
  "clear-sign-in-lock",
  "reset-2fa",
];

/** [VI] Chữ cho một thao tác: tên nút, câu hỏi xác nhận, nút xác nhận. / [EN] Copy for one action. */
export interface OpCopy {
  label: string;
  confirmTitle: (name: string) => string;
  confirmBody: string;
  confirmLabel: string;
  danger: boolean;
}

/**
 * [VI] Chữ cho từng thao tác. Câu xác nhận nói rõ hệ quả (đăng xuất ngay, mật khẩu cũ hết dùng).
 * [EN] Copy per action. Confirmations state the consequence (signed out at once, old password stops working).
 * @req 3A, 10
 */
export const OP_COPY: Record<AccountOp, OpCopy> = {
  lock: {
    label: "Khóa tài khoản",
    confirmTitle: (name) => `Khóa tài khoản của ${name}?`,
    confirmBody:
      "Người này bị đăng xuất khỏi mọi thiết bị ngay và không đăng nhập được cho tới khi mở khóa. Dữ liệu vẫn giữ nguyên.",
    confirmLabel: "Khóa",
    danger: true,
  },
  unlock: {
    label: "Mở khóa",
    confirmTitle: (name) => `Mở khóa tài khoản của ${name}?`,
    confirmBody:
      "Tài khoản về lại trạng thái trước khi khóa. HV dưới 18 tuổi chưa có đồng ý của phụ huynh vẫn chưa đăng nhập được.",
    confirmLabel: "Mở khóa",
    danger: false,
  },
  "reset-password": {
    label: "Đặt lại mật khẩu",
    confirmTitle: (name) => `Đặt lại mật khẩu cho ${name}?`,
    confirmBody:
      "Hệ thống tạo một mật khẩu tạm, chỉ hiện cho bạn một lần. Mật khẩu cũ hết dùng, người này bị đăng xuất khỏi mọi thiết bị và phải đặt mật khẩu mới khi đăng nhập.",
    confirmLabel: "Tạo mật khẩu tạm",
    danger: true,
  },
  "clear-sign-in-lock": {
    label: "Mở khóa sai mật khẩu",
    confirmTitle: (name) => `Cho ${name} đăng nhập lại ngay?`,
    confirmBody:
      "Tài khoản đang tạm khóa 15 phút vì nhập sai mật khẩu 5 lần. Chỉ mở sớm khi bạn đã xác minh đúng là người này gọi tới.",
    confirmLabel: "Mở khóa ngay",
    danger: false,
  },
  "reset-2fa": {
    label: "Đặt lại xác thực hai lớp",
    confirmTitle: (name) => `Đặt lại xác thực hai lớp cho ${name}?`,
    confirmBody:
      "Chỉ dùng khi người này mất cả điện thoại lẫn mã dự phòng, và bạn đã gặp hoặc gọi video để xác minh. Ứng dụng xác thực và mã dự phòng cũ hết dùng, người này bị đăng xuất và phải bật lại 2FA ở lần đăng nhập tới.",
    confirmLabel: "Đặt lại 2FA",
    danger: true,
  },
};

/** [VI] Lỗi khi thao tác trên một tài khoản. / [EN] Failure of an action on one account. */
export interface AccountOpFailure {
  reason:
    | "forbidden"
    | "not_found"
    | "self"
    | "already_locked"
    | "deactivated"
    | "last_owner"
    | "invalid_reason"
    | "not_locked"
    | "not_enabled"
    | "invalid_op"
    | "unavailable";
}

/**
 * [VI] Lỗi thao tác → lời nhắn. "not_locked" khác nghĩa theo thao tác: mở khóa tài khoản hay mở khóa sai mật khẩu.
 * [EN] Action failure → notice. "not_locked" depends on the action: account unlock or early sign-in unlock.
 * @req 3A
 */
export function noticeForOpFailure(op: AccountOp, failure: AccountOpFailure): Notice {
  switch (failure.reason) {
    case "forbidden":
      return {
        tone: "danger",
        title: "Bạn không có quyền làm việc này.",
        body: "Giáo vụ quản lý tài khoản GV và HV. Tài khoản Chủ TT, Giáo vụ và việc đặt lại 2FA do Chủ TT làm.",
      };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy tài khoản.",
        body: "Tải lại trang để xem danh sách mới.",
      };
    case "self":
      return {
        tone: "warning",
        title: "Không tự thao tác trên tài khoản của mình.",
        body: "Nhờ một Chủ TT khác làm giúp.",
      };
    case "already_locked":
      return { tone: "info", title: "Tài khoản này đã bị khóa rồi." };
    case "deactivated":
      return { tone: "warning", title: "Tài khoản đã ngừng hoạt động, không thao tác được nữa." };
    case "last_owner":
      return {
        tone: "danger",
        title: "Không khóa được Chủ TT cuối cùng.",
        body: "Trung tâm cần ít nhất một Chủ TT còn đăng nhập được.",
      };
    case "invalid_reason":
      return { tone: "warning", title: "Lý do khóa dài quá 200 ký tự." };
    case "not_locked":
      return op === "clear-sign-in-lock"
        ? {
            tone: "info",
            title: "Tài khoản không còn bị tạm khóa.",
            body: "Người này đăng nhập được rồi.",
          }
        : { tone: "info", title: "Tài khoản này không bị khóa." };
    case "not_enabled":
      return {
        tone: "info",
        title: "Người này chưa bật xác thực hai lớp.",
        body: "Lần đăng nhập tới họ sẽ được hướng dẫn bật.",
      };
    case "invalid_op":
      return {
        tone: "warning",
        title: "Thao tác không hợp lệ.",
        body: "Tải lại trang rồi thử lại.",
      };
    case "unavailable":
      return { tone: "warning", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/** [VI] Kết quả thành công của một thao tác. / [EN] Successful outcome of an action. */
export interface AccountOpDone {
  op: AccountOp;
  sessionsEnded?: number;
  temporaryPassword?: string;
  restoredStatus?: "ACTIVE" | "PENDING_CONSENT";
}

/**
 * [VI] Thành công → lời báo (mật khẩu tạm hiện riêng, không nằm trong câu chữ).
 * [EN] Success → notice (the temporary password shows separately, never inside the text).
 * @req 3A
 */
export function noticeForOpDone(done: AccountOpDone, name: string): Notice {
  const signedOut =
    done.sessionsEnded && done.sessionsEnded > 0
      ? `Đã đăng xuất ${String(done.sessionsEnded)} phiên đang mở.`
      : undefined;
  switch (done.op) {
    case "lock":
      return { tone: "info", title: `Đã khóa tài khoản của ${name}.`, body: signedOut };
    case "unlock":
      return {
        tone: "info",
        title: `Đã mở khóa tài khoản của ${name}.`,
        body:
          done.restoredStatus === "PENDING_CONSENT"
            ? "HV vẫn chờ phụ huynh đồng ý nên chưa đăng nhập được."
            : "Người này đăng nhập được ngay.",
      };
    case "reset-password":
      return {
        tone: "info",
        title: `Mật khẩu tạm của ${name}`,
        body: [
          "Đưa trực tiếp cho người này, không nhắn vào nhóm chung. Họ phải đổi khi đăng nhập.",
          signedOut,
        ]
          .filter(Boolean)
          .join(" "),
      };
    case "clear-sign-in-lock":
      return { tone: "info", title: `${name} đăng nhập lại được ngay.` };
    case "reset-2fa":
      return {
        tone: "info",
        title: `Đã đặt lại xác thực hai lớp của ${name}.`,
        body: ["Lần đăng nhập tới họ sẽ bật lại với điện thoại mới.", signedOut]
          .filter(Boolean)
          .join(" "),
      };
  }
}

/** [VI] Lỗi khi tạo tài khoản. / [EN] Account creation failure. */
export type CreateAccountFailure =
  | {
      reason:
        | "forbidden"
        | "invalid_role"
        | "invalid_name"
        | "invalid_username"
        | "invalid_branch"
        | "invalid_birth_date"
        | "guardian_required"
        | "invalid_guardian"
        | "invalid_guardian_phone"
        | "student_needs_profile"
        | "teacher_needs_profile"
        | "unavailable";
    }
  | { reason: "username_taken"; suggestion: string };

/** [VI] Ô nhập gắn với lỗi, để tô đỏ và đưa con trỏ tới. / [EN] Field a failure belongs to, for highlight and focus. */
export type CreateField =
  "role" | "displayName" | "username" | "branchId" | "dateOfBirth" | "guardian" | "guardianPhone";

/**
 * [VI] Lỗi tạo tài khoản → ô nhập bị lỗi. / [EN] Creation failure → the field at fault.
 * @req 3A
 */
export function fieldForCreateFailure(failure: CreateAccountFailure): CreateField | undefined {
  switch (failure.reason) {
    case "invalid_role":
    case "student_needs_profile":
    case "teacher_needs_profile":
      return "role";
    case "invalid_name":
      return "displayName";
    case "invalid_username":
    case "username_taken":
      return "username";
    case "invalid_branch":
      return "branchId";
    case "invalid_birth_date":
      return "dateOfBirth";
    case "guardian_required":
    case "invalid_guardian":
      return "guardian";
    case "invalid_guardian_phone":
      return "guardianPhone";
    default:
      return undefined;
  }
}

/**
 * [VI] Lỗi tạo tài khoản → lời nhắn. / [EN] Creation failure → notice.
 * @req 3A
 */
export function noticeForCreateFailure(failure: CreateAccountFailure): Notice {
  switch (failure.reason) {
    case "forbidden":
      return {
        tone: "danger",
        title: "Bạn không tạo được tài khoản vai trò này.",
        body: "Giáo vụ tạo tài khoản GV và HV. Tài khoản Chủ TT và Giáo vụ do Chủ TT tạo.",
      };
    case "invalid_role":
    case "student_needs_profile":
    case "teacher_needs_profile":
      return { tone: "warning", title: "Chọn vai trò cho tài khoản." };
    case "invalid_name":
      return { tone: "warning", title: "Nhập họ tên từ 2 đến 80 ký tự." };
    case "invalid_username":
      return {
        tone: "warning",
        title: "Tên đăng nhập chưa hợp lệ.",
        body: "Từ 3 đến 32 ký tự: chữ thường không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang. Bắt đầu và kết thúc bằng chữ hoặc số.",
      };
    case "username_taken":
      return {
        tone: "warning",
        title: "Tên đăng nhập này đã có người dùng.",
        body: `Thử “${failure.suggestion}”.`,
      };
    case "invalid_branch":
      return { tone: "warning", title: "Chọn cơ sở cho tài khoản." };
    case "invalid_birth_date":
      return {
        tone: "warning",
        title: "Ngày sinh không hợp lệ.",
        body: "HV phải từ 3 đến 99 tuổi. Kiểm tra lại năm sinh.",
      };
    case "guardian_required":
      return {
        tone: "warning",
        title: "HV dưới 18 tuổi cần thông tin phụ huynh.",
        body: "Nhập họ tên, quan hệ và số điện thoại để còn xin phụ huynh đồng ý.",
      };
    case "invalid_guardian":
      return {
        tone: "warning",
        title: "Nhập đủ họ tên (2 đến 80 ký tự) và quan hệ của phụ huynh.",
      };
    case "invalid_guardian_phone":
      return {
        tone: "warning",
        title: "Số điện thoại phụ huynh chưa đúng.",
        body: "Nhập số di động Việt Nam 10 số, ví dụ 0912 345 678.",
      };
    case "unavailable":
      return { tone: "warning", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/** [VI] Lỗi khi tạo lại mã dự phòng. / [EN] Recovery code regeneration failure. */
export type RegenerateFailure =
  | { reason: "no_session" | "not_enabled" | "invalid_code" | "unavailable" }
  | { reason: "wrong_code"; failuresLeft: number }
  | { reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number };

/**
 * [VI] Lỗi tạo lại mã dự phòng → lời nhắn. / [EN] Regeneration failure → notice.
 * @req 3A
 */
export function noticeForRegenerateFailure(failure: RegenerateFailure): Notice {
  switch (failure.reason) {
    case "no_session":
      return {
        tone: "warning",
        title: "Phiên đăng nhập đã hết.",
        body: "Đăng nhập lại rồi thử lại.",
      };
    case "not_enabled":
      return { tone: "info", title: "Bạn chưa bật xác thực hai lớp." };
    case "invalid_code":
      return { tone: "warning", title: "Nhập đủ 6 chữ số trong ứng dụng xác thực." };
    case "wrong_code":
      return {
        tone: "danger",
        title: "Mã không đúng hoặc đã dùng rồi.",
        body:
          failure.failuresLeft <= 2
            ? `Còn ${String(failure.failuresLeft)} lần thử, sai tiếp sẽ bị tạm khóa 15 phút.`
            : "Chờ mã mới hiện trong ứng dụng rồi nhập lại.",
      };
    case "locked_out":
    case "too_many_attempts":
      return {
        tone: "danger",
        title: "Nhập sai mã nhiều lần.",
        body: `Thử lại sau ${minutesLeft(failure.retryAfterSeconds)}.`,
      };
    case "unavailable":
      return { tone: "warning", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/**
 * [VI] Thời gian còn lại dạng "12 phút", làm tròn lên, ít nhất 1. / [EN] Time left as "12 phút", rounded up, at least 1.
 * @req 10
 */
export function minutesLeft(seconds: number): string {
  return `${String(Math.max(1, Math.ceil(seconds / 60)))} phút`;
}
