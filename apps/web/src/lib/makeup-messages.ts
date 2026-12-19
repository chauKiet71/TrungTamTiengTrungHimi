/**
 * [VI] Chữ và hàm thuần cho trang "Học bù" và "Quy định học vụ" (mục R, G2-20): đường dẫn, lời báo sau thao tác, lời báo
 *      khi xếp/hủy bù không được, lỗi từng ô của form quy định, nhãn trạng thái vắng, mô tả số buổi bù đã dùng.
 * [EN] Copy and pure helpers for the "Make-ups" and "Academic policy" pages (section R, G2-20): paths, success notices,
 *      booking/cancel failure notices, policy field errors, absence labels, the used-allowance summary.
 * @req R, 10
 */
import type { Notice } from "./auth-messages";

/** [VI] Trang học bù. / [EN] The make-up page. */
export const MAKEUPS_PAGE = "/quan-tri/hoc-bu";

/** [VI] Trang quy định học vụ. / [EN] The academic policy page. */
export const ACADEMIC_POLICY_PAGE = "/quan-tri/quy-dinh-hoc-vu";

/** [VI] Lời báo sau thao tác (`?xong=`). / [EN] Notices after an action (`?xong=`). */
export const MAKEUPS_DONE: Record<string, string> = {
  xep: "Đã xếp học bù. Học viên đã nhận thông báo và thấy buổi này trong lịch học.",
  huy: "Đã hủy buổi học bù. Học viên được trả lại quyền học bù.",
  giu: "Đã giữ buổi học bù theo giờ mới.",
  "quy-dinh": "Đã lưu quy định học vụ. Áp dụng cho các lượt xếp bù từ bây giờ.",
};

/**
 * [VI] Đường dẫn trang học bù, kèm lời báo nếu có. / [EN] The make-up page link with an optional notice.
 * @req R
 */
export function makeupsHref(done?: string): string {
  return done ? `${MAKEUPS_PAGE}?xong=${encodeURIComponent(done)}` : MAKEUPS_PAGE;
}

/** [VI] Nhãn trạng thái vắng. / [EN] Absence labels. */
export const ABSENCE_LABEL: Record<"EXCUSED" | "ABSENT", string> = {
  EXCUSED: "Vắng có phép",
  ABSENT: "Vắng không phép",
};

/** [VI] Nhãn cách xử lý hết hạn bảo lưu. / [EN] Reservation expiry labels. */
export const EXPIRY_LABEL: Record<"KEEP_BALANCE" | "PARTIAL_REFUND" | "CANCEL", string> = {
  KEEP_BALANCE: "Giữ số dư để học sau",
  PARTIAL_REFUND: "Hoàn một phần (Chủ TT duyệt)",
  CANCEL: "Hủy số dư",
};

/**
 * [VI] "Đã bù 1/2 buổi" hoặc "Đã dùng hết 2 buổi bù". / [EN] "1 of 2 make-ups used" or "All 2 make-ups used".
 * @req R
 */
export function allowanceLabel(used: number, limit: number): string {
  if (limit === 0) return "Quy định hiện không cho học bù";
  if (used >= limit) return `Đã dùng hết ${String(limit)} buổi bù`;
  return `Đã bù ${String(used)}/${String(limit)} buổi`;
}

/**
 * [VI] "Còn 1 chỗ", "Còn 3 chỗ". / [EN] "1 seat left", "3 seats left".
 * @req R
 */
export function seatsLabel(seats: number): string {
  return `Còn ${String(seats)} chỗ`;
}

/** [VI] Lý do một thao tác học bù không được. / [EN] Why a make-up action failed. */
export type MakeupFailureKey =
  | "forbidden"
  | "not_found"
  | "not_eligible"
  | "exists"
  | "already"
  | "same_class"
  | "different_lesson"
  | "started"
  | "full"
  | "limit"
  | "unavailable";

/**
 * [VI] Lời báo khi xếp/hủy/giữ học bù không được. / [EN] Notice when booking/cancelling/keeping fails.
 * @req R
 */
export function noticeForMakeupFailure(reason: MakeupFailureKey): Notice {
  switch (reason) {
    case "limit":
      return {
        tone: "warning",
        title: "Học viên đã dùng hết số buổi học bù.",
        body: "Chủ trung tâm đổi số buổi bù tối đa trong Quy định học vụ.",
      };
    case "full":
      return {
        tone: "warning",
        title: "Buổi này vừa hết chỗ.",
        body: "Tải lại trang để chọn buổi khác.",
      };
    case "started":
      return {
        tone: "warning",
        title: "Buổi này đã bắt đầu hoặc đã báo nghỉ.",
        body: "Tải lại trang để chọn buổi khác.",
      };
    case "same_class":
      return { tone: "warning", title: "Không xếp bù vào lớp học viên đang học." };
    case "different_lesson":
      return { tone: "warning", title: "Chỉ xếp bù vào buổi cùng bài của lớp cùng khóa." };
    case "not_eligible":
      return {
        tone: "warning",
        title: "Lượt vắng này không được học bù.",
        body: "Có thể học viên đã rời lớp, điểm danh đã đổi hoặc buổi vắng đã quá 60 ngày.",
      };
    case "exists":
      return {
        tone: "info",
        title: "Buổi vắng này đã được xếp bù.",
        body: "Tải lại trang để xem.",
      };
    case "already":
      return { tone: "info", title: "Lượt bù này đã được xử lý.", body: "Tải lại trang để xem." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy buổi học.",
        body: "Tải lại trang rồi thử lại.",
      };
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm và Giáo vụ xếp học bù được." };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút.",
      };
  }
}

/**
 * [VI] Lỗi một ô của form quy định học vụ. / [EN] One field error of the policy form.
 * @req R
 */
export function policyFieldError(key: string, issue: string): string {
  const blank = issue === "required";
  switch (key) {
    case "makeupMaxPerCourse":
      return blank ? "Nhập số buổi học bù tối đa." : "Nhập số nguyên từ 0 đến 10.";
    case "reservationMaxMonths":
      return blank ? "Nhập số tháng bảo lưu tối đa." : "Nhập số nguyên từ 1 đến 24.";
    case "cancellationFeePercent":
      return blank ? "Nhập phí hủy (%)." : "Nhập số nguyên từ 0 đến 100.";
    default:
      return "Chọn một cách xử lý.";
  }
}
