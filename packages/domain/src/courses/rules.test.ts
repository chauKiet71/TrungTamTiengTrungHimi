/**
 * [VI] Test luật khóa học: chuẩn hóa mã, giới hạn số buổi, học phí gõ kiểu Việt Nam; G2-12: đơn vị giá, học phí gợi ý.
 * [EN] Course rule tests: code normalisation, session limits, Vietnamese-style fees; G2-12: price units, suggested fees.
 * @req 3D, I.1
 */
import { describe, expect, it } from "vitest";
import {
  normalizeCourseCode,
  parseCourse,
  parseCoursePrice,
  suggestedClassFee,
  type CourseInput,
} from "./rules";

const base: CourseInput = {
  code: "hsk 3",
  name: "  HSK 3   cơ bản ",
  level: "HSK3",
  sessionCount: "30",
  sessionMinutes: "90",
  tuition: "4.500.000 đ",
  description: "",
};

describe("parseCourse", () => {
  it("chuẩn hóa mã, tên, học phí / normalises code, name, fee", () => {
    expect(parseCourse(base)).toEqual({
      ok: true,
      value: {
        code: "HSK-3",
        name: "HSK 3 cơ bản",
        level: "HSK3",
        sessionCount: 30,
        sessionMinutes: 90,
        tuitionVnd: 4_500_000,
        priceUnit: "COURSE",
        description: null,
      },
    });
  });

  it("bỏ dấu trong mã / strips accents in the code", () => {
    expect(normalizeCourseCode("giao tiếp cơ bản")).toBe("GIAO-TIEP-CO-BAN");
  });

  it("gom mọi lỗi / collects every issue", () => {
    const result = parseCourse({
      code: "HSK#3",
      name: "A",
      level: "HSK9",
      sessionCount: "0",
      sessionMinutes: "600",
      tuition: "4,5 triệu",
      description: "x".repeat(501),
    });
    expect(result).toEqual({
      ok: false,
      errors: {
        code: "invalid",
        name: "too_short",
        level: "invalid",
        sessionCount: "invalid",
        sessionMinutes: "invalid",
        tuition: "invalid",
        description: "too_long",
      },
    });
  });

  it("ô bắt buộc trống / required fields empty", () => {
    const result = parseCourse({ ...base, code: " ", name: "", sessionCount: "", tuition: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual({
        code: "required",
        name: "required",
        sessionCount: "required",
      });
    }
  });
});

describe("price table (G2-12)", () => {
  it("defaults the unit to per course and rejects unknown units", () => {
    const parsed = parseCourse({ ...base, sessionCount: "30", sessionMinutes: "90" });
    expect(parsed.ok && parsed.value.priceUnit).toBe("COURSE");
    expect(parseCoursePrice({ tuition: "300.000", priceUnit: "WEEK" })).toEqual({
      ok: false,
      errors: { priceUnit: "invalid" },
    });
    expect(parseCoursePrice({ tuition: "", priceUnit: "MONTH" })).toEqual({
      ok: true,
      value: { tuitionVnd: null, priceUnit: "MONTH" },
    });
  });

  it("suggests a class fee per course, session or month", () => {
    const course = { sessionCount: 20, tuitionVnd: 250_000 };
    expect(suggestedClassFee({ ...course, priceUnit: "COURSE" })).toBe(250_000);
    expect(suggestedClassFee({ ...course, priceUnit: "SESSION" })).toBe(5_000_000);
    // [VI] 20 buổi = 3 tháng (8 buổi/tháng, làm tròn lên). / [EN] 20 sessions = 3 months (8 a month, rounded up).
    expect(suggestedClassFee({ ...course, priceUnit: "MONTH" })).toBe(750_000);
    expect(suggestedClassFee({ ...course, tuitionVnd: null, priceUnit: "SESSION" })).toBeNull();
  });
});
