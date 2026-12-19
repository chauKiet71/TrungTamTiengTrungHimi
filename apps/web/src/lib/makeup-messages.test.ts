/**
 * [VI] Test chữ của trang học bù (G2-20): đường dẫn, mô tả số buổi bù, lời báo lỗi, lỗi từng ô quy định.
 * [EN] Make-up copy tests (G2-20): links, allowance text, failure notices, policy field errors.
 * @req R, 10
 */
import { describe, expect, it } from "vitest";
import {
  allowanceLabel,
  makeupsHref,
  noticeForMakeupFailure,
  policyFieldError,
  seatsLabel,
} from "./makeup-messages";

describe("makeup messages", () => {
  it("builds links with an optional notice", () => {
    expect(makeupsHref()).toBe("/quan-tri/hoc-bu");
    expect(makeupsHref("xep")).toBe("/quan-tri/hoc-bu?xong=xep");
  });

  it("describes the allowance and seats", () => {
    expect(allowanceLabel(1, 2)).toBe("Đã bù 1/2 buổi");
    expect(allowanceLabel(2, 2)).toBe("Đã dùng hết 2 buổi bù");
    expect(allowanceLabel(0, 0)).toBe("Quy định hiện không cho học bù");
    expect(seatsLabel(1)).toBe("Còn 1 chỗ");
  });

  it("explains why booking failed", () => {
    expect(noticeForMakeupFailure("limit").title).toContain("hết số buổi học bù");
    expect(noticeForMakeupFailure("full")).toMatchObject({ tone: "warning" });
    expect(noticeForMakeupFailure("forbidden").tone).toBe("danger");
  });

  it("explains policy field errors", () => {
    expect(policyFieldError("makeupMaxPerCourse", "range")).toBe("Nhập số nguyên từ 0 đến 10.");
    expect(policyFieldError("reservationMaxMonths", "required")).toBe(
      "Nhập số tháng bảo lưu tối đa.",
    );
    expect(policyFieldError("reservationExpiry", "range")).toBe("Chọn một cách xử lý.");
  });
});
