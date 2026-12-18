/**
 * [VI] Tính ngày cho lịch tuần/tháng. Ngày ghi dạng chuỗi "YYYY-MM-DD" theo giờ Việt Nam (không mang múi giờ), mọi
 *      phép cộng ngày làm theo UTC nên không bị lệch khi máy người dùng ở múi giờ khác. Tuần bắt đầu từ thứ Hai.
 * [EN] Date maths for the week/month calendars. Days are "YYYY-MM-DD" strings in Vietnam time (no zone attached); all
 *      day arithmetic runs in UTC so a user's machine in another zone never shifts a day. Weeks start on Monday.
 * @req 10
 * @see implementation-plan 2A.3
 */

/** [VI] Nhãn thứ ngắn, bắt đầu thứ Hai. / [EN] Short weekday labels, Monday first. */
export const WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

/** [VI] Tên thứ đầy đủ, bắt đầu thứ Hai. / [EN] Full weekday names, Monday first. */
export const WEEKDAY_LONG = [
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
  "Chủ nhật",
] as const;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * [VI] Đổi "YYYY-MM-DD" thành mốc UTC nửa đêm; chuỗi sai dạng hoặc ngày không có thật (30/02) thì ném lỗi.
 * [EN] Turns "YYYY-MM-DD" into a UTC-midnight timestamp; a malformed string or impossible date (Feb 30) throws.
 * @req 10
 */
export function isoDayToUtc(iso: string): number {
  const match = ISO_DAY.exec(iso);
  if (!match) throw new Error(`invalid day: ${iso}`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(y, m - 1, d);
  if (new Date(time).getUTCDate() !== d) throw new Error(`invalid day: ${iso}`);
  return time;
}

/**
 * [VI] Đổi mốc UTC nửa đêm thành "YYYY-MM-DD". / [EN] Turns a UTC-midnight timestamp into "YYYY-MM-DD".
 * @req 10
 */
export function utcToIsoDay(time: number): string {
  const date = new Date(time);
  return `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * [VI] Cộng (hoặc trừ) số ngày. / [EN] Adds (or subtracts) days.
 * @req 10
 */
export function addDays(iso: string, days: number): string {
  return utcToIsoDay(isoDayToUtc(iso) + days * 86_400_000);
}

/**
 * [VI] Thứ trong tuần, 0 = thứ Hai … 6 = Chủ nhật. / [EN] Day of the week, 0 = Monday … 6 = Sunday.
 * @req 10
 */
export function weekdayIndex(iso: string): number {
  return (new Date(isoDayToUtc(iso)).getUTCDay() + 6) % 7;
}

/**
 * [VI] 7 ngày của tuần chứa ngày đã cho, từ thứ Hai tới Chủ nhật.
 * [EN] The 7 days of the week containing the given day, Monday to Sunday.
 * @req 10
 */
export function weekDays(iso: string): string[] {
  const monday = addDays(iso, -weekdayIndex(iso));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** [VI] Một ô của lịch tháng. / [EN] One cell of the month grid. */
export interface MonthCell {
  day: string;
  inMonth: boolean;
}

/**
 * [VI] Lưới lịch tháng "YYYY-MM": đủ số tuần (4 tới 6 hàng × 7 cột) bắt đầu thứ Hai, ô ngoài tháng đánh dấu `inMonth: false`.
 * [EN] The month grid for "YYYY-MM": whole weeks (4 to 6 rows × 7 columns) starting Monday; cells outside the month
 *      are marked `inMonth: false`.
 * @req 10
 */
export function monthGrid(month: string): MonthCell[][] {
  const first = `${month}-01`;
  const start = addDays(first, -weekdayIndex(first));
  const firstUtc = isoDayToUtc(first);
  const date = new Date(firstUtc);
  const lastOfMonth = utcToIsoDay(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
  const weeks: MonthCell[][] = [];
  let day = start;
  while (weeks.length === 0 || day <= lastOfMonth) {
    const week: MonthCell[] = [];
    for (let i = 0; i < 7; i += 1) {
      week.push({ day, inMonth: day.startsWith(month) });
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/**
 * [VI] Tháng trước/sau của "YYYY-MM". / [EN] The previous/next month of "YYYY-MM".
 * @req 10
 */
export function addMonths(month: string, delta: number): string {
  const time = isoDayToUtc(`${month}-01`);
  const date = new Date(time);
  const moved = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, 1));
  return `${String(moved.getUTCFullYear())}-${pad(moved.getUTCMonth() + 1)}`;
}

/**
 * [VI] Nhãn ngày ngắn kiểu Việt Nam "18/12". / [EN] Short Vietnamese day label "18/12".
 * @req 10
 */
export function shortDay(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/**
 * [VI] Nhãn ngày đầy đủ "Thứ Hai, 18/12/2026" (dùng cho trình đọc màn hình và tiêu đề).
 * [EN] Full day label "Thứ Hai, 18/12/2026" (for screen readers and headings).
 * @req 10
 */
export function longDay(iso: string): string {
  return `${WEEKDAY_LONG[weekdayIndex(iso)] ?? ""}, ${shortDay(iso)}/${iso.slice(0, 4)}`;
}

/**
 * [VI] Nhãn tháng "Tháng 12, 2026". / [EN] Month label "Tháng 12, 2026".
 * @req 10
 */
export function monthLabel(month: string): string {
  return `Tháng ${String(Number(month.slice(5, 7)))}, ${month.slice(0, 4)}`;
}

/**
 * [VI] Gom sự kiện theo ngày, trong mỗi ngày xếp theo giờ bắt đầu "HH:MM".
 * [EN] Groups events by day, each day ordered by its "HH:MM" start time.
 * @req 10
 */
export function groupByDay<T extends { date: string; start: string }>(
  events: readonly T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const event of events) {
    const list = map.get(event.date);
    if (list) list.push(event);
    else map.set(event.date, [event]);
  }
  for (const list of map.values()) list.sort((a, b) => a.start.localeCompare(b.start));
  return map;
}

/**
 * [VI] Ngày hôm nay theo giờ Việt Nam, dạng "YYYY-MM-DD". / [EN] Today in Vietnam time, as "YYYY-MM-DD".
 * @req 10
 */
export function todayInVietnam(now: Date = new Date()): string {
  // [VI] en-CA in ra đúng dạng YYYY-MM-DD. / [EN] en-CA formats exactly as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(now);
}
