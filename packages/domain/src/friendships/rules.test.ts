/**
 * [VI] Test luật kết bạn (G3-05): cặp sắp thứ tự, tuổi tròn, giới hạn tuổi GV ↔ HV, thứ tự lý do chặn, ngưỡng tuổi nhập.
 * [EN] Friendship rule tests (G3-05): ordered pairs, whole-year age, teacher ↔ minor restriction, blocker order and
 *      the threshold input.
 * @req 4N
 */
import { describe, expect, it } from "vitest";
import {
  ageOn,
  isAgeRestricted,
  orderedPair,
  parseAgeThreshold,
  requestBlocker,
  type RequestFacts,
} from "./rules";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const teacher = { kind: "TEACHER", dateOfBirth: null } as const;
const studentBorn = (iso: string) => ({ kind: "STUDENT", dateOfBirth: day(iso) }) as const;

describe("orderedPair", () => {
  it("puts the smaller id first either way", () => {
    expect(orderedPair("b", "a")).toEqual({ low: "a", high: "b" });
    expect(orderedPair("a", "b")).toEqual({ low: "a", high: "b" });
  });
});

describe("ageOn", () => {
  it("counts a birthday only once it has passed", () => {
    expect(ageOn(day("2010-06-15"), day("2026-06-14"))).toBe(15);
    expect(ageOn(day("2010-06-15"), day("2026-06-15"))).toBe(16);
    expect(ageOn(day("2010-02-28"), day("2026-12-20"))).toBe(16);
  });
});

describe("isAgeRestricted", () => {
  const today = day("2026-12-20");
  it("restricts a teacher with a student under the threshold", () => {
    expect(isAgeRestricted(teacher, studentBorn("2012-01-01"), 16, today)).toBe(true);
    expect(isAgeRestricted(studentBorn("2012-01-01"), teacher, 16, today)).toBe(true);
  });
  it("lifts by itself on the student's birthday", () => {
    expect(isAgeRestricted(teacher, studentBorn("2010-12-21"), 16, today)).toBe(true);
    expect(isAgeRestricted(teacher, studentBorn("2010-12-20"), 16, today)).toBe(false);
  });
  it("never restricts two students, even minors", () => {
    expect(isAgeRestricted(studentBorn("2014-01-01"), studentBorn("2015-01-01"), 16, today)).toBe(
      false,
    );
  });
  it("follows the owner's threshold and treats an unknown birth date as a minor", () => {
    expect(isAgeRestricted(teacher, studentBorn("2008-01-01"), 18, today)).toBe(false);
    expect(isAgeRestricted(teacher, studentBorn("2009-01-01"), 18, today)).toBe(true);
    expect(isAgeRestricted(teacher, { kind: "STUDENT", dateOfBirth: null }, 16, today)).toBe(true);
  });
});

describe("requestBlocker", () => {
  const ok: RequestFacts = {
    fromUserId: "a",
    toUserId: "b",
    from: studentBorn("2000-01-01"),
    to: teacher,
    bothActive: true,
    sharesClass: true,
    ageRestricted: false,
    blocked: false,
    alreadyFriends: false,
  };
  it("allows a teacher ↔ adult student in a shared class", () => {
    expect(requestBlocker(ok)).toBeNull();
  });
  it("refuses self, admins, teacher pairs and inactive accounts first", () => {
    expect(requestBlocker({ ...ok, toUserId: "a" })).toBe("self");
    expect(requestBlocker({ ...ok, to: null })).toBe("notMember");
    expect(requestBlocker({ ...ok, from: teacher })).toBe("teacherPair");
    expect(requestBlocker({ ...ok, bothActive: false })).toBe("inactive");
  });
  it("then blocks, friends, class and age, in that order", () => {
    expect(requestBlocker({ ...ok, blocked: true, sharesClass: false })).toBe("blocked");
    expect(requestBlocker({ ...ok, alreadyFriends: true })).toBe("alreadyFriends");
    expect(requestBlocker({ ...ok, sharesClass: false, ageRestricted: true })).toBe(
      "notSharingClass",
    );
    expect(requestBlocker({ ...ok, ageRestricted: true })).toBe("ageRestricted");
  });
});

describe("parseAgeThreshold", () => {
  it("accepts whole numbers from 10 to 25 only", () => {
    expect(parseAgeThreshold("16")).toBe(16);
    expect(parseAgeThreshold(" 18 ")).toBe(18);
    expect(parseAgeThreshold(25)).toBe(25);
    expect(parseAgeThreshold("9")).toBeNull();
    expect(parseAgeThreshold("26")).toBeNull();
    expect(parseAgeThreshold("16.5")).toBeNull();
    expect(parseAgeThreshold("")).toBeNull();
    expect(parseAgeThreshold(null)).toBeNull();
  });
});
