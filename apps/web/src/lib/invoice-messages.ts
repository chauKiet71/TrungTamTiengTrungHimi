/**
 * [VI] Chữ hiển thị của phần Hóa đơn điện tử (mục U, G2B-07): đường dẫn, bộ lọc trạng thái, màu nhãn, lỗi từng ô của
 *      cài đặt và người mua, lời báo khi lưu/phát hành không được, lời báo đã xong. Không đọc dữ liệu.
 * [EN] Display text of the E-invoice area (section U, G2B-07): paths, status filters, badge tones, settings and buyer
 *      field errors, failure notices for saving/issuing, done notices. Reads no data.
 * @req U, 10
 */
import {
  INVOICE_ERROR_LABEL,
  type BuyerField,
  type InvoiceErrorId,
  type InvoiceFieldIssue,
  type InvoiceSettingsField,
  type InvoiceStatusId,
} from "@ttt/domain/invoicing/client";
import type { Tone } from "@ttt/ui";
import { noticeForRegenerateFailure, type RegenerateFailure } from "./account-messages";
import type { Notice } from "./auth-messages";

/** [VI] Danh sách hóa đơn. / [EN] The invoice list. */
export const INVOICE_PAGE = "/quan-tri/hoa-don";
/** [VI] Cài đặt hóa đơn điện tử. / [EN] E-invoice settings. */
export const INVOICE_SETTINGS_PAGE = "/quan-tri/hoa-don/cai-dat";

/**
 * [VI] Trang xem/in một hóa đơn. / [EN] The view/print page of one invoice.
 * @req U
 */
export const invoiceHref = (id: string) => `/hoa-don/${id}`;

/**
 * [VI] Tải tệp XML của hóa đơn. / [EN] Downloads the invoice XML.
 * @req U
 */
export const invoiceXmlHref = (id: string) => `/hoa-don/${id}/xml`;

/** [VI] Đuôi URL của bộ lọc trạng thái. / [EN] Status filter URL slugs. */
export const STATUS_SLUG: Readonly<Record<string, InvoiceStatusId>> = {
  nhap: "DRAFT",
  loi: "FAILED",
  "da-phat-hanh": "ISSUED",
};

/**
 * [VI] Trạng thái theo đuôi URL (sai thì không lọc). / [EN] Status for a URL slug (unknown → no filter).
 * @req U
 */
export function statusOfSlug(slug: string | undefined): InvoiceStatusId | undefined {
  return slug ? STATUS_SLUG[slug] : undefined;
}

/**
 * [VI] Đường dẫn danh sách theo bộ lọc và trang. / [EN] List path for a filter and page.
 * @req U
 */
export function invoiceListHref(slug: string | null, page = 1): string {
  const query = new URLSearchParams();
  if (slug) query.set("trang-thai", slug);
  if (page > 1) query.set("trang", String(page));
  const text = query.toString();
  return text ? `${INVOICE_PAGE}?${text}` : INVOICE_PAGE;
}

/** [VI] Màu nhãn trạng thái. / [EN] Status badge tones. */
export const STATUS_TONE: Readonly<Record<InvoiceStatusId, Tone>> = {
  DRAFT: "neutral",
  ISSUING: "info",
  ISSUED: "success",
  FAILED: "danger",
};

/** [VI] Lỗi từng ô của cài đặt. / [EN] Settings field errors. */
export const SETTINGS_FIELD_ERROR: Readonly<
  Record<InvoiceSettingsField, Partial<Record<InvoiceFieldIssue, string>>>
> = {
  provider: {
    invalid: "Chọn nhà cung cấp trong danh sách.",
    not_ready: "Nhà cung cấp này chưa kết nối được. Chọn mục khác.",
  },
  sellerTaxCode: {
    required: "Nhập mã số thuế của trung tâm.",
    invalid: "Mã số thuế gồm 10 số, hoặc 10 số-3 số với chi nhánh.",
  },
  templateCode: {
    required: "Nhập mẫu số hóa đơn.",
    invalid: "Mẫu số chỉ gồm chữ, số và dấu /.",
  },
  series: {
    required: "Nhập ký hiệu hóa đơn.",
    invalid: "Ký hiệu có 6 ký tự, ví dụ C26TAA.",
  },
  vatRate: { invalid: "Chọn thuế suất trong danh sách." },
  username: { too_long: "Tên đăng nhập quá dài." },
  secret: { too_long: "Mật khẩu hoặc khóa quá dài." },
};

/** [VI] Lỗi từng ô của người mua. / [EN] Buyer field errors. */
export const BUYER_FIELD_ERROR: Readonly<
  Record<BuyerField, Partial<Record<InvoiceFieldIssue, string>>>
> = {
  kind: { invalid: "Chọn người đứng tên hóa đơn." },
  companyName: { required: "Nhập tên công ty.", too_long: "Tên công ty quá dài." },
  taxCode: {
    required: "Nhập mã số thuế công ty.",
    invalid: "Mã số thuế gồm 10 số, hoặc 10 số-3 số với chi nhánh.",
  },
  address: { required: "Nhập địa chỉ công ty.", too_long: "Địa chỉ quá dài." },
  email: { invalid: "Email chưa đúng dạng." },
};

