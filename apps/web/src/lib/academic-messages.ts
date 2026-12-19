/**
 * [VI] Chữ và hàm thuần cho phần học vụ (mục R, G2-21): đường dẫn bàn học vụ, trang chuyển lớp/bảo lưu/nghỉ học, trang
 *      quay lại sau bảo lưu, phiếu hoàn; lời báo sau thao tác; lời báo khi không được; tên bút toán số dư; mô tả số ngày
 *      còn lại và báo giá chuyển lớp.
 * [EN] Copy and pure helpers for academic moves (section R, G2-21): links to the academic desk, the transfer/reserve/
 *      withdraw page, the resume page and refund slips; success notices; failure notices; balance entry names; days-left
 *      and transfer-quote text.
 * @req R, 10
 */
import type { BalanceEntryKindId } from "@ttt/domain/tuition/client";
import type { Notice } from "./auth-messages";
import { formatVnd } from "./tuition-messages";

/** [VI] Bàn học vụ. / [EN] The academic desk. */
export const ACADEMIC_DESK_PAGE = "/quan-tri/hoc-vu";

/**
 * [VI] Trang chuyển lớp/bảo lưu/nghỉ của một lượt học. / [EN] The move page of one enrollment.
 * @req R
 */
export function moveHref(enrollmentId: string): string {
  return `${ACADEMIC_DESK_PAGE}/ghi-danh/${enrollmentId}`;
}

/**
 * [VI] Trang cho HV quay lại sau bảo lưu. / [EN] The resume page of a reservation.
 * @req R
 */
export function resumeHref(reservationId: string): string {
  return `${ACADEMIC_DESK_PAGE}/bao-luu/${reservationId}`;
}

/**
 * [VI] Phiếu hoàn để in. / [EN] A printable refund slip.
 * @req R
 */
export function refundSlipHref(refundId: string): string {
  return `/hoc-phi/phieu-hoan/${refundId}`;
}

/** [VI] Lời báo sau thao tác (`?xong=`). / [EN] Notices after an action (`?xong=`). */
export const DESK_DONE: Record<string, string> = {
  "chuyen-lop":
    "Đã chuyển lớp. Học viên đã nhận thông báo; khoản đóng thêm (nếu có) đã tạo trong Học phí.",
  "bao-luu": "Đã bảo lưu. Tiền chưa học được giữ trong số dư của học viên.",
  "quay-lai": "Học viên đã quay lại học. Số dư đã trừ vào khoản thu lớp mới.",
  "nghi-hoc": "Đã cho học viên nghỉ học và gửi đề xuất hoàn phí cho Chủ trung tâm duyệt.",
  "nghi-hoc-giu": "Đã cho học viên nghỉ học. Tiền chưa học (nếu có) giữ trong số dư.",
  "duyet-hoan": "Đã duyệt hoàn phí. Giáo vụ chi tiền rồi bấm “Đã chi”.",
  "tu-choi-hoan": "Đã từ chối. Tiền vẫn nằm trong số dư của học viên.",
  "da-chi": "Đã ghi nhận chi tiền hoàn. Có thể in phiếu hoàn.",
};

/**
 * [VI] Đường dẫn bàn học vụ, kèm lời báo nếu có. / [EN] The desk link with an optional notice.
 * @req R
 */
export function deskHref(done?: string): string {
  return done ? `${ACADEMIC_DESK_PAGE}?xong=${encodeURIComponent(done)}` : ACADEMIC_DESK_PAGE;
}

/** [VI] Lý do thao tác học vụ không được. / [EN] Why an academic move failed. */
export type MoveFailureKey =
  | "forbidden"
  | "not_found"
  | "not_active"
  | "class_closed"
  | "class_full"
  | "already_enrolled"
  | "same_class"
  | "has_reservation"
  | "no_account"
  | "amount_invalid"
  | "too_much"
  | "conflict"
  | "months_invalid"
  | "too_long"
  | "unavailable";

const RELOAD = "Tải lại trang rồi thử lại.";

/**
 * [VI] Lời báo khi chuyển lớp/bảo lưu/quay lại/nghỉ học không được. / [EN] Notice when a move fails.
 * @req R
 */
export function noticeForMoveFailure(reason: MoveFailureKey): Notice {
  switch (reason) {
    case "class_full":
      return { tone: "warning", title: "Lớp này vừa hết chỗ.", body: "Chọn lớp khác." };
    case "class_closed":
      return {
        tone: "warning",
        title: "Lớp không còn nhận học viên.",
        body: "Chỉ chuyển vào hoặc rời lớp đang tuyển hay đang học.",
      };
    case "already_enrolled":
      return { tone: "info", title: "Học viên đang học lớp này rồi." };
    case "same_class":
      return { tone: "warning", title: "Hãy chọn một lớp khác lớp hiện tại." };
    case "not_active":
      return { tone: "info", title: "Học viên đã rời lớp này.", body: RELOAD };
    case "has_reservation":
      return {
        tone: "warning",
        title: "Học viên đang có một lần bảo lưu chưa kết thúc.",
        body: "Cho học viên quay lại học trước khi bảo lưu lần mới.",
      };
    case "no_account":
      return { tone: "warning", title: "Học viên chưa có tài khoản đăng nhập." };
    case "months_invalid":
      return { tone: "warning", title: "Số tháng bảo lưu phải là số nguyên từ 1." };
    case "too_long":
      return {
        tone: "warning",
        title: "Vượt số tháng bảo lưu tối đa.",
        body: "Chủ trung tâm đổi mức này trong Quy định học vụ.",
      };
    case "amount_invalid":
      return { tone: "warning", title: "Số tiền hoàn chưa đúng.", body: "Ví dụ: 360.000" };
    case "too_much":
      return {
        tone: "warning",
        title: "Số hoàn lớn hơn tiền chưa học.",
        body: "Nhập số nhỏ hơn hoặc bỏ trống để dùng số gợi ý.",
      };
    case "conflict":
      return { tone: "info", title: "Dữ liệu vừa thay đổi.", body: RELOAD };
    case "not_found":
      return { tone: "warning", title: "Không tìm thấy học viên hoặc lớp.", body: RELOAD };
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm và Giáo vụ làm được việc này." };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút.",
      };
  }
}

