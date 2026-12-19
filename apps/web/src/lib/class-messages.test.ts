/**
 * [VI] Test chữ của màn hình lớp học (G2-03): viết lịch học gom theo giờ, lời báo lỗi ô (kể cả từng buổi và ô bị
 *      khóa), lời báo khi chưa mở lớp được nêu đúng điều còn thiếu.
 * [EN] Tests for the class screen copy (G2-03): schedules grouped by time, field errors (single slots and locked
 *      fields included), and the "cannot open yet" notice naming exactly what is missing.
 * @req 3D, Q
 */
import { describe, expect, it } from "vitest";
import {
  classFieldError,
  clock,
  formatSchedule,
  formatSlot,
  noticeForClassFailure,
  OPEN_BLOCKER,
  type ClassFailure,
} from "./class-messages";

describe("class messages", () => {
  it("writes clock times and slots", () => {
    expect(clock(0)).toBe("00:00");
    expect(clock(1110)).toBe("18:30");
    expect(formatSlot({ weekday: 7, startMinute: 480, durationMinutes: 120 })).toBe(
      "CN 08:00–10:00",
    );
  });

  it("groups weekdays that share a time, Monday first", () => {
    expect(
      formatSchedule([
        { weekday: 5, startMinute: 1110, durationMinutes: 90 },
        { weekday: 1, startMinute: 1110, durationMinutes: 90 },
        { weekday: 3, startMinute: 1110, durationMinutes: 90 },
      ]),
    ).toBe("T2, T4, T6 · 18:30–20:00");
    expect(
      formatSchedule([
        { weekday: 6, startMinute: 480, durationMinutes: 120 },
        { weekday: 2, startMinute: 1110, durationMinutes: 90 },
      ]),
    ).toBe("T3 · 18:30–20:00; T7 · 08:00–10:00");
    expect(formatSchedule([])).toBe("Chưa có lịch");
  });

  it("explains field errors, single slots and locked fields", () => {
    expect(classFieldError("room", "required")).toContain("phòng học");
    expect(classFieldError("slots.1", "overlap")).toContain("trùng giờ");
    expect(classFieldError("slots.0", "invalid")).toContain("15–480 phút");
    expect(classFieldError("tuition", "locked")).toBe("Học phí không đổi được khi lớp đang học.");
    expect(classFieldError("maxStudents", "below_enrolled")).toContain("số HV đang học");
    expect(classFieldError("unknown", "invalid")).toBe("Ô này chưa đúng.");
  });

  it("names every missing condition when a class cannot open", () => {
    const notice = noticeForClassFailure({
      reason: "blocked",
      blockers: ["need_teacher", "need_students"],
    });
    expect(notice.title).toBe("Chưa mở lớp được.");
    expect(notice.body).toContain(OPEN_BLOCKER.need_teacher);
    expect(notice.body).toContain(OPEN_BLOCKER.need_students);
  });

  it("has a notice for every failure reason", () => {
    const reasons: ClassFailure[] = [
      { reason: "invalid", errors: { name: "required", room: "required" } },
      { reason: "blocked", blockers: ["not_recruiting"] },
      ...(
        [
          "forbidden",
          "not_found",
          "conflict",
          "code_taken",
          "has_students",
          "class_closed",
          "class_full",
          "already_enrolled",
          "student_not_studying",
          "no_account",
          "teacher_unavailable",
          "teacher_required",
          "invalid_reason",
          "unavailable",
        ] as const
      ).map((reason) => ({ reason })),
    ];
    for (const failure of reasons) {
      expect(noticeForClassFailure(failure).title.length).toBeGreaterThan(5);
    }
    expect(noticeForClassFailure(reasons[0] as ClassFailure).title).toBe("Còn 2 ô cần sửa.");
  });
});
