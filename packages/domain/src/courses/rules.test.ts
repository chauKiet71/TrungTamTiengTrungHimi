/**
 * [VI] Test luật khóa học: chuẩn hóa mã, giới hạn số buổi, học phí gõ kiểu Việt Nam.
 * [EN] Course rule tests: code normalisation, session limits, Vietnamese-style fees.
 * @req 3D
 */
import { describe, expect, it } from "vitest";
import { normalizeCourseCode, parseCourse, type CourseInput } from "./rules";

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
