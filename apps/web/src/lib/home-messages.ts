/**
 * [VI] Chữ và phép tính hiển thị của trang chủ "việc cần làm" (mục 2A.2, G2-10): lời báo sau khi duyệt ngay trên trang
 *      chủ, so sánh doanh thu với tháng trước, màu chuyên cần, ngày giờ Việt Nam. Hàm thuần, không đụng DB.
 * [EN] Display text and maths for the "to-do" home page (section 2A.2, G2-10): notices after deciding right on the home
 *      page, revenue versus last month, attendance colours, Vietnam dates. Pure functions, no DB.
 * @req 10, 3A
 * @see implementation-plan 2A.2
 */
import type { Tone } from "@ttt/ui";

/** [VI] Đường dẫn trang chủ. / [EN] The home page path. */
export const HOME_PAGE = "/";

/** [VI] Lời báo sau một thao tác trên trang chủ, theo `?xong=`. / [EN] Notices after a home action, by `?xong=`. */
export const HOME_DONE: Readonly<Record<string, string>> = {
  duyet: "Đã duyệt yêu cầu. Giáo vụ sẽ thấy kết quả ngay.",
  "tu-choi": "Đã từ chối yêu cầu. Giáo vụ sẽ thấy lời nhắn của bạn.",
  hoan: "Đã ghi nhận bạn đã chuyển hoàn tiền thừa.",
  "tu-choi-hoan": "Đã từ chối đề xuất hoàn tiền.",
};

/**
 * [VI] Trang chủ kèm lời báo. / [EN] The home page with a notice.
 * @req 10
 */
export function homeDoneHref(done: keyof typeof HOME_DONE): string {
  return `${HOME_PAGE}?xong=${encodeURIComponent(done)}`;
}

/**
 * [VI] So doanh thu tháng này với tháng trước: "+12% so với tháng trước", giảm thì tông cảnh báo.
 * [EN] This month's revenue versus last month: "+12% vs last month"; a drop gets the warning tone.
 * @req I.2, 10
 */
export function monthTrend(thisVnd: number, lastVnd: number): { text: string; tone: Tone } {
  if (lastVnd <= 0) {
    return thisVnd > 0
      ? { text: "Tháng trước chưa thu khoản nào", tone: "neutral" }
      : { text: "Chưa thu khoản nào", tone: "neutral" };
  }
  const change = Math.round(((thisVnd - lastVnd) / lastVnd) * 100);
  if (change === 0) return { text: "Bằng tháng trước", tone: "neutral" };
  return change > 0
    ? { text: `+${String(change)}% so với tháng trước`, tone: "success" }
    : { text: `${String(change)}% so với tháng trước`, tone: "warning" };
}

/** [VI] Ngưỡng chuyên cần tốt / cần chú ý (%). / [EN] Good / needs-attention attendance thresholds (%). */
export const RATE_GOOD = 85;
export const RATE_WATCH = 70;

/**
 * [VI] Màu của tỷ lệ chuyên cần: ≥ 85% xanh, ≥ 70% vàng, thấp hơn đỏ, chưa có thì xám.
 * [EN] Attendance rate colour: ≥ 85% green, ≥ 70% amber, lower red, none grey.
 * @req 3F
 */
export function rateTone(rate: number | null): Tone {
  if (rate === null) return "neutral";
  if (rate >= RATE_GOOD) return "success";
  if (rate >= RATE_WATCH) return "warning";
  return "danger";
}

/**
 * [VI] Chữ tỷ lệ chuyên cần: "92%" hoặc "Chưa điểm danh". / [EN] Attendance rate text: "92%" or "No marks yet".
 * @req 3F
 */
export function rateText(rate: number | null): string {
  return rate === null ? "Chưa điểm danh" : `${String(rate)}%`;
}

/**
 * [VI] Tỷ lệ chuyên cần gộp nhiều lớp (theo số buổi, không lấy trung bình các %). Không có buổi nào thì null.
 * [EN] Attendance rate across classes (by sessions, not an average of percentages). Null with no sessions.
 * @req 3F
 */
export function overallRate(
  classes: readonly { counts: { present: number; late: number; total: number } }[],
): number | null {
  let attended = 0;
  let total = 0;
  for (const item of classes) {
    attended += item.counts.present + item.counts.late;
    total += item.counts.total;
  }
  return total === 0 ? null : Math.round((attended / total) * 100);
}

const VN_DATE = new Intl.DateTimeFormat("vi-VN", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

/**
 * [VI] Ngày đầy đủ theo giờ VN, viết hoa chữ đầu: "Thứ Bảy, 19/12/2026".
 * [EN] Full Vietnam-time date, first letter capitalised: "Thứ Bảy, 19/12/2026".
 * @req 10
 */
export function vnLongDate(at: Date): string {
  const text = VN_DATE.format(at);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * [VI] Tên tháng theo giờ VN: "tháng 12/2026". / [EN] Vietnam-time month label: "tháng 12/2026".
 * @req I.2
 */
export function vnMonthLabel(at: Date): string {
  const local = new Date(at.getTime() + 7 * 3_600_000);
  return `tháng ${String(local.getUTCMonth() + 1)}/${String(local.getUTCFullYear())}`;
}

/** [VI] Tài liệu tính là "mới" trong bấy nhiêu ngày. / [EN] Days a material counts as "new". */
export const NEW_MATERIAL_DAYS = 7;

/**
 * [VI] Lớp có tài liệu mới đăng trong 7 ngày qua không. / [EN] Whether a class got a material in the last 7 days.
 * @req 3H
 */
export function isFreshMaterial(latestAt: Date | null, now: Date): boolean {
  return latestAt !== null && now.getTime() - latestAt.getTime() <= NEW_MATERIAL_DAYS * 86_400_000;
}

/**
 * [VI] Buổi học đang diễn ra hay sắp tới: "Đang học", "Còn 25 phút", "Hôm nay", "Ngày mai" hoặc null (xa hơn).
 * [EN] Whether a lesson is running or near: "In progress", "In 25 minutes", "Today", "Tomorrow" or null (later).
 * @req 3E
 */
export function lessonWhen(startsAt: Date, endsAt: Date, now: Date): string | null {
  const t = now.getTime();
  if (startsAt.getTime() <= t && t < endsAt.getTime()) return "Đang học";
  const minutes = Math.ceil((startsAt.getTime() - t) / 60_000);
  if (minutes > 0 && minutes <= 60) return `Còn ${String(minutes)} phút`;
  const day = (at: Date) => Math.floor((at.getTime() + 7 * 3_600_000) / 86_400_000);
  const diff = day(startsAt) - day(now);
  if (diff === 0) return "Hôm nay";
  if (diff === 1) return "Ngày mai";
  return null;
}