/**
 * [VI] Lời lỗi một ô (không có lời riêng thì lời chung). / [EN] One field error (generic when none is defined).
 * @req U
 */
export function fieldError<F extends string>(
  table: Readonly<Record<F, Partial<Record<InvoiceFieldIssue, string>>>>,
  key: F,
  issue: InvoiceFieldIssue | undefined,
): string | undefined {
  if (!issue) return undefined;
  return table[key][issue] ?? "Ô này chưa đúng.";
}

/** [VI] Lý do lưu cài đặt không được (gồm lỗi mã 2FA). / [EN] Settings save failures (incl. 2FA). */
export type InvoiceSettingsFailure =
  { reason: "forbidden" | "invalid" | "two_factor_required" } | RegenerateFailure;

/**
 * [VI] Lời báo khi lưu cài đặt không được. / [EN] Notice for a failed settings save.
 * @req U, 3A
 */
export function noticeForInvoiceSettingsFailure(failure: InvoiceSettingsFailure): Notice {
  switch (failure.reason) {
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm sửa được cài đặt hóa đơn điện tử." };
    case "invalid":
      return { tone: "warning", title: "Vài ô chưa đúng.", body: "Sửa các ô được đánh dấu." };
    case "two_factor_required":
      return {
        tone: "info",
        title: "Nhập mã xác thực để tiếp tục.",
        body: "Đổi kết nối hóa đơn điện tử cần xác nhận lại bằng ứng dụng xác thực.",
      };
    default:
      return noticeForRegenerateFailure(failure);
  }
}

/** [VI] Lý do phát hành không được. / [EN] Issue failure reasons. */
export type IssueFailure =
  | {
      reason:
        "forbidden" | "not_found" | "not_configured" | "already_issued" | "busy" | "unavailable";
    }
  | { reason: "failed"; error: InvoiceErrorId };

/**
 * [VI] Lời báo khi phát hành không được. / [EN] Notice for a failed issue.
 * @req U
 */
export function noticeForIssueFailure(failure: IssueFailure): Notice {
  switch (failure.reason) {
    case "forbidden":
      return {
        tone: "danger",
        title: "Bạn chưa được phát hành hóa đơn.",
        body: 'Chủ trung tâm bật "Cho Giáo vụ phát hành" ở trang cài đặt hóa đơn.',
      };
    case "not_found":
      return { tone: "warning", title: "Không tìm thấy hóa đơn này." };
    case "not_configured":
      return {
        tone: "warning",
        title: "Chưa kết nối nhà cung cấp hóa đơn.",
        body: "Chủ trung tâm chọn nhà cung cấp ở trang cài đặt hóa đơn trước.",
      };
    case "already_issued":
      return { tone: "info", title: "Hóa đơn này đã phát hành rồi." };
    case "busy":
      return {
        tone: "info",
        title: "Hóa đơn đang được phát hành.",
        body: "Đợi vài giây rồi tải lại trang.",
      };
    case "unavailable":
      return { tone: "danger", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
    case "failed":
      return {
        tone: "danger",
        title: "Phát hành không được.",
        body: INVOICE_ERROR_LABEL[failure.error],
      };
  }
}

/** [VI] Lý do lưu người mua không được. / [EN] Buyer save failures. */
export type BuyerFailure = "forbidden" | "not_found" | "invalid" | "locked" | "unavailable";

/**
 * [VI] Lời báo khi lưu người mua không được. / [EN] Notice for a failed buyer save.
 * @req U
 */
export function noticeForBuyerFailure(reason: BuyerFailure): Notice {
  switch (reason) {
    case "forbidden":
      return { tone: "danger", title: "Bạn không sửa được người mua của hóa đơn này." };
    case "not_found":
      return { tone: "warning", title: "Không tìm thấy hóa đơn hoặc hồ sơ học viên." };
    case "invalid":
      return { tone: "warning", title: "Vài ô chưa đúng.", body: "Sửa các ô được đánh dấu." };
    case "locked":
      return {
        tone: "info",
        title: "Hóa đơn đã phát hành nên không sửa được người mua.",
        body: "Hoàn phí sẽ ra hóa đơn điều chỉnh.",
      };
    case "unavailable":
      return { tone: "danger", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/** [VI] Lời báo đã xong (theo `?xong=`). / [EN] Done notices (by `?xong=`). */
export const INVOICE_DONE: Readonly<Record<string, string>> = {
  "cai-dat": "Đã lưu cài đặt hóa đơn điện tử.",
  "phat-hanh": "Đã phát hành hóa đơn.",
  "nguoi-mua": "Đã lưu người mua. Hóa đơn sẽ ghi theo thông tin mới.",
};

/**
 * [VI] Lời giải thích lỗi phát hành cho Giáo vụ. / [EN] Issue error explanation for staff.
 * @req U
 */
export function issueErrorText(error: InvoiceErrorId | null): string {
  return error ? INVOICE_ERROR_LABEL[error] : "";
}
