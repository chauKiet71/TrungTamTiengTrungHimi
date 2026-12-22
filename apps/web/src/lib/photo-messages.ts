/**
 * [VI] Chữ của ảnh đại diện (6.1, G2-09): đường dẫn ảnh, trang duyệt ảnh, lý do từ chối gợi ý, lời báo. Thuần, có test.
 * [EN] Avatar copy (6.1, G2-09): photo links, the review page, suggested reject reasons, notices. Pure and tested.
 * @req 6.1
 */
import type { Notice } from "./auth-messages";

/** [VI] Trang duyệt ảnh đại diện. / [EN] The avatar review page. */
export const PHOTO_REVIEW_PAGE = "/quan-tri/duyet-anh";
/** [VI] Trang "Tôi", nơi đổi ảnh. / [EN] The "Me" page, where the photo is changed. */
export const ME_PAGE = "/tai-khoan";

/**
 * [VI] Địa chỉ xem một ảnh (máy chủ kiểm quyền rồi chuyển sang link tạm). Không có ảnh thì null.
 * [EN] The URL of one photo (the server checks access, then redirects to a temporary link). Null without a photo.
 * @req 6.1, 9
 */
export function avatarSrc(photoId: string | null | undefined): string | null {
  return photoId ? `/anh-dai-dien/${photoId}` : null;
}

/** [VI] Lý do từ chối hay dùng, bấm để điền nhanh. / [EN] Common reject reasons, one tap to fill. */
export const REJECT_REASONS = [
  "Ảnh có số điện thoại, mã QR hoặc thông tin liên lạc",
  "Không nhìn rõ mặt",
  "Ảnh không phù hợp với môi trường học tập",
] as const;

/** [VI] Lý do thao tác ảnh không được (phía giao diện). / [EN] Photo failure reasons (UI side). */
export type PhotoFailureReason =
  | "forbidden"
  | "not_found"
  | "file_missing"
  | "file_too_large"
  | "file_type"
  | "reason_required"
  | "already_reviewed"
  | "unavailable";

/**
 * [VI] Lời báo khi thao tác ảnh không được. / [EN] Notice when a photo action fails.
 * @req 6.1
 */
export function noticeForPhotoFailure(reason: PhotoFailureReason): Notice {
  switch (reason) {
    case "file_missing":
      return { tone: "warning", title: "Chưa chọn ảnh." };
    case "file_too_large":
      return { tone: "warning", title: "Ảnh quá lớn.", body: "Chọn ảnh tối đa 5 MB." };
    case "file_type":
      return { tone: "warning", title: "Chỉ nhận ảnh JPG, PNG hoặc WebP." };
    case "reason_required":
      return { tone: "warning", title: "Nhập lý do từ chối để người gửi biết cách sửa." };
    case "already_reviewed":
      return {
        tone: "info",
        title: "Ảnh này vừa được người khác duyệt.",
        body: "Tải lại trang để xem hàng chờ mới.",
      };
    case "not_found":
      return { tone: "warning", title: "Không còn ảnh này." };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền làm việc này." };
    case "unavailable":
      return { tone: "danger", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/** [VI] Lời báo khi xong (tham số `anh`). / [EN] Success notices (`anh` param). */
export const PHOTO_DONE: Readonly<Record<string, string>> = {
  "cho-duyet":
    "Đã gửi ảnh. Hệ thống kiểm tra tự động xong (thường vài phút) thì mọi người mới thấy ảnh mới.",
  "da-doi": "Đã đổi ảnh đại diện.",
  "da-go": "Đã gỡ ảnh đại diện.",
  "da-duyet": "Đã duyệt ảnh.",
  "tu-choi": "Đã từ chối ảnh. Người gửi sẽ thấy lý do.",
};

/**
 * [VI] Tên loại phát hiện của bộ quét (G5-04), hiện trên trang duyệt ảnh. / [EN] Scanner finding labels (G5-04), shown
 *      on the review page.
 * @req 6.1, 6.3.6
 */
export const SCAN_FINDING_LABEL: Readonly<Record<string, string>> = {
  phone: "Số điện thoại",
  email: "Email",
  handle: "Tên mạng xã hội",
  link: "Đường link",
  encoded: "Liên lạc mã hóa",
  qr: "Mã QR",
  file_name: "Tên file",
  unreadable: "Khó đọc",
};

/**
 * [VI] Vì sao ảnh vào hàng duyệt. / [EN] Why a photo is in the review queue.
 * @req 6.1, 6.3.6
 */
export const SCAN_OUTCOME_LABEL: Readonly<Record<"hit" | "failed" | "manual", string>> = {
  hit: "Bộ quét thấy thông tin liên lạc",
  failed: "Bộ quét không đọc được ảnh",
  manual: "Gửi trước khi có bộ quét",
};
