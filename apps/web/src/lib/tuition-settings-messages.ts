/**
 * [VI] Chữ hiển thị của trang Cài đặt học phí (I.1, G2-12): tên và gợi ý từng ô, đơn vị giá, lỗi từng ô, lời báo khi lưu
 *      không được, lời báo đã lưu. Không đọc dữ liệu.
 * [EN] Display text of the Tuition settings page (I.1, G2-12): field labels and hints, price units, field errors,
 *      failure notices and saved notices. Reads no data.
 * @req I.1, I.4, 10
 */
import type { PriceUnitId } from "@ttt/domain/courses/client";
import type { SettingsIssue, SettingsNumberField } from "@ttt/domain/tuition/client";
import type { Notice } from "./auth-messages";
import { noticeForRegenerateFailure, type RegenerateFailure } from "./account-messages";

/** [VI] Đường dẫn trang cài đặt. / [EN] The settings page path. */
export const TUITION_SETTINGS_PAGE = "/quan-tri/hoc-phi/cai-dat";

/** [VI] Tên đơn vị giá. / [EN] Price unit names. */
export const PRICE_UNIT_LABEL: Record<PriceUnitId, string> = {
  COURSE: "Theo khóa",
  MONTH: "Theo tháng",
  SESSION: "Theo buổi",
};

/** [VI] Đuôi sau số tiền. / [EN] Suffix after an amount. */
export const PRICE_UNIT_SUFFIX: Record<PriceUnitId, string> = {
  COURSE: "/ khóa",
  MONTH: "/ tháng",
  SESSION: "/ buổi",
};

/** [VI] Nhãn, gợi ý, đơn vị của một ô số. / [EN] Label, hint and unit of a numeric field. */
export interface SettingsFieldText {
  label: string;
  hint: string;
  unit: string;
}

/** [VI] Chữ của từng ô số. / [EN] Text of each numeric field. */
export const SETTINGS_FIELD: Record<SettingsNumberField, SettingsFieldText> = {
  installmentCount: {
    label: "Số đợt",
    hint: "Học phí mỗi lớp chia đều thành ngần này đợt (1–12).",
    unit: "đợt",
  },
  firstDueDays: {
    label: "Hạn đợt đầu",
    hint: "Số ngày sau ngày bắt đầu tính phí (0–90).",
    unit: "ngày",
  },
  installmentGapDays: {
    label: "Cách nhau",
    hint: "Khoảng cách giữa hai đợt (7–120 ngày).",
    unit: "ngày",
  },
  staffDiscountMaxPercent: {
    label: "Giáo vụ tự giảm tối đa",
    hint: "Vượt mức này phải gửi Chủ TT duyệt.",
    unit: "% giá gốc",
  },
  payOncePercent: {
    label: "Đóng một lần",
    hint: "Mức gợi ý khi HV đóng đủ cả khóa một lần. 0 = không gợi ý.",
    unit: "%",
  },
  siblingPercent: {
    label: "Anh chị em ruột",
    hint: "Mức gợi ý cho HV có anh chị em đang học. 0 = không gợi ý.",
    unit: "%",
  },
  returningPercent: {
    label: "Học viên cũ",
    hint: "Mức gợi ý cho HV quay lại học khóa mới. 0 = không gợi ý.",
    unit: "%",
  },
  reminderDaysBefore: {
    label: "Nhắc trước hạn",
    hint: "0 = nhắc đúng ngày hạn (0–30).",
    unit: "ngày",
  },
  reminderHour: {
    label: "Giờ gửi nhắc",
    hint: "Giờ Việt Nam.",
    unit: "",
  },
};

/** [VI] Giờ hiện "8:00". / [EN] An hour shown as "8:00". */
export const hourLabel = (hour: number) => `${String(hour)}:00`;

/**
 * [VI] Lỗi một ô số. / [EN] One numeric field error.
 * @req I.1
 */
export function settingsFieldError(
  key: SettingsNumberField,
  issue: SettingsIssue,
  range: { min: number; max: number },
): string {
  if (issue === "required") return `Nhập ${SETTINGS_FIELD[key].label.toLowerCase()}.`;
  if (issue === "invalid") return "Chỉ nhập số nguyên.";
  return `Nhập số từ ${String(range.min)} đến ${String(range.max)}.`;
}

/** [VI] Lý do lưu cài đặt không được. / [EN] Settings save failure reasons. */
export type SettingsFailure = "forbidden" | "bank_required" | "invalid" | "unavailable";

/**
 * [VI] Lời báo khi lưu cài đặt không được. / [EN] Notice for a failed settings save.
 * @req I.1
 */
export function noticeForSettingsFailure(reason: SettingsFailure): Notice {
  switch (reason) {
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm sửa được cài đặt học phí." };
    case "bank_required":
      return {
        tone: "warning",
        title: "Chưa có tài khoản nhận tiền.",
        body: "Thêm tài khoản ngân hàng ở trên trước khi bật chuyển khoản.",
      };
    case "invalid":
      return {
        tone: "warning",
        title: "Vài ô chưa đúng.",
        body: "Sửa các ô được đánh dấu bên dưới.",
      };
    case "unavailable":
      return { tone: "danger", title: "Hệ thống đang bận.", body: "Thử lại sau ít phút." };
  }
}

/** [VI] Lỗi ô của form tài khoản. / [EN] Account form field errors. */
export const BANK_FIELD_ERROR: Record<
  "bankBin" | "accountNumber" | "accountName",
  Record<"required" | "invalid", string>
> = {
  bankBin: { required: "Chọn ngân hàng.", invalid: "Chọn ngân hàng trong danh sách." },
  accountNumber: {
    required: "Nhập số tài khoản.",
    invalid: "Số tài khoản gồm 6–19 chữ số.",
  },
  accountName: {
    required: "Nhập tên chủ tài khoản.",
    invalid: "Chỉ gồm chữ cái và khoảng trắng, đúng như ngân hàng in.",
  },
};

/** [VI] Lý do lưu tài khoản không được. / [EN] Bank account save failure reasons. */
export type BankFailure =
  { reason: "forbidden" | "invalid" | "two_factor_required" } | RegenerateFailure;

/**
 * [VI] Lời báo khi lưu tài khoản không được (gồm lỗi nhập mã 2FA). / [EN] Notice for a failed account save (incl. 2FA).
 * @req I.1, 3A
 */
export function noticeForBankFailure(failure: BankFailure): Notice {
  switch (failure.reason) {
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm sửa được tài khoản nhận tiền." };
    case "invalid":
      return { tone: "warning", title: "Vài ô chưa đúng.", body: "Sửa các ô được đánh dấu." };
    case "two_factor_required":
      return {
        tone: "info",
        title: "Nhập mã xác thực để tiếp tục.",
        body: "Đổi tài khoản nhận tiền cần xác nhận lại bằng ứng dụng xác thực.",
      };
    default:
      return noticeForRegenerateFailure(failure);
  }
}

/** [VI] Lời báo sau khi lưu (theo `?xong=`). / [EN] Saved notices (by `?xong=`). */
export const SETTINGS_DONE: Record<string, string> = {
  "da-luu": "Đã lưu cài đặt học phí. Áp dụng cho khoản thu tạo từ bây giờ.",
  "khong-doi": "Không có gì thay đổi.",
  "tai-khoan": "Đã lưu tài khoản nhận tiền. Mọi Chủ trung tâm sẽ nhận thông báo.",
  gia: "Đã cập nhật bảng giá. Lớp và khoản thu đã tạo giữ giá cũ.",
};
