/**
 * [VI] Định dạng ngày kiểu Việt Nam dùng chung cho mọi màn hình (G2-01). Ghép tay từ `formatToParts` vì ICU ở mỗi máy in
 *      khác nhau ("18-12" hay "18/12"). Ngày lịch (ngày sinh, cột `@db.Date`) đọc theo UTC để không lệch ngày; mốc thời
 *      gian đọc theo giờ Việt Nam.
 * [EN] Vietnamese date formats shared by every screen (G2-01). Built by hand from `formatToParts` because ICU differs
 *      between machines ("18-12" vs "18/12"). Calendar dates (birth dates, `@db.Date` columns) are read in UTC so the
 *      day never shifts; timestamps are read in Vietnam time.
 * @req 10
 */

const vnDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * [VI] Ngày lịch "19/12/2026" (đọc theo UTC). / [EN] Calendar date "19/12/2026" (read in UTC).
 * @req 10
 */
export function formatCalendarDate(date: Date): string {
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${String(date.getUTCFullYear())}`;
}

/**
 * [VI] Mốc thời gian "19/12/2026 08:05" theo giờ Việt Nam. / [EN] Timestamp "19/12/2026 08:05" in Vietnam time.
 * @req 10
 */
export function formatVnTimestamp(date: Date): string {
  const parts = vnDateTime.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("day")}/${part("month")}/${part("year")} ${part("hour")}:${part("minute")}`;
}
