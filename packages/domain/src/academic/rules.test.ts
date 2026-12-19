/**
 * [VI] Test luật học vụ (G2-20): kiểm quy định Chủ TT nhập và điều kiện xếp học bù.
 * [EN] Academic rule tests (G2-20): validating the owner's policy and make-up booking conditions.
 * @req R
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_ACADEMIC_POLICY,
  makeupBlocker,
  parseAcademicPolicy,
  seatsLeft,
  type MakeupFacts,
  needsExpiryReminder,
  reservationExpiresOn,
  reserveIssue,
  transferQuote,
} from "./rules";

const NOW = new Date("2027-03-04T03:00:00.000Z");

function facts(
  over: Partial<Omit<MakeupFacts, "target">> & { target?: Partial<MakeupFacts["target"]> } = {},
): MakeupFacts {
  const { target, ...rest } = over;
  return {
    now: NOW,
    absent: { classId: "A", courseId: "C", lessonNo: 1 },
    ownClassIds: ["A"],
    used: 0,
    limit: 2,
    ...rest,
    target: {
      classId: "B",
      courseId: "C",
      lessonNo: 1,
      status: "SCHEDULED",
      startsAt: new Date("2027-03-04T11:30:00.000Z"),
      seatsLeft: 3,
      ...target,
    },
  };
}

describe("parseAcademicPolicy", () => {
  it("accepts the defaults and numeric strings from forms", () => {
    expect(parseAcademicPolicy({ ...DEFAULT_ACADEMIC_POLICY })).toEqual({
      ok: true,
      data: DEFAULT_ACADEMIC_POLICY,
    });
    expect(
      parseAcademicPolicy({
        ...DEFAULT_ACADEMIC_POLICY,
        makeupMaxPerCourse: "4",
        cancellationFeePercent: "10",
      }),
    ).toMatchObject({ ok: true, data: { makeupMaxPerCourse: 4, cancellationFeePercent: 10 } });
  });

  it("flags blanks and out-of-range values per field", () => {
    const result = parseAcademicPolicy({
      ...DEFAULT_ACADEMIC_POLICY,
      makeupMaxPerCourse: "",
      reservationMaxMonths: 0,
      cancellationFeePercent: 101,
      reservationExpiry: "NOPE",
    });
    expect(result).toEqual({
      ok: false,
      errors: {
        makeupMaxPerCourse: "required",
        reservationMaxMonths: "range",
        cancellationFeePercent: "range",
        reservationExpiry: "range",
      },
    });
  });
});

describe("makeupBlocker", () => {
  it("allows the same lesson in another class with a seat and allowance left", () => {
    expect(makeupBlocker(facts())).toBeNull();
  });

  it("refuses the student's own classes", () => {
    expect(makeupBlocker(facts({ target: { classId: "A" } }))).toBe("same_class");
    expect(makeupBlocker(facts({ ownClassIds: ["A", "B"] }))).toBe("same_class");
  });

  it("refuses another lesson or another course", () => {
    expect(makeupBlocker(facts({ target: { lessonNo: 2 } }))).toBe("different_lesson");
    expect(makeupBlocker(facts({ target: { courseId: "D" } }))).toBe("different_lesson");
  });

  it("refuses sessions that started or were cancelled", () => {
    expect(makeupBlocker(facts({ target: { startsAt: NOW } }))).toBe("started");
    expect(makeupBlocker(facts({ target: { status: "CANCELLED" } }))).toBe("started");
  });

  it("refuses beyond N make-ups, before checking seats", () => {
    expect(makeupBlocker(facts({ used: 2, limit: 2 }))).toBe("limit");
    expect(makeupBlocker(facts({ used: 0, limit: 0 }))).toBe("limit");
    expect(makeupBlocker(facts({ used: 2, limit: 2, target: { seatsLeft: 0 } }))).toBe("limit");
  });

  it("refuses a full session", () => {
    expect(makeupBlocker(facts({ target: { seatsLeft: 0 } }))).toBe("full");
  });
});

describe("seatsLeft", () => {
  it("subtracts enrolled students and guests, never below zero", () => {
    expect(seatsLeft({ maxStudents: 10, enrolled: 7, guests: 1 })).toBe(2);
    expect(seatsLeft({ maxStudents: 2, enrolled: 2, guests: 1 })).toBe(0);
  });
});

describe("báo giá chuyển lớp / transfer quote (G2-21)", () => {
  it("lớp mới đắt hơn → đóng thêm phần thiếu", () => {
    expect(
      transferQuote({
        creditVnd: 400_000,
        newTuitionVnd: 3_000_000,
        newPlannedSessions: 30,
        newRemainingSessions: 6,
      }),
    ).toEqual({
      newSessionPriceVnd: 100_000,
      newCostVnd: 600_000,
      useVnd: 400_000,
      topUpVnd: 200_000,
      toBalanceVnd: 0,
    });
  });

  it("lớp mới rẻ hơn → chênh lệch vào số dư", () => {
    const quote = transferQuote({
      creditVnd: 1_000_000,
      newTuitionVnd: 2_000_000,
      newPlannedSessions: 20,
      newRemainingSessions: 8,
    });
    expect(quote).toMatchObject({
      newCostVnd: 800_000,
      useVnd: 800_000,
      topUpVnd: 0,
      toBalanceVnd: 200_000,
    });
  });

  it("lớp mới chưa có buổi nào → tính nguyên học phí", () => {
    const quote = transferQuote({
      creditVnd: 0,
      newTuitionVnd: 1_500_000,
      newPlannedSessions: 0,
      newRemainingSessions: 0,
    });
    expect(quote).toMatchObject({ newCostVnd: 1_500_000, topUpVnd: 1_500_000 });
  });
});

describe("bảo lưu / reservations (G2-21)", () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  it("hết hạn sau N tháng; ngày không có trong tháng đích thì lấy ngày cuối tháng", () => {
    expect(reservationExpiresOn(day("2026-12-20"), 6)).toEqual(day("2027-06-20"));
    expect(reservationExpiresOn(day("2026-08-31"), 6)).toEqual(day("2027-02-28"));
    expect(reservationExpiresOn(day("2027-08-31"), 6)).toEqual(day("2028-02-29"));
  });

  it("số tháng phải là số nguyên từ 1 đến mức tối đa", () => {
    expect(reserveIssue("3", 6)).toBeNull();
    expect(reserveIssue(" 6 ", 6)).toBeNull();
    expect(reserveIssue("7", 6)).toBe("too_long");
    expect(reserveIssue("0", 6)).toBe("months_invalid");
    expect(reserveIssue("1.5", 6)).toBe("months_invalid");
    expect(reserveIssue("", 6)).toBe("months_invalid");
  });

  it("nhắc Giáo vụ khi còn ≤ 14 ngày, mỗi bảo lưu một lần", () => {
    const today = day("2027-01-01");
    expect(needsExpiryReminder({ expiresOn: day("2027-01-15"), today, remindedAt: null })).toBe(
      true,
    );
    expect(needsExpiryReminder({ expiresOn: day("2027-01-16"), today, remindedAt: null })).toBe(
      false,
    );
    expect(needsExpiryReminder({ expiresOn: day("2027-01-10"), today, remindedAt: today })).toBe(
      false,
    );
  });
});
