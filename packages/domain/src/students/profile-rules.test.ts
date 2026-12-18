/**
 * [VI] Test luật hồ sơ HV (G2-01): chuyển trạng thái, lý do bắt buộc, kiểm tra form hồ sơ và phụ huynh.
 * [EN] Student profile rule tests (G2-01): status moves, required reasons, profile and guardian form validation.
 * @req 3B
 */
import { describe, expect, it } from "vitest";
import {
  canChangeStatus,
  isEndedStatus,
  parseStudentProfile,
  STATUS_TRANSITIONS,
  STUDENT_STATUSES,
  statusNeedsReason,
  type StudentProfileInput,
} from "./profile-rules";
import { parseIsoDate } from "./rules";

const today = parseIsoDate("2026-12-19") ?? new Date(Number.NaN);
const base: StudentProfileInput = {
  fullName: "  Trần   Văn Minh ",
  dateOfBirth: "2010-05-02",
  phone: "",
  email: "",
  address: "",
  level: "",
  note: "",
};

describe("status moves", () => {
  it("never allows staying in the same status", () => {
    for (const status of STUDENT_STATUSES) expect(canChangeStatus(status, status)).toBe(false);
  });

  it("lets ended students only come back to studying", () => {
    expect(STATUS_TRANSITIONS.DROPPED).toEqual(["STUDYING"]);
    expect(STATUS_TRANSITIONS.COMPLETED).toEqual(["STUDYING"]);
    expect(canChangeStatus("RESERVED", "COMPLETED")).toBe(false);
    expect(canChangeStatus("STUDYING", "RESERVED")).toBe(true);
  });

  it("requires a reason to reserve or drop, and marks dropped/completed as ended", () => {
    expect(STUDENT_STATUSES.filter(statusNeedsReason)).toEqual(["RESERVED", "DROPPED"]);
    expect(STUDENT_STATUSES.filter(isEndedStatus)).toEqual(["DROPPED", "COMPLETED"]);
  });
});

describe("parseStudentProfile", () => {
  it("normalises the name, blanks and phone", () => {
    const result = parseStudentProfile(
      { ...base, phone: "+84 90 123 4567", email: " An@Example.COM ", level: "HSK3", note: " " },
      [],
      today,
    );
    expect(result).toMatchObject({
      ok: true,
      profile: {
        fullName: "Trần Văn Minh",
        phone: "0901234567",
        email: "an@example.com",
        address: null,
        level: "HSK3",
        note: null,
      },
    });
  });

  it("collects every field error at once", () => {
    const result = parseStudentProfile(
      {
        ...base,
        fullName: "A",
        dateOfBirth: "2030-01-01",
        phone: "123",
        email: "x@",
        level: "HSK9",
      },
      [],
      today,
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        fullName: "too_short",
        dateOfBirth: "invalid",
        phone: "invalid",
        email: "invalid",
        level: "invalid",
      },
    });
  });

  it("skips blank new guardian rows but checks partly filled ones", () => {
    const result = parseStudentProfile(
      base,
      [
        { fullName: "", relationship: "", phone: "" },
        { fullName: "Trần Thị Hoa", relationship: "", phone: "0901" },
      ],
      today,
    );
    expect(result).toEqual({
      ok: false,
      errors: { "guardians.1.relationship": "required", "guardians.1.phone": "invalid" },
    });
  });

  it("keeps edits, additions and removals of guardians", () => {
    const result = parseStudentProfile(
      base,
      [
        { id: "g1", fullName: "Trần Thị Hoa", relationship: "Mẹ", phone: "0912 345 678" },
        { id: "g2", fullName: "", relationship: "", phone: "", remove: true },
        { fullName: "Trần Văn Bình", relationship: "Bố", phone: "0987654321" },
      ],
      today,
    );
    expect(result.ok && result.guardians).toEqual([
      {
        id: "g1",
        fullName: "Trần Thị Hoa",
        relationship: "Mẹ",
        phone: "0912345678",
        remove: false,
      },
      { id: "g2", fullName: "", relationship: "", phone: "", remove: true },
      {
        id: null,
        fullName: "Trần Văn Bình",
        relationship: "Bố",
        phone: "0987654321",
        remove: false,
      },
    ]);
  });

  it("refuses more than four guardians", () => {
    const row = { fullName: "Trần Thị Hoa", relationship: "Mẹ", phone: "0912345678" };
    const result = parseStudentProfile(base, [row, row, row, row, row], today);
    expect(result).toEqual({ ok: false, errors: { guardians: "too_long" } });
  });
});
