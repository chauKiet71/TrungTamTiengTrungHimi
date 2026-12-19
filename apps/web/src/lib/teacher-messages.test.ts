/**
 * [VI] Test chữ của màn hình GV (G2-02): viết tiền đồng, lời báo lỗi ô, lời báo lỗi thao tác.
 * [EN] Tests for the teacher screen copy (G2-02): VND formatting, field errors, action failure notices.
 * @req 3C
 */
import { describe, expect, it } from "vitest";
import {
  formatPayRate,
  formatVnd,
  noticeForTeacherFailure,
  teacherFieldError,
} from "./teacher-messages";

describe("teacher messages", () => {
  it("formats VND with dots and the unit", () => {
    expect(formatVnd(180000)).toBe("180.000 đ");
    expect(formatPayRate({ unit: "SESSION", amountVnd: 1250000 })).toBe("1.250.000 đ/buổi");
  });

  it("explains field errors in plain Vietnamese", () => {
    expect(teacherFieldError("nonSolicitation", "required")).toContain("không lôi kéo HV");
    expect(teacherFieldError("title", "required")).toBe("Vui lòng nhập tên bằng cấp.");
    expect(teacherFieldError("unknown", "invalid")).toBe("Ô này chưa đúng.");
  });

  it("counts invalid fields and names the file problem", () => {
    expect(noticeForTeacherFailure({ reason: "invalid", errors: { a: "x" } }).title).toBe(
      "Còn 1 ô cần sửa.",
    );
    expect(noticeForTeacherFailure({ reason: "file_type" }).body).toContain("PDF");
  });
});
