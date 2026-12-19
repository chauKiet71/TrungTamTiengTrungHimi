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
