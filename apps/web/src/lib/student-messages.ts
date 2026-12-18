/**
 * [VI] Chữ tiếng Việt cho màn hình hồ sơ HV (3B, G2-01): nhãn trạng thái và trình độ, lời báo lỗi từng ô của form hồ sơ,
 *      lời báo khi lưu hoặc đổi trạng thái không được. Hàm thuần, chạy được ở máy chủ và trình duyệt, để form và test
 *      dùng chung một nguồn chữ.
 * [EN] Vietnamese copy for the student profile screens (3B, G2-01): status and level labels, per-field form errors, and
 *      notices when saving or changing status fails. Pure functions for server and browser, so forms and tests share
 *      one source of text.
 * @req 3B, 10
 */
import type { Notice } from "./auth-messages";

/** [VI] Trang danh sách HV. / [EN] The student list page. */
export const STUDENTS_PAGE = "/quan-tri/hoc-vien";

/** [VI] Trạng thái HV. / [EN] Student statuses. */
export type StudentStatusKey = "STUDYING" | "RESERVED" | "DROPPED" | "COMPLETED";
/** [VI] Trình độ. / [EN] Levels. */
export type LevelKey = "HSK1" | "HSK2" | "HSK3" | "HSK4" | "HSK5" | "HSK6" | "CONVERSATION";

/** [VI] Nhãn và màu trạng thái HV (luôn có chữ, không chỉ dựa vào màu). / [EN] Status label and tone (always text). */
export const STUDENT_STATUS: Record<
  StudentStatusKey,
  { label: string; tone: "success" | "warning" | "neutral" | "info"; hint: string }
> = {
  STUDYING: {
    label: "Đang học",
    tone: "success",
    hint: "Đang theo học, nhận lịch và nhắc học phí.",
  },
  RESERVED: {
    label: "Bảo lưu",
    tone: "warning",
    hint: "Tạm dừng, giữ chỗ và số dư. Không nhắc học phí.",
  },
  DROPPED: {
    label: "Đã nghỉ",
    tone: "neutral",
    hint: "Thôi học. Tài khoản bị vô hiệu, HV bị đăng xuất ngay.",
  },
  COMPLETED: {
    label: "Hoàn thành",
    tone: "info",
    hint: "Học xong. Tài khoản bị vô hiệu, HV bị đăng xuất ngay.",
  },
};

/** [VI] Thứ tự hiện trạng thái. / [EN] Display order of statuses. */
export const STUDENT_STATUS_KEYS = Object.keys(STUDENT_STATUS) as StudentStatusKey[];

/** [VI] Tham số URL không dấu cho trạng thái. / [EN] Accent-free URL parameter per status. */
export const STUDENT_STATUS_PARAM: Record<StudentStatusKey, string> = {
  STUDYING: "dang-hoc",
  RESERVED: "bao-luu",
  DROPPED: "da-nghi",
  COMPLETED: "hoan-thanh",
};

/** [VI] Nhãn trình độ. / [EN] Level labels. */
export const LEVEL_LABEL: Record<LevelKey, string> = {
  HSK1: "HSK 1",
  HSK2: "HSK 2",
  HSK3: "HSK 3",
  HSK4: "HSK 4",
  HSK5: "HSK 5",
  HSK6: "HSK 6",
  CONVERSATION: "Giao tiếp",
};

/** [VI] Thứ tự trình độ. / [EN] Level display order. */
export const LEVEL_KEYS = Object.keys(LEVEL_LABEL) as LevelKey[];

/** [VI] Tên ô hiện trong lời báo lỗi. / [EN] Field names used in error text. */
const FIELD_NAME: Record<string, string> = {
  fullName: "Họ tên",
  dateOfBirth: "Ngày sinh",
  phone: "Số điện thoại",
  email: "Email",
  address: "Địa chỉ",
  level: "Trình độ",
  note: "Ghi chú",
  relationship: "Quan hệ",
};

/** [VI] Câu riêng cho một số lỗi hay gặp. / [EN] Specific text for common errors. */
const SPECIFIC: Record<string, string> = {
  "fullName:too_short": "Họ tên cần ít nhất 2 ký tự.",
  "fullName:too_long": "Họ tên tối đa 80 ký tự.",
  "dateOfBirth:invalid": "Ngày sinh chưa đúng: HV từ 3 đến 99 tuổi, không ở tương lai.",
  "phone:invalid": "Số di động Việt Nam 10 số, ví dụ 0901 234 567.",
  "email:invalid": "Email chưa đúng, ví dụ ten@gmail.com.",
  "email:too_long": "Email tối đa 120 ký tự.",
  "address:too_long": "Địa chỉ tối đa 200 ký tự.",
  "note:too_long": "Ghi chú tối đa 1.000 ký tự.",
  "relationship:too_long": "Quan hệ tối đa 30 ký tự.",
  "guardians:too_long": "Mỗi HV tối đa 4 phụ huynh.",
};

