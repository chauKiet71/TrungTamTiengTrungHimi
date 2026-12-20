/**
 * [VI] Chữ của lương GV (3J, G6-02): đường dẫn bảng lương (Chủ TT) và lương của tôi (GV), tên tháng "Tháng 12/2026",
 *      thời lượng "27 giờ 30 phút", lời báo khi chốt/mở lại không được và khi xong. Thuần, có test riêng.
 * [EN] Teacher payroll copy (3J, G6-02): links to the payroll (owners) and my pay (teachers), month names
 *      "Tháng 12/2026", durations "27 giờ 30 phút", notices for failed closes/reopens and for success. Pure, tested.
 * @req 3J
 */
import type { Notice } from "./auth-messages";

/** [VI] Trang bảng lương của Chủ TT. / [EN] The owner's payroll page. */
export const PAYROLL_PAGE = "/quan-tri/luong";

/** [VI] Trang lương của GV. / [EN] The teacher's pay page. */
export const MY_PAY_PAGE = "/tai-khoan/luong";

/**
 * [VI] Đường dẫn trang lương một tháng (`base` là trang Chủ TT hoặc GV), kèm GV đang mở chi tiết nếu có.
 * [EN] Link to one month's pay page (`base` is the owner or teacher page), optionally with an expanded teacher.
 * @req 3J
 */
export function payrollHref(base: string, monthKey: string, teacherId?: string): string {
  const query = new URLSearchParams({ thang: monthKey });
  if (teacherId) query.set("gv", teacherId);
  return `${base}?${query.toString()}`;
}

/**
 * [VI] "Tháng 12/2026" từ ngày đầu tháng. / [EN] "Tháng 12/2026" from the month's first day.
 * @req 3J
 */
export function monthLabel(month: Date): string {
  return `Tháng ${String(month.getUTCMonth() + 1)}/${String(month.getUTCFullYear())}`;
}

/**
 * [VI] "27 giờ 30 phút", "45 phút", "3 giờ". / [EN] Durations in Vietnamese.
 * @req 3J
 */
export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${String(rest)} phút`;
  return rest === 0 ? `${String(hours)} giờ` : `${String(hours)} giờ ${String(rest)} phút`;
}

/** [VI] Lý do thao tác lương không được (phía giao diện). / [EN] Payroll failure reasons (UI side). */
export type PayrollFailureReason =
  "forbidden" | "not_over" | "already_closed" | "not_closed" | "unavailable";

/**
 * [VI] Lời báo khi chốt hoặc mở lại không được. / [EN] Notice when closing or reopening fails.
 * @req 3J
 */
export function noticeForPayrollFailure(reason: PayrollFailureReason): Notice {
  switch (reason) {
    case "forbidden":
      return { tone: "warning", title: "Chỉ Chủ trung tâm chốt được lương." };
    case "not_over":
      return {
        tone: "info",
        title: "Tháng này chưa kết thúc.",
        body: "Chốt lương sau ngày cuối tháng để không sót buổi dạy.",
      };
    case "already_closed":
      return {
        tone: "info",
        title: "Tháng này đã được chốt.",
        body: "Tải lại trang để xem bản đã chốt.",
      };
    case "not_closed":
      return { tone: "info", title: "Tháng này chưa chốt nên không cần mở lại." };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa thực hiện được.",
        body: "Hệ thống đang bận, thử lại sau ít phút.",
      };
  }
}

/** [VI] Lời báo sau khi xong (tham số `xong`). / [EN] Success notices (the `xong` parameter). */
export const PAYROLL_DONE: Readonly<Record<string, string>> = {
  chot: "Đã chốt lương. Số liệu tháng này được giữ nguyên dù buổi dạy thay đổi sau đó.",
  "mo-lai": "Đã mở lại. Lương tháng này được tính lại từ các buổi đã xác nhận.",
};
