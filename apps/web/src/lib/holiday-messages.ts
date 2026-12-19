/**
 * [VI] Chữ và hàm thuần cho trang "Ngày nghỉ" (mục S, G2-19): đường dẫn theo năm, nhãn loại ngày nghỉ, lời báo sau thao
 *      tác, lỗi từng ô, lời báo khi thất bại, ngày kiểu "Thứ Hai, 08/03/2027", đếm ngày còn lại tới ngày nghỉ.
 * [EN] Copy and pure helpers for the "Days off" page (section S, G2-19): year links, day-off kind labels, success
 *      notices, field errors, failure notices, dates like "Thứ Hai, 08/03/2027", days left until a day off.
 * @req S, 10
 */
import type { Notice } from "./auth-messages";

/** [VI] Trang ngày nghỉ. / [EN] The days off page. */
export const HOLIDAYS_PAGE = "/quan-tri/ngay-nghi";

/** [VI] Loại ngày nghỉ (khớp module holidays). / [EN] Day-off kinds (match the holidays module). */
export type HolidayKindKey = "FIXED" | "LUNAR" | "CUSTOM";

/** [VI] Nhãn loại. / [EN] Kind labels. */
export const HOLIDAY_KIND_LABEL: Record<HolidayKindKey, string> = {
  FIXED: "Lễ cố định",
  LUNAR: "Theo âm lịch",
  CUSTOM: "Nghỉ riêng",
};

/** [VI] Lời báo sau thao tác (`?xong=`). / [EN] Notices after an action (`?xong=`). */
export const HOLIDAYS_DONE: Record<string, string> = {
  them: "Đã thêm ngày nghỉ. Các buổi học rơi vào ngày này hiện ở mục bên dưới.",
  "xac-nhan": "Đã xác nhận ngày nghỉ. Các buổi học rơi vào ngày này hiện ở mục bên dưới.",
  xoa: "Đã xóa ngày nghỉ. Buổi đã dời và hạn học phí đã lùi vẫn giữ nguyên.",
  doi: "Đã dời buổi học. HV và GV của lớp sẽ nhận thông báo.",
};

/**
 * [VI] Đường dẫn trang theo năm, kèm lời báo nếu có. / [EN] The page link for a year, with an optional notice.
 * @req S
 */
export function holidaysHref(year: number, done?: string): string {
  const params = new URLSearchParams({ nam: String(year) });
  if (done) params.set("xong", done);
  return `${HOLIDAYS_PAGE}?${params.toString()}`;
}

const WEEKDAYS = [
  "Chủ nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
] as const;

/**
 * [VI] "2027-03-08" → "Thứ Hai, 08/03/2027". / [EN] "2027-03-08" → "Thứ Hai, 08/03/2027".
 * @req S
 */
export function holidayDayLabel(iso: string): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  const weekday = WEEKDAYS[date.getUTCDay()] ?? "";
  return `${weekday}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/**
 * [VI] "Hôm nay", "Ngày mai", "Còn 12 ngày", "Đã qua" so với hôm nay ("YYYY-MM-DD").
 * [EN] "Today", "Tomorrow", "In 12 days", "Past" relative to today ("YYYY-MM-DD").
 * @req S
 */
export function daysUntilLabel(iso: string, todayIso: string): string {
  const diff = Math.round(
    (Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86_400_000,
  );
  if (diff < 0) return "Đã qua";
  if (diff === 0) return "Hôm nay";
  if (diff === 1) return "Ngày mai";
  return `Còn ${String(diff)} ngày`;
}

/**
 * [VI] Năm từ tham số `nam`; sai hoặc ngoài [năm nay − 1, năm nay + 5] thì lấy năm nay.
 * [EN] Year from the `nam` param; malformed or outside [this year − 1, this year + 5] means this year.
 * @req S
 */
export function yearOfParam(value: string | undefined, thisYear: number): number {
  const year = Number(value);
  if (!Number.isInteger(year) || year < thisYear - 1 || year > thisYear + 5) return thisYear;
  return year;
}

/**
 * [VI] Lỗi một ô của form thêm ngày nghỉ. / [EN] One field error of the add form.
 * @req S
 */
export function holidayFieldError(key: string, issue: string): string {
  if (key === "day") {
    if (issue === "required") return "Chọn ngày nghỉ.";
    if (issue === "out_of_range") return "Chọn ngày trong khoảng năm 2020–2100.";
    return "Ngày chưa đúng dạng.";
  }
  if (issue === "required") return "Nhập tên ngày nghỉ, ví dụ “Nghỉ hè”.";
  if (issue === "too_short") return "Tên cần ít nhất 2 ký tự.";
  if (issue === "too_long") return "Tên tối đa 80 ký tự.";
  return "Tên chưa hợp lệ.";
}

/** [VI] Lý do một thao tác ngày nghỉ không được. / [EN] Why a day-off action failed. */
export type HolidayFailureKey =
  "forbidden" | "not_found" | "exists" | "past" | "not_suggested" | "invalid" | "unavailable";

/**
 * [VI] Lời báo khi thêm/xác nhận/xóa ngày nghỉ không được. / [EN] Notice when adding/confirming/removing fails.
 * @req S
 */
export function noticeForHolidayFailure(reason: HolidayFailureKey): Notice {
  switch (reason) {
    case "invalid":
      return { tone: "warning", title: "Còn ô cần sửa." };
    case "exists":
      return {
        tone: "info",
        title: "Ngày này đã là ngày nghỉ.",
        body: "Tải lại trang để xem danh sách mới.",
      };
    case "past":
      return {
        tone: "warning",
        title: "Ngày này đã qua.",
        body: "Chỉ thêm hoặc xóa ngày nghỉ từ hôm nay trở đi.",
      };
    case "not_suggested":
      return { tone: "warning", title: "Ngày này không có trong danh sách gợi ý của năm." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy ngày nghỉ.",
        body: "Tải lại trang rồi thử lại.",
      };
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm và Giáo vụ sửa lịch nghỉ được." };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút.",
      };
  }
}

/**
 * [VI] Mô tả số buổi bị ảnh hưởng. / [EN] Describes the affected session count.
 * @req S
 */
export function impactSummary(count: number): string {
  if (count === 0) return "Không có buổi học nào rơi vào ngày nghỉ sắp tới.";
  return `${String(count)} buổi học rơi vào ngày nghỉ, cần dời.`;
}
