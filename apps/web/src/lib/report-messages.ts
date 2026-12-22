/**
 * [VI] Chữ và đường dẫn của trang Báo cáo và Nhật ký hệ thống (3L, 3M, G6-03): đường dẫn có bộ lọc, nhãn khoảng ngày,
 *      nhóm hành động hay xem (đọc chat, xem liên lạc HV, xuất Excel...), tên tiếng Việt của các hành động quan trọng
 *      (hành động khác hiện mã gốc), định dạng %.
 * [EN] Copy and paths for the Reports and System log pages (3L, 3M, G6-03): filtered paths, day-window labels, common
 *      action groups (chat reads, student contact views, Excel exports...), Vietnamese names for key actions (others
 *      show the raw code), percent formatting.
 * @req 3L, 3M, 10
 */
import type { AuditWindow } from "@ttt/domain/reports";

export const REPORTS_PAGE = "/quan-tri/bao-cao";
export const AUDIT_PAGE = "/quan-tri/nhat-ky";

/** [VI] Nhãn khoảng ngày của nhật ký. / [EN] Log window labels. */
export const AUDIT_WINDOW_LABEL: Record<AuditWindow, string> = {
  1: "24 giờ",
  7: "7 ngày",
  30: "30 ngày",
  90: "90 ngày",
  365: "12 tháng",
};

/** [VI] Nhóm hành động lọc nhanh (tiền tố). / [EN] Quick-filter action groups (prefixes). */
export const AUDIT_GROUPS: readonly { prefix: string | null; label: string }[] = [
  { prefix: null, label: "Tất cả" },
  { prefix: "chat.", label: "Chat" },
  { prefix: "message.", label: "Tin nhắn" },
  { prefix: "student.contactViewed", label: "Xem liên lạc HV" },
  { prefix: "export.", label: "Xuất Excel" },
  { prefix: "account.", label: "Tài khoản" },
  { prefix: "tuition.", label: "Học phí" },
  { prefix: "payroll.", label: "Lương" },
];

/** [VI] Tên tiếng Việt của hành động quan trọng. / [EN] Vietnamese names of key actions. */
const ACTION_LABEL: Record<string, string> = {
  "chat.read": "Đọc chat của người khác",
  "chat.flaggedViewed": "Xem tin bị gắn cờ",
  "chat.suspended": "Tạm khóa chat",
  "chat.suspensionLifted": "Mở khóa chat",
  "message.recalled": "Thu hồi tin nhắn",
  "message.originalViewed": "Xem bản gốc tin nhắn",
  "student.contactViewed": "Xem liên lạc học viên",
  "export.excel": "Xuất Excel",
  "account.created": "Tạo tài khoản",
  "account.locked": "Khóa tài khoản",
  "account.unlocked": "Mở khóa tài khoản",
  "account.passwordReset": "Đặt lại mật khẩu",
  "account.twoFactorReset": "Đặt lại xác thực 2 bước",
  "bankAccount.updated": "Đổi tài khoản ngân hàng",
  "tuition.cashRecorded": "Ghi nhận tiền mặt",
  "tuition.discountApplied": "Giảm học phí",
  "charge.voided": "Hủy khoản thu",
  "refund.paid": "Chi hoàn phí",
  "payroll.closed": "Chốt lương",
  "payroll.reopened": "Mở lại bảng lương",
  "grade.recorded": "Nhập điểm",
  "notification.broadcast": "Gửi thông báo",
};

/**
 * [VI] Tên dễ đọc của hành động; chưa có tên thì trả mã gốc. / [EN] A readable action name; the raw code otherwise.
 * @req 3M
 */
export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

/**
 * [VI] Đường dẫn nhật ký kèm bộ lọc (bỏ giá trị mặc định cho gọn).
 * [EN] The log path with its filter (defaults left out to keep it short).
 * @req 3M
 */
export function auditHref(filter: {
  days?: AuditWindow;
  action?: string | null;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (filter.days && filter.days !== 7) params.set("ky", String(filter.days));
  if (filter.action) params.set("hanh-dong", filter.action);
  if (filter.page && filter.page > 1) params.set("trang", String(filter.page));
  const query = params.toString();
  return query ? `${AUDIT_PAGE}?${query}` : AUDIT_PAGE;
}

/**
 * [VI] % để hiển thị; chưa có số thì gạch ngang. / [EN] A percent for display; a dash when missing.
 * @req 3L
 */
export function percentOrDash(value: number | null): string {
  return value === null ? "—" : `${String(value)}%`;
}

/**
 * [VI] % thay đổi có dấu: "+12%", "−5%", null thành chuỗi rỗng. / [EN] A signed change: "+12%", "−5%", "" for null.
 * @req 3L
 */
export function changeText(value: number | null): string {
  if (value === null) return "";
  if (value > 0) return `+${String(value)}%`;
  if (value < 0) return `−${String(Math.abs(value))}%`;
  return "0%";
}