/**
 * [VI] Lời báo cho một lỗi ô. `key` là tên ô từ domain, kể cả `guardians.0.phone`. / [EN] Text for one field error;
 *      `key` is the domain field name, including `guardians.0.phone`.
 * @req 3B, 10
 */
export function fieldErrorText(key: string, issue: string): string {
  const field = key.split(".").pop() ?? key;
  const specific = SPECIFIC[`${field}:${issue}`];
  if (specific) return specific;
  const name = FIELD_NAME[field] ?? "Ô này";
  if (issue === "required") return `Vui lòng nhập ${name.toLowerCase()}.`;
  if (issue === "too_short") return `${name} quá ngắn.`;
  if (issue === "too_long") return `${name} quá dài.`;
  return `${name} chưa đúng.`;
}

/** [VI] Lỗi khi lưu hồ sơ (không tính lỗi từng ô). / [EN] Save failures (besides field errors). */
export type UpdateFailure =
  | { reason: "forbidden" | "not_found" | "guardian_required" | "guardian_has_consent" }
  | { reason: "invalid"; errors: Record<string, string> }
  | { reason: "unavailable" };

/**
 * [VI] Lời báo khi lưu hồ sơ không được. / [EN] Notice when saving the profile fails.
 * @req 3B
 */
export function noticeForUpdateFailure(failure: UpdateFailure): Notice {
  switch (failure.reason) {
    case "invalid":
      return {
        tone: "warning",
        title: `Còn ${String(Object.keys(failure.errors).length)} ô cần sửa.`,
        body: "Các ô có lỗi được đánh dấu đỏ bên dưới.",
      };
    case "guardian_required":
      return {
        tone: "warning",
        title: "HV dưới 18 tuổi cần ít nhất một phụ huynh.",
        body: "Giữ lại hoặc thêm một phụ huynh trước khi lưu.",
      };
    case "guardian_has_consent":
      return {
        tone: "warning",
        title: "Không xóa được phụ huynh đã ký đồng ý.",
        body: "Bản đồng ý phải giữ người ký. Bạn vẫn sửa được số điện thoại của phụ huynh đó.",
      };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền sửa hồ sơ HV." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy HV hoặc phụ huynh.",
        body: "Có thể người khác vừa sửa. Tải lại trang rồi thử lại.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Dữ liệu bạn nhập vẫn còn, thử lại sau ít phút.",
      };
  }
}

/** [VI] Lỗi khi đổi trạng thái. / [EN] Status change failures. */
export type StatusFailure = {
  reason:
    | "forbidden"
    | "not_found"
    | "invalid_status"
    | "not_allowed"
    | "reason_required"
    | "reason_too_long"
    | "conflict"
    | "unavailable";
};

/**
 * [VI] Lời báo khi đổi trạng thái không được. / [EN] Notice when a status change fails.
 * @req 3B
 */
export function noticeForStatusFailure(failure: StatusFailure): Notice {
  switch (failure.reason) {
    case "reason_required":
      return { tone: "warning", title: "Vui lòng ghi lý do bảo lưu hoặc nghỉ học." };
    case "reason_too_long":
      return { tone: "warning", title: "Lý do tối đa 300 ký tự." };
    case "not_allowed":
    case "invalid_status":
      return {
        tone: "warning",
        title: "Không chuyển được sang trạng thái này.",
        body: "HV đã nghỉ hoặc hoàn thành chỉ quay lại được “Đang học”.",
      };
    case "conflict":
      return {
        tone: "warning",
        title: "Trạng thái vừa được người khác đổi.",
        body: "Tải lại trang để xem trạng thái mới.",
      };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền đổi trạng thái HV." };
    case "not_found":
      return { tone: "warning", title: "Không tìm thấy HV." };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa đổi được.",
        body: "Hệ thống đang bận, thử lại sau ít phút.",
      };
  }
}

/**
 * [VI] Câu xác nhận sau khi đổi trạng thái, nói rõ chuyện gì xảy ra với tài khoản.
 * [EN] Confirmation after a status change, saying what happened to the account.
 * @req 3B, 5
 */
export function statusDoneText(
  to: StudentStatusKey,
  accountChange: "deactivated" | "reactivated" | "none",
): string {
  const base = `Đã chuyển sang “${STUDENT_STATUS[to].label}”.`;
  if (accountChange === "deactivated") return `${base} Tài khoản HV đã bị vô hiệu và đăng xuất.`;
  if (accountChange === "reactivated") return `${base} Tài khoản HV đã mở lại.`;
  return base;
}
