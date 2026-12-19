/**
 * [VI] Test luật điểm danh (G2-06): kiểm danh sách gửi lên, trạng thái phiếu, điều kiện xác nhận, điểm danh trễ, tỷ lệ.
 * [EN] Attendance rule tests (G2-06): submitted sheets, sheet state, confirmation conditions, late attendance, rates.
 * @req 3F
 */
import { describe, expect, it } from "vitest";
import {
  attendanceRate,
  confirmBlocker,
  isAttendanceStatus,
  lateMinutes,
  parseMarks,
  sheetState,
  tally,
  type SessionTimes,
} from "./rules";

const at = (iso: string) => new Date(iso);
const session: SessionTimes = {
  status: "SCHEDULED",
  startsAt: at("2027-03-01T11:30:00Z"),
  endsAt: at("2027-03-01T13:00:00Z"),
};

describe("parseMarks", () => {
  const roster = ["a", "b"];

  it("accepts exactly one valid mark per student on the roster", () => {
    expect(
      parseMarks(
        [
          { studentId: "a", status: "PRESENT" },
          { studentId: "b", status: "ABSENT" },
        ],
        roster,
      ),
    ).toEqual({
      ok: true,
      marks: [
        { studentId: "a", status: "PRESENT" },
        { studentId: "b", status: "ABSENT" },
      ],
    });
  });

  it("refuses missing, unknown, duplicate students and bad marks", () => {
    expect(parseMarks([{ studentId: "a", status: "PRESENT" }], roster)).toEqual({
      ok: false,
      issue: "missing",
    });
    expect(
      parseMarks(
        [
          { studentId: "a", status: "PRESENT" },
          { studentId: "z", status: "PRESENT" },
        ],
        roster,
      ),
    ).toEqual({ ok: false, issue: "unknown" });
    expect(
      parseMarks(
        [
          { studentId: "a", status: "PRESENT" },
          { studentId: "a", status: "LATE" },
        ],
        roster,
      ),
    ).toEqual({ ok: false, issue: "duplicate" });
    expect(
      parseMarks(
        [
          { studentId: "a", status: "HERE" },
          { studentId: "b", status: "LATE" },
        ],
        roster,
      ),
    ).toEqual({ ok: false, issue: "invalid_status" });
  });

  it("accepts an empty sheet for an empty roster", () => {
    expect(parseMarks([], [])).toEqual({ ok: true, marks: [] });
  });

  it("knows the 4 marks", () => {
    expect(["PRESENT", "LATE", "EXCUSED", "ABSENT"].every(isAttendanceStatus)).toBe(true);
    expect(isAttendanceStatus("present")).toBe(false);
    expect(isAttendanceStatus(3)).toBe(false);
  });
});

describe("sheetState and confirmBlocker", () => {
  it("opens at the start time and locks once confirmed", () => {
    expect(sheetState(session, null, at("2027-03-01T11:29:00Z"))).toBe("not_started");
    expect(sheetState(session, null, at("2027-03-01T11:30:00Z"))).toBe("open");
    expect(sheetState(session, { confirmedAt: null }, at("2027-03-05T00:00:00Z"))).toBe("open");
    expect(
      sheetState(session, { confirmedAt: at("2027-03-02T00:00:00Z") }, at("2027-03-05T00:00:00Z")),
    ).toBe("confirmed");
    expect(sheetState({ ...session, status: "CANCELLED" }, null, at("2027-03-05T00:00:00Z"))).toBe(
      "cancelled",
    );
  });

  it("confirms only ended sessions with attendance", () => {
    const later = at("2027-03-01T13:00:00Z");
    expect(confirmBlocker(session, { confirmedAt: null }, at("2027-03-01T12:59:00Z"))).toBe(
      "not_ended",
    );
    expect(confirmBlocker(session, null, later)).toBe("not_taken");
    expect(confirmBlocker(session, { confirmedAt: null }, later)).toBeNull();
    expect(confirmBlocker(session, { confirmedAt: later }, later)).toBe("confirmed");
    expect(confirmBlocker({ ...session, status: "CANCELLED" }, { confirmedAt: null }, later)).toBe(
      "cancelled",
    );
  });
});

describe("lateMinutes, tally, attendanceRate", () => {
  it("flags attendance taken more than 2 hours after the end", () => {
    expect(lateMinutes(at("2027-03-01T15:00:00Z"), session.endsAt)).toBeNull();
    expect(lateMinutes(at("2027-03-01T16:00:00Z"), session.endsAt)).toBe(180);
    expect(lateMinutes(at("2027-03-01T12:00:00Z"), session.endsAt)).toBeNull();
  });

  it("counts marks and rounds the rate, excused absences count as absent", () => {
    const counts = tally(["PRESENT", "LATE", "EXCUSED", "ABSENT", "PRESENT", "PRESENT"]);
    expect(counts).toEqual({ present: 3, late: 1, excused: 1, absent: 1, total: 6 });
    expect(attendanceRate(counts)).toBe(67);
    expect(attendanceRate(tally([]))).toBeNull();
  });
});
