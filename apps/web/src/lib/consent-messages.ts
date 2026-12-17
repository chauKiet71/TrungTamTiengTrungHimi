/**
 * [VI] Lời nhắn tiếng Việt cho màn hình đồng ý của phụ huynh (3A, G1-10). Hàm thuần, chạy được ở máy chủ và trình
 *      duyệt, để form và test dùng chung một nguồn chữ.
 * [EN] Vietnamese copy for the parental consent screen (3A, G1-10). Pure functions for server and browser, so forms and
 *      tests share one source of text.
 * @req 3A
 */
import type { Notice } from "./auth-messages";

/** [VI] Lỗi dùng chung. / [EN] Shared failures. */
type Common = {
  reason: "forbidden" | "not_found" | "not_minor" | "already_consented" | "unavailable";
};

/** [VI] Lỗi khi lưu phiếu giấy. / [EN] Paper form failure. */
export type PaperFailure =
  Common | { reason: "invalid_date" | "file_missing" | "file_too_large" | "file_type" };

/** [VI] Lỗi khi gửi mã. / [EN] Code send failure. */
export type SendFailure =
  | Common
  | { reason: "resend_too_soon" | "daily_limit"; retryAfterSeconds: number }
  | { reason: "sms_unavailable" };

/** [VI] Lỗi khi nhập mã. / [EN] Code entry failure. */
export type ConfirmFailure =
  | Common
  | { reason: "invalid_code" | "no_code" | "too_many_wrong" }
  | { reason: "wrong_code"; attemptsLeft: number };

const waitText = (seconds: number) =>
  seconds >= 3600
    ? `${String(Math.ceil(seconds / 3600))} giờ`
    : seconds >= 60
      ? `${String(Math.ceil(seconds / 60))} phút`
      : `${String(Math.max(1, seconds))} giây`;

/**
 * [VI] Lỗi dùng chung → lời nhắn. / [EN] Shared failure → notice.
 */
function commonNotice(failure: Common): Notice {
  switch (failure.reason) {
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm và Giáo vụ được ghi nhận đồng ý." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy HV hoặc phụ huynh này.",
        body: "Tải lại trang để xem danh sách mới nhất.",
      };
    case "not_minor":
      return {
        tone: "info",
        title: "HV đã đủ 18 tuổi.",
        body: "Không cần phụ huynh đồng ý nữa. Kích hoạt tài khoản ở mục quản lý tài khoản.",
      };
    case "already_consented":
      return { tone: "info", title: "HV này đã có đồng ý của phụ huynh rồi." };
    case "unavailable":
      return { tone: "warning", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/**
 * [VI] Lỗi lưu phiếu giấy → lời nhắn. / [EN] Paper form failure → notice.
 * @req 3A
 */
export function noticeForPaperFailure(failure: PaperFailure): Notice {
  switch (failure.reason) {
    case "invalid_date":
      return {
        tone: "warning",
        title: "Ngày ký không hợp lệ.",
        body: "Chọn ngày phụ huynh ký phiếu: không sau hôm nay, không quá một năm trước.",
      };
    case "file_missing":
      return { tone: "warning", title: "Chọn file scan hoặc ảnh chụp phiếu đã ký." };
    case "file_too_large":
      return {
        tone: "warning",
        title: "File lớn hơn 10 MB.",
        body: "Chụp lại ở độ phân giải thấp hơn, hoặc lưu thành PDF.",
      };
    case "file_type":
      return {
        tone: "warning",
        title: "File không phải PDF hay ảnh.",
        body: "Nhận PDF, JPG, PNG hoặc WebP. Ảnh HEIC của iPhone: chụp lại ở chế độ JPG.",
      };
    default:
      return commonNotice(failure);
  }
}

/**
 * [VI] Lỗi gửi mã → lời nhắn. / [EN] Code send failure → notice.
 * @req 3A
 */
export function noticeForSendFailure(failure: SendFailure): Notice {
  switch (failure.reason) {
    case "resend_too_soon":
      return {
        tone: "info",
        title: `Vừa gửi mã. Gửi lại sau ${waitText(failure.retryAfterSeconds)}.`,
      };
    case "daily_limit":
      return {
        tone: "warning",
        title: "Đã gửi 5 tin cho phụ huynh này hôm nay.",
        body: `Gửi tiếp sau ${waitText(failure.retryAfterSeconds)}, hoặc dùng phiếu giấy.`,
      };
    case "sms_unavailable":
      return {
        tone: "warning",
        title: "Chưa gửi được tin nhắn.",
        body: "Dịch vụ SMS đang lỗi hoặc chưa được cài. Dùng phiếu giấy thay thế.",
      };
    default:
      return commonNotice(failure);
  }
}

/**
 * [VI] Lỗi nhập mã → lời nhắn. / [EN] Code entry failure → notice.
 * @req 3A
 */
export function noticeForConfirmFailure(failure: ConfirmFailure): Notice {
  switch (failure.reason) {
    case "invalid_code":
      return { tone: "warning", title: "Nhập đủ 6 chữ số trong tin nhắn của phụ huynh." };
    case "wrong_code":
      return {
        tone: "danger",
        title: "Mã không đúng.",
        body:
          failure.attemptsLeft <= 2
            ? `Còn ${String(failure.attemptsLeft)} lần thử, sai tiếp thì phải gửi mã mới.`
            : "Nhờ phụ huynh đọc lại mã trong tin nhắn mới nhất.",
      };
    case "no_code":
      return {
        tone: "warning",
        title: "Mã đã hết hạn hoặc chưa được gửi.",
        body: "Mã chỉ dùng trong 10 phút. Bấm gửi mã mới.",
      };
    case "too_many_wrong":
      return {
        tone: "danger",
        title: "Sai mã 5 lần, mã này đã bị hủy.",
        body: "Gửi mã mới cho phụ huynh.",
      };
    default:
      return commonNotice(failure);
  }
}

/** [VI] Tên cách đồng ý. / [EN] Consent method label. */
export const METHOD_LABEL = {
  PAPER_SCAN: "Phiếu giấy",
  GUARDIAN_OTP: "Mã SMS",
} as const;