/** [VI] Lý do thao tác hoàn phí không được. / [EN] Why a refund action failed. */
export type RefundFailureKey =
  "forbidden" | "not_found" | "conflict" | "balance_short" | "unavailable";

/**
 * [VI] Lời báo khi duyệt/chi hoàn không được. / [EN] Notice when approving/paying a refund fails.
 * @req R
 */
export function noticeForRefundFailure(reason: RefundFailureKey): Notice {
  switch (reason) {
    case "balance_short":
      return {
        tone: "warning",
        title: "Số dư của học viên không đủ để hoàn.",
        body: "Số dư đã được dùng vào lớp khác. Xem lại với Chủ trung tâm.",
      };
    case "conflict":
      return { tone: "info", title: "Khoản hoàn này đã được xử lý.", body: RELOAD };
    case "not_found":
      return { tone: "warning", title: "Không tìm thấy khoản hoàn.", body: RELOAD };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền làm việc này." };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút.",
      };
  }
}

/** [VI] Tên bút toán số dư. / [EN] Balance entry names. */
export const LEDGER_KIND: Readonly<Record<BalanceEntryKindId, string>> = {
  TRANSFER_CREDIT: "Tiền chưa học khi chuyển lớp",
  TRANSFER_USE: "Trừ vào học phí lớp mới",
  RESERVATION_HOLD: "Giữ lại khi bảo lưu",
  RESUME_USE: "Trừ vào học phí khi quay lại",
  WITHDRAWAL_CREDIT: "Tiền chưa học khi nghỉ",
  REFUND_PAID: "Đã hoàn cho học viên",
  CANCELLATION_FEE: "Phí hủy",
  EXPIRY_KEEP: "Hết hạn bảo lưu: giữ số dư",
  EXPIRY_CANCEL: "Hết hạn bảo lưu: hủy số dư",
};

/** [VI] Nguồn khoản hoàn. / [EN] Refund sources. */
export const REFUND_SOURCE: Readonly<Record<"WITHDRAWAL" | "RESERVATION_EXPIRY", string>> = {
  WITHDRAWAL: "Nghỉ học",
  RESERVATION_EXPIRY: "Hết hạn bảo lưu",
};

/** [VI] Trạng thái khoản hoàn. / [EN] Refund states. */
export const REFUND_STATUS: Readonly<
  Record<
    "PROPOSED" | "APPROVED" | "REJECTED" | "PAID",
    { label: string; tone: "warning" | "info" | "neutral" | "success" }
  >
> = {
  PROPOSED: { label: "Chờ Chủ TT duyệt", tone: "warning" },
  APPROVED: { label: "Đã duyệt, chờ chi", tone: "info" },
  REJECTED: { label: "Không duyệt", tone: "neutral" },
  PAID: { label: "Đã hoàn", tone: "success" },
};

/**
 * [VI] "Còn 12 ngày", "Hết hạn hôm nay", "Quá hạn 2 ngày". / [EN] Days-left text.
 * @req R
 */
export function daysLeftLabel(days: number): string {
  if (days > 0) return `Còn ${String(days)} ngày`;
  if (days === 0) return "Hết hạn hôm nay";
  return `Quá hạn ${String(-days)} ngày`;
}

/**
 * [VI] Số có dấu: "+400.000 đ" hoặc "−270.000 đ". / [EN] Signed amount text.
 * @req R
 */
export function signedVnd(amountVnd: number): string {
  if (amountVnd === 0) return formatVnd(0);
  return `${amountVnd > 0 ? "+" : "−"}${formatVnd(Math.abs(amountVnd))}`;
}

/** [VI] Báo giá chuyển lớp cần để mô tả. / [EN] The quote fields needed for text. */
export interface QuoteLike {
  newCostVnd: number;
  useVnd: number;
  topUpVnd: number;
  toBalanceVnd: number;
}

/**
 * [VI] Một câu tóm tắt tiền khi chuyển: "Đóng thêm 200.000 đ", "Dư 350.000 đ vào số dư", "Vừa đủ". / [EN] One-line
 *      money summary of a quote.
 * @req R
 */
export function quoteSummary(quote: QuoteLike): string {
  if (quote.topUpVnd > 0) return `Đóng thêm ${formatVnd(quote.topUpVnd)}`;
  if (quote.toBalanceVnd > 0) return `Dư ${formatVnd(quote.toBalanceVnd)} vào số dư`;
  return "Vừa đủ, không phải đóng thêm";
}
