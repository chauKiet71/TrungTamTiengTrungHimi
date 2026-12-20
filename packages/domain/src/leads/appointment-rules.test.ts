/**
 * [VI] Test luật lịch hẹn tuyển sinh (G2B-02). / [EN] Tests for the enrolment appointment rules (G2B-02).
 * @req Q
 */
import { describe, expect, it } from "vitest";
import {
  parseAppointmentInput,
  reminderText,
  statusAfterBooking,
  vnInstant,
  type AppointmentInput,
} from "./appointment-rules";

const NOW = new Date("2026-12-20T03:00:00Z"); // 10:00 giờ VN / Vietnam time
const ASSIGNEE = "0193f0b0-7a6c-7cc0-9f00-000000000001";
const base: AppointmentInput = {
  kind: "CALLBACK",
  day: "2026-12-20",
  time: "14:30",
  note: "",
  assigneeId: ASSIGNEE,
};

describe("vnInstant", () => {
  it("reads a Vietnam-time date and time", () => {
    expect(vnInstant("2026-12-20", "14:30")?.toISOString()).toBe("2026-12-20T07:30:00.000Z");
    expect(vnInstant("2026-12-21", "00:15")?.toISOString()).toBe("2026-12-20T17:15:00.000Z");
  });

  it("rejects impossible dates and times", () => {
    expect(vnInstant("2026-02-31", "09:00")).toBeNull();
    expect(vnInstant("2026-12-20", "24:00")).toBeNull();
    expect(vnInstant("20/12/2026", "09:00")).toBeNull();
  });
});

describe("parseAppointmentInput", () => {
  it("accepts a later time today and trims the note", () => {
    const parsed = parseAppointmentInput({ ...base, note: "  hỏi lịch tối  " }, NOW);
    expect(parsed).toEqual({
      ok: true,
      value: {
        kind: "CALLBACK",
        at: new Date("2026-12-20T07:30:00Z"),
        note: "hỏi lịch tối",
        assigneeId: ASSIGNEE,
      },
    });
  });

  it("allows a few minutes in the past but not more", () => {
    expect(parseAppointmentInput({ ...base, time: "09:57" }, NOW).ok).toBe(true);
    expect(parseAppointmentInput({ ...base, time: "09:50" }, NOW)).toEqual({
      ok: false,
      errors: { day: "past" },
    });
  });

  it("refuses times beyond 180 days", () => {
    expect(parseAppointmentInput({ ...base, day: "2027-07-01" }, NOW)).toEqual({
      ok: false,
      errors: { day: "too_far" },
    });
  });

  it("reports each bad field", () => {
    const parsed = parseAppointmentInput(
      { kind: "VISIT", day: "", time: "", note: "x".repeat(301), assigneeId: "nope" },
      NOW,
    );
    expect(parsed).toEqual({
      ok: false,
      errors: {
        kind: "invalid",
        day: "required",
        time: "required",
        note: "too_long",
        assigneeId: "invalid",
      },
    });
    expect(parseAppointmentInput({ ...base, time: "25:00" }, NOW)).toEqual({
      ok: false,
      errors: { time: "invalid" },
    });
  });
});

describe("statusAfterBooking", () => {
  it("moves early leads to scheduled for tests and trials only", () => {
    expect(statusAfterBooking("NEW", "TRIAL_LESSON")).toBe("SCHEDULED");
    expect(statusAfterBooking("CONTACTED", "PLACEMENT_TEST")).toBe("SCHEDULED");
    expect(statusAfterBooking("NEW", "CALLBACK")).toBeNull();
    expect(statusAfterBooking("TRIED", "TRIAL_LESSON")).toBeNull();
    expect(statusAfterBooking("LOST", "PLACEMENT_TEST")).toBeNull();
  });
});

describe("reminderText", () => {
  it("names only the lead code and time", () => {
    expect(reminderText("CALLBACK", "TS-000012", "14:30")).toEqual({
      title: "Đến giờ gọi lại lead TS-000012",
      body: "Hẹn lúc 14:30. Mở lead để xem nhu cầu và ghi kết quả.",
    });
    expect(reminderText("TRIAL_LESSON", "TS-000012", "18:00").title).toBe(
      "Đến giờ học thử: lead TS-000012",
    );
  });
});
