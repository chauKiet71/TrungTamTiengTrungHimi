/**
 * [VI] Luật thuần của khóa học (3D, G2-03): kiểm form khóa học. Mã khóa viết hoa không dấu (ví dụ "HSK3", "GT-CB"),
 *      số buổi 1–300, mỗi buổi 15–480 phút, học phí gợi ý tùy chọn. G2-12: đơn vị giá (theo khóa/tháng/buổi), form sửa
 *      giá của bảng giá, học phí gợi ý cho lớp mới. Không đọc DB, chạy được trên trình duyệt.
 * [EN] Pure course rules (3D, G2-03): validates the course form. The code is upper case without accents (e.g. "HSK3",
 *      "GT-CB"), 1–300 sessions of 15–480 minutes, an optional suggested fee. G2-12: price units (per course/month/
 *      session), the price-table edit form, the suggested fee for a new class. No DB access; runs in the browser too.
 * @req 3D, I.1
 */
import { stripAccents } from "@ttt/shared";
import { parseVndAmount } from "../kernel/money";

/** [VI] Trình độ (giống hồ sơ HV, 3B). / [EN] Levels (same as student profiles, 3B). */
export const COURSE_LEVELS = [
  "HSK1",
  "HSK2",
  "HSK3",
  "HSK4",
  "HSK5",
  "HSK6",
  "CONVERSATION",
] as const;
export type CourseLevelId = (typeof COURSE_LEVELS)[number];

/** [VI] Đơn vị tính học phí (I.1, G2-12). / [EN] Price units (I.1, G2-12). */
export const PRICE_UNITS = ["COURSE", "MONTH", "SESSION"] as const;
export type PriceUnitId = (typeof PRICE_UNITS)[number];

/**
 * [VI] Số buổi coi như một tháng khi khóa tính giá theo tháng (mặc định học 2 buổi/tuần).
 * [EN] Sessions counted as one month for monthly pricing (assumes 2 sessions a week).
 */
export const SESSIONS_PER_MONTH = 8;

/** [VI] Giới hạn từng ô. / [EN] Field limits. */
export const COURSE_LIMITS = {
  code: 20,
  name: 120,
  description: 500,
  sessionCount: { min: 1, max: 300 },
  sessionMinutes: { min: 15, max: 480 },
  tuitionVnd: { max: 500_000_000 },
} as const;

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type FieldIssue = "required" | "too_short" | "too_long" | "invalid";

/** [VI] Kết quả kiểm form. / [EN] Form check result. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Record<string, FieldIssue> };

/** [VI] Form khóa học (chuỗi thô). / [EN] The course form (raw strings). */
export interface CourseInput {
  code: string;
  name: string;
  level: string;
  sessionCount: string;
  sessionMinutes: string;
  tuition: string;
  /** [VI] Bỏ trống = theo khóa. / [EN] Blank = per course. */
  priceUnit?: string;
  description: string;
}

/** [VI] Khóa học đã kiểm. / [EN] A validated course. */
export interface CourseData {
  code: string;
  name: string;
  level: CourseLevelId | null;
  sessionCount: number;
  sessionMinutes: number;
  tuitionVnd: number | null;
  priceUnit: PriceUnitId;
  description: string | null;
}

const collapse = (text: string) => text.trim().replace(/\s+/g, " ");

/**
 * [VI] Chuẩn hóa mã khóa: bỏ dấu, viết hoa, khoảng trắng thành "-". "hsk 3" → "HSK-3".
 * [EN] Normalises a course code: no accents, upper case, spaces become "-". "hsk 3" → "HSK-3".
 * @req 3D
 */
export function normalizeCourseCode(text: string): string {
  return stripAccents(collapse(text)).toUpperCase().replace(/\s/g, "-");
}

/** [VI] Đọc số nguyên trong khoảng. / [EN] Reads an integer within a range. */
function intIn(
  errors: Record<string, FieldIssue>,
  key: string,
  text: string,
  range: { min: number; max: number },
): number {
  const raw = text.trim();
  if (raw === "") {
    errors[key] = "required";
    return 0;
  }
  const value = /^\d{1,4}$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(value) || value < range.min || value > range.max) errors[key] = "invalid";
  return value;
}

/**
 * [VI] Kiểm form khóa học, gom mọi lỗi một lần.
 * [EN] Validates the course form, collecting every issue at once.
 * @req 3D
 */
