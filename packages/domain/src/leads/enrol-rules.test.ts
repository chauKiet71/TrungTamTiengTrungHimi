/**
 * [VI] Test luật đăng ký và danh sách chờ (G2B-05). / [EN] Enrolment and waiting-list rule tests (G2B-05).
 * @req Q
 */
import { describe, expect, it } from "vitest";
import { classTakesEnrolment, leadConvertible, placementFor, seatFreedText } from "./enrol-rules";

describe("leadConvertible", () => {
  it("accepts unlinked leads that are not enrolled, lost ones included", () => {
    expect(leadConvertible({ status: "TRIED", studentId: null })).toBe(true);
    expect(leadConvertible({ status: "LOST", studentId: null })).toBe(true);
  });

  it("refuses enrolled or linked leads", () => {
    expect(leadConvertible({ status: "ENROLLED", studentId: null })).toBe(false);
    expect(leadConvertible({ status: "TRIED", studentId: "x" })).toBe(false);
  });
});

describe("classes and placement", () => {
  it("takes recruiting and active classes only", () => {
    expect(classTakesEnrolment("RECRUITING")).toBe(true);
    expect(classTakesEnrolment("ACTIVE")).toBe(true);
    expect(classTakesEnrolment("ENDED")).toBe(false);
    expect(classTakesEnrolment("CANCELLED")).toBe(false);
  });

  it("enrols with seats, waitlists without", () => {
    expect(placementFor(1)).toBe("enrol");
    expect(placementFor(0)).toBe("waitlist");
  });
});

describe("seatFreedText", () => {
  it("names the class and counts, never a person", () => {
    expect(seatFreedText("HSK 2 tối", 3, 1)).toEqual({
      title: "Lớp HSK 2 tối vừa có chỗ trống",
      body: "Còn 1 chỗ, 3 người đang trong danh sách chờ. Mở trang lớp để xếp người chờ vào.",
    });
  });
});
