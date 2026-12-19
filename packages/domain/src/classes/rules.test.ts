/**
 * [VI] Test luật lớp: form lớp, buổi trùng giờ, điều kiện mở lớp, ô khóa theo trạng thái, tình trạng trong lịch sử lớp.
 * [EN] Class rule tests: the class form, overlapping slots, opening conditions, locked fields per status, history state.
 * @req 3D, Q, 3B
 */
import { describe, expect, it } from "vitest";
import {
  enrollmentState,
  formatClock,
  lockedFields,
  openBlockers,
  parseClass,
  parseClock,
  type ClassInput,
} from "./rules";

const today = new Date(Date.UTC(2026, 11, 19));
const COURSE = "0192f0c1-7a2b-7c3d-8e4f-0123456789ab";
const base: ClassInput = {
  courseId: COURSE,
  name: " HSK3   tối 2-4-6 ",
  mode: "OFFLINE",
  room: "P.201",
  startsOn: "2027-01-04",
  endsOn: "2027-04-30",
  minStudents: "5",
  maxStudents: "12",
  tuition: "4.500.000",
  note: "",
  slots: [
    { weekday: "5", start: "18:30", duration: "90" },
    { weekday: "1", start: "18:30", duration: "90" },
  ],
};

describe("parseClock / formatClock", () => {
  it("đọc và in giờ / reads and prints times", () => {
    expect(parseClock("18:30")).toBe(1110);
    expect(parseClock("7:05")).toBe(425);
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("18h30")).toBeNull();
    expect(formatClock(425)).toBe("07:05");
  });
});

describe("parseClass", () => {
  it("chuẩn hóa và sắp buổi theo thứ / normalises and sorts slots", () => {
    const result = parseClass(base, today);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe("HSK3 tối 2-4-6");
    expect(result.value.tuitionVnd).toBe(4_500_000);
    expect(result.value.slots).toEqual([
      { weekday: 1, startMinute: 1110, durationMinutes: 90 },
      { weekday: 5, startMinute: 1110, durationMinutes: 90 },
    ]);
  });

  it("online không cần phòng, bỏ phòng đã gõ / online needs no room and drops it", () => {
    const result = parseClass({ ...base, mode: "ONLINE", room: "P.201" }, today);
    expect(result.ok && result.value.room).toBeNull();
  });

  it("tại phòng mà thiếu phòng / in-room without a room", () => {
    const result = parseClass({ ...base, room: "  " }, today);
    expect(!result.ok && result.errors).toEqual({ room: "required" });
  });

  it("buổi trùng giờ cùng ngày / overlapping slots on the same day", () => {
    const result = parseClass(
      {
        ...base,
        slots: [
          { weekday: "2", start: "18:00", duration: "120" },
          { weekday: "2", start: "19:30", duration: "60" },
          { weekday: "3", start: "23:30", duration: "60" },
        ],
      },
      today,
    );
    expect(!result.ok && result.errors).toEqual({ "slots.1": "overlap", "slots.2": "invalid" });
  });

  it("không có buổi nào / no slots", () => {
    const result = parseClass({ ...base, slots: [] }, today);
    expect(!result.ok && result.errors).toEqual({ slots: "required" });
  });

  it("gom lỗi ngày, sĩ số, học phí / collects date, size and fee issues", () => {
    const result = parseClass(
      {
        ...base,
        courseId: "abc",
        startsOn: "2025-12-01",
        endsOn: "2026-11-30",
        minStudents: "15",
        maxStudents: "12",
        tuition: "4,5 triệu",
        mode: "HYBRID",
      },
      today,
    );
    expect(!result.ok && result.errors).toEqual({
      courseId: "invalid",
      mode: "invalid",
      startsOn: "invalid",
      minStudents: "invalid",
      tuition: "invalid",
    });
  });

  it("ngày kết thúc trước ngày bắt đầu / end before start", () => {
    const result = parseClass({ ...base, endsOn: "2027-01-03" }, today);
    expect(!result.ok && result.errors).toEqual({ endsOn: "invalid" });
  });
});

describe("openBlockers", () => {
  it("đủ điều kiện thì rỗng / empty when ready", () => {
    expect(
      openBlockers({
        status: "RECRUITING",
        hasActiveTeacher: true,
        enrolledCount: 5,
        minStudents: 5,
      }),
    ).toEqual([]);
  });

  it("liệt kê điều còn thiếu / lists what is missing", () => {
    expect(
      openBlockers({ status: "ACTIVE", hasActiveTeacher: false, enrolledCount: 2, minStudents: 5 }),
    ).toEqual(["not_recruiting", "need_teacher", "need_students"]);
  });
});

describe("lockedFields / enrollmentState", () => {
  it("lớp đang học khóa học phí và khóa học / active classes lock fee and course", () => {
    expect(lockedFields("RECRUITING")).toEqual([]);
    expect(lockedFields("ACTIVE")).toContain("tuitionVnd");
    expect(lockedFields("ACTIVE")).not.toContain("maxStudents");
    expect(lockedFields("ENDED")).toContain("name");
  });

  it("tình trạng trong lịch sử lớp / history state", () => {
    expect(enrollmentState({ status: "ACTIVE" }, "ACTIVE")).toBe("studying");
    expect(enrollmentState({ status: "ACTIVE" }, "ENDED")).toBe("completed");
    expect(enrollmentState({ status: "REMOVED" }, "ACTIVE")).toBe("left");
    expect(enrollmentState({ status: "ACTIVE" }, "CANCELLED")).toBe("left");
  });
});
