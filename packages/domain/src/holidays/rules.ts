/**
 * [VI] Luật thuần của module holidays (mục S, G2-19):
 *      - Gợi ý ngày nghỉ của một năm: lễ cố định 1/1, 30/4, 1/5, 2/9; Tết Nguyên đán (giao thừa và mùng 1–3) và Giỗ Tổ
 *        Hùng Vương (10/3 âm lịch) tính từ lịch âm. Giáo vụ xác nhận từng ngày.
 *      - Kiểm ô nhập ngày nghỉ riêng: ngày hợp lệ, tên 2–80 ký tự.
 *      - Ngày làm việc kế tiếp: ngày đầu tiên sau đó không phải ngày nghỉ (trung tâm học cả cuối tuần nên chỉ bỏ qua
 *        ngày nghỉ).
 *      Không đụng DB.
 * [EN] Pure rules of the holidays module (section S, G2-19):
 *      - A year's suggested days off: fixed 1 Jan, 30 Apr, 1 May, 2 Sep; Lunar New Year (eve and days 1–3) and the
 *        Hung Kings' day (lunar 10/3) from the lunar calendar. Staff confirm each day.
 *      - Validates a custom day off: a valid date, a 2–80 character name.
 *      - Next working day: the first following day that is not a day off (the center teaches at weekends, so only days
 *        off are skipped).
 *      No DB access.
 * @req S
 */
import { z } from "zod";
import { lunarToSolar } from "./lunar";

/** [VI] Loại ngày nghỉ. / [EN] Kinds of day off. */
export const HOLIDAY_KINDS = ["FIXED", "LUNAR", "CUSTOM"] as const;
export type HolidayKindId = (typeof HOLIDAY_KINDS)[number];

/** [VI] Giới hạn nhập. / [EN] Input limits. */
export const HOLIDAY_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  /** [VI] Năm xem/nhập được. / [EN] Years that can be viewed or entered. */
  yearMin: 2020,
  yearMax: 2100,
  /** [VI] Tối đa bao nhiêu ngày nghỉ liền nhau khi tìm ngày làm việc. / [EN] Longest run of days off searched. */
  maxRun: 60,
} as const;

/** [VI] Một ngày nghỉ gợi ý. / [EN] One suggested day off. */
export interface HolidaySuggestion {
  /** [VI] "YYYY-MM-DD". / [EN] "YYYY-MM-DD". */
  day: string;
  name: string;
  kind: Exclude<HolidayKindId, "CUSTOM">;
}

/**
 * [VI] Cộng ngày cho chuỗi "YYYY-MM-DD". / [EN] Adds days to a "YYYY-MM-DD" string.
 * @req S
 */
export function shiftIsoDay(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/**
 * [VI] Các ngày nghỉ gợi ý của năm dương lịch `year`, theo ngày tăng dần. Tết lấy theo năm âm lịch bắt đầu trong năm đó.
 * [EN] Suggested days off for Gregorian `year`, by date. Tết uses the lunar year starting in that year.
 * @req S
 */
export function holidaySuggestions(year: number): HolidaySuggestion[] {
  const y = String(year);
  const list: HolidaySuggestion[] = [
    { day: `${y}-01-01`, name: "Tết Dương lịch", kind: "FIXED" },
    { day: `${y}-04-30`, name: "Ngày Giải phóng miền Nam", kind: "FIXED" },
    { day: `${y}-05-01`, name: "Ngày Quốc tế Lao động", kind: "FIXED" },
    { day: `${y}-09-02`, name: "Quốc khánh", kind: "FIXED" },
  ];
  const newYear = lunarToSolar(1, 1, year);
  if (newYear) {
    list.push({ day: shiftIsoDay(newYear, -1), name: "Giao thừa Tết Nguyên đán", kind: "LUNAR" });
    for (const n of [1, 2, 3]) {
      list.push({
        day: shiftIsoDay(newYear, n - 1),
        name: `Mùng ${String(n)} Tết Nguyên đán`,
        kind: "LUNAR",
      });
    }
  }
  const hungKings = lunarToSolar(10, 3, year);
  if (hungKings) list.push({ day: hungKings, name: "Giỗ Tổ Hùng Vương", kind: "LUNAR" });
  // [VI] Giao thừa có thể rơi vào năm trước; chỉ giữ ngày thuộc năm đang xem. / [EN] Keep only days in this year.
  return list
    .filter((item) => item.day.startsWith(`${y}-`))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** [VI] Lỗi từng ô. / [EN] Per-field issues. */
export type HolidayFieldIssue = "required" | "invalid" | "too_short" | "too_long" | "out_of_range";

const IsoDay = z.iso.date();

/**
 * [VI] Kiểm ô nhập ngày nghỉ riêng: ngày "YYYY-MM-DD" trong khoảng năm cho phép, tên 2–80 ký tự (gộp khoảng trắng).
 * [EN] Validates a custom day off: a "YYYY-MM-DD" date within the allowed years, a 2–80 character name (spaces folded).
 * @req S
 */
export function parseHolidayInput(input: {
  day: unknown;
  name: unknown;
}):
  | { ok: true; value: { day: string; name: string } }
  | { ok: false; errors: Partial<Record<"day" | "name", HolidayFieldIssue>> } {
  const errors: Partial<Record<"day" | "name", HolidayFieldIssue>> = {};
  const rawDay = typeof input.day === "string" ? input.day.trim() : "";
  const name = typeof input.name === "string" ? input.name.replace(/\s+/g, " ").trim() : "";
  if (rawDay === "") errors.day = "required";
  else if (!IsoDay.safeParse(rawDay).success) errors.day = "invalid";
  else {
    const year = Number(rawDay.slice(0, 4));
    if (year < HOLIDAY_LIMITS.yearMin || year > HOLIDAY_LIMITS.yearMax) errors.day = "out_of_range";
  }
  if (name === "") errors.name = "required";
  else if (name.length < HOLIDAY_LIMITS.nameMin) errors.name = "too_short";
  else if (name.length > HOLIDAY_LIMITS.nameMax) errors.name = "too_long";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { day: rawDay, name } };
}

/**
 * [VI] Năm hợp lệ để xem; sai thì lấy năm mặc định. / [EN] A valid year to view; falls back to the default.
 * @req S
 */
export function holidayYearOf(raw: unknown, fallback: number): number {
  const year = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : NaN;
  return Number.isInteger(year) && year >= HOLIDAY_LIMITS.yearMin && year <= HOLIDAY_LIMITS.yearMax
    ? year
    : fallback;
}

/**
 * [VI] Ngày làm việc kế tiếp từ `day` ("YYYY-MM-DD"): chính nó nếu không nghỉ, không thì ngày đầu tiên sau đó không nằm
 *      trong `daysOff`.
 * [EN] The next working day from `day`: itself when not a day off, otherwise the first later day outside `daysOff`.
 * @req S, I.4
 */
export function nextWorkingDay(day: string, daysOff: ReadonlySet<string>): string {
  let current = day;
  for (let i = 0; i < HOLIDAY_LIMITS.maxRun && daysOff.has(current); i += 1) {
    current = shiftIsoDay(current, 1);
  }
  return current;
}