export function parseCourse(input: CourseInput): Parsed<CourseData> {
  const errors: Record<string, FieldIssue> = {};

  const code = normalizeCourseCode(input.code);
  if (code === "") errors.code = "required";
  else if (code.length > COURSE_LIMITS.code) errors.code = "too_long";
  else if (!/^[A-Z0-9][A-Z0-9-]*$/.test(code)) errors.code = "invalid";

  const name = collapse(input.name);
  if (name === "") errors.name = "required";
  else if (name.length < 2) errors.name = "too_short";
  else if (name.length > COURSE_LIMITS.name) errors.name = "too_long";

  const levelText = input.level.trim();
  const level = (COURSE_LEVELS as readonly string[]).includes(levelText)
    ? (levelText as CourseLevelId)
    : null;
  if (levelText !== "" && level === null) errors.level = "invalid";

  const sessionCount = intIn(
    errors,
    "sessionCount",
    input.sessionCount,
    COURSE_LIMITS.sessionCount,
  );
  const sessionMinutes = intIn(
    errors,
    "sessionMinutes",
    input.sessionMinutes,
    COURSE_LIMITS.sessionMinutes,
  );

  const tuitionText = input.tuition.trim();
  const tuitionVnd = tuitionText === "" ? null : parseVndAmount(tuitionText);
  if (tuitionText !== "" && (tuitionVnd === null || tuitionVnd > COURSE_LIMITS.tuitionVnd.max)) {
    errors.tuition = "invalid";
  }

  const unitText = (input.priceUnit ?? "").trim();
  const priceUnit: PriceUnitId = isPriceUnit(unitText) ? unitText : "COURSE";
  if (unitText !== "" && !isPriceUnit(unitText)) errors.priceUnit = "invalid";

  const description = collapse(input.description) || null;
  if (description && description.length > COURSE_LIMITS.description)
    errors.description = "too_long";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { code, name, level, sessionCount, sessionMinutes, tuitionVnd, priceUnit, description },
  };
}

/**
 * [VI] Chuỗi có phải đơn vị giá hợp lệ. / [EN] Whether a string is a valid price unit.
 * @req I.1
 */
export function isPriceUnit(value: string): value is PriceUnitId {
  return (PRICE_UNITS as readonly string[]).includes(value);
}

/**
 * [VI] Kiểm form "Sửa giá" ở bảng giá: số tiền (bỏ trống = chưa đặt giá) và đơn vị.
 * [EN] Validates the price-table "Edit price" form: the amount (blank = no price yet) and the unit.
 * @req I.1
 */
export function parseCoursePrice(input: {
  tuition: string;
  priceUnit: string;
}): Parsed<{ tuitionVnd: number | null; priceUnit: PriceUnitId }> {
  const errors: Record<string, FieldIssue> = {};
  const text = input.tuition.trim();
  const tuitionVnd = text === "" ? null : parseVndAmount(text);
  if (text !== "" && (tuitionVnd === null || tuitionVnd > COURSE_LIMITS.tuitionVnd.max)) {
    errors.tuition = "invalid";
  }
  const unit = input.priceUnit.trim();
  if (!isPriceUnit(unit)) errors.priceUnit = "invalid";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { tuitionVnd, priceUnit: unit as PriceUnitId } };
}

/**
 * [VI] Học phí gợi ý cho một lớp mới theo bảng giá: theo khóa = giá; theo buổi = giá × số buổi; theo tháng = giá × số
 *      tháng (số buổi chia 8, làm tròn lên). Chưa có giá thì null. Lớp vẫn đặt giá riêng được.
 * [EN] The suggested fee for a new class from the price table: per course = price; per session = price × sessions;
 *      per month = price × months (sessions / 8, rounded up). Null without a price. A class may still set its own.
 * @req I.1
 */
export function suggestedClassFee(course: {
  tuitionVnd: number | null;
  priceUnit: PriceUnitId;
  sessionCount: number;
}): number | null {
  if (course.tuitionVnd === null) return null;
  if (course.priceUnit === "SESSION") return course.tuitionVnd * course.sessionCount;
  if (course.priceUnit === "MONTH") {
    return course.tuitionVnd * Math.max(1, Math.ceil(course.sessionCount / SESSIONS_PER_MONTH));
  }
  return course.tuitionVnd;
}
