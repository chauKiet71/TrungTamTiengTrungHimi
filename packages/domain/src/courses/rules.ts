/**
 * [VI] Luật thuần của khóa học (3D, G2-03): kiểm form khóa học. Mã khóa viết hoa không dấu (ví dụ "HSK3", "GT-CB"),
 *      số buổi 1–300, mỗi buổi 15–480 phút, học phí gợi ý tùy chọn. Không đọc DB, chạy được trên trình duyệt.
 * [EN] Pure course rules (3D, G2-03): validates the course form. The code is upper case without accents (e.g. "HSK3",
 *      "GT-CB"), 1–300 sessions of 15–480 minutes, an optional suggested fee. No DB access; runs in the browser too.
 * @req 3D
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

  const description = collapse(input.description) || null;
  if (description && description.length > COURSE_LIMITS.description)
    errors.description = "too_long";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { code, name, level, sessionCount, sessionMinutes, tuitionVnd, description },
  };
}
