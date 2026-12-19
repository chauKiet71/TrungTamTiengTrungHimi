/**
 * [VI] Test chữ của thời khóa biểu (G2-05): giờ Việt Nam, đường dẫn trang lịch, cách viết chỗ trùng, màu từng buổi theo
 *      thứ tự ưu tiên, lời báo lỗi ô và lời báo khi thao tác không được.
 * [EN] Timetable copy tests (G2-05): Vietnam time, timetable links, clash wording, per-session tone by priority, field
 *      errors and failure notices.
 * @req 3E
 */
import { describe, expect, it } from "vitest";
import {
  clashSummary,
  describeClash,
  entryLook,
  longWhen,
  noticeForScheduleFailure,
  scheduleFieldError,
  sessionHref,
  shortWhen,
  timeRange,
  timetableHref,
  viewOfParam,
  vnClock,
  vnDay,
  type ClashLine,
} from "./schedule-messages";

const line = (over: Partial<ClashLine> = {}): ClashLine => ({
  kind: "teacher",
  startsAt: "2027-03-01T11:30:00.000Z",
  endsAt: "2027-03-01T13:00:00.000Z",
  otherClassName: "HSK3 Tối",
  otherStartsAt: "2027-03-01T12:00:00.000Z",
  otherEndsAt: "2027-03-01T13:30:00.000Z",
  ...over,
});

describe("schedule messages", () => {
  it("writes Vietnam days and times, including across midnight UTC", () => {
    expect(vnDay("2027-03-01T17:30:00.000Z")).toBe("2027-03-02");
    expect(vnClock("2027-03-01T11:30:00.000Z")).toBe("18:30");
    expect(timeRange("2027-03-01T11:30:00.000Z", "2027-03-01T13:00:00.000Z")).toBe("18:30–20:00");
    expect(shortWhen("2027-03-01T11:30:00.000Z")).toBe("T2 01/03");
    expect(longWhen("2027-03-07T03:00:00.000Z")).toBe("Chủ nhật, 07/03/2027");
  });

  it("builds timetable and session links", () => {
    expect(viewOfParam("thang")).toBe("month");
    expect(viewOfParam(undefined)).toBe("week");
    expect(timetableHref({ view: "week" })).toBe("/lich-hoc?xem=tuan");
    expect(timetableHref({ view: "month", day: "2027-03-01", classId: "c1", room: "P 1" })).toBe(
      "/lich-hoc?xem=thang&ngay=2027-03-01&lop=c1&phong=P+1",
    );
    expect(sessionHref("s1")).toBe("/lich-hoc/s1");
    expect(sessionHref("s1", "nghi")).toBe("/lich-hoc/s1?xong=nghi");
  });

  it("describes clashes and counts sessions, not lines", () => {
    expect(describeClash(line())).toBe(
      "T2 01/03 · 18:30–20:00 trùng GV với lớp “HSK3 Tối” (19:00–20:30)",
    );
    expect(describeClash(line({ kind: "room" }))).toContain("trùng phòng");
    expect(
      clashSummary([
        line(),
        line({ kind: "room" }),
        line({ startsAt: "2027-03-03T11:30:00.000Z" }),
      ]),
    ).toBe("Trùng GV 2 buổi, trùng phòng 1 buổi.");
    expect(clashSummary([])).toBe("");
  });

  it("colours sessions: cancelled, then clash, then make-up, then moved", () => {
    const base = { status: "SCHEDULED", kind: "REGULAR", moved: false, clash: null } as const;
    expect(entryLook(base)).toEqual({ tone: "brand", struck: false });
    expect(entryLook({ ...base, moved: true })).toMatchObject({ tone: "info", note: "Đã dời" });
    expect(entryLook({ ...base, kind: "MAKEUP", moved: true })).toMatchObject({
      tone: "warning",
      note: "Buổi bù",
    });
    expect(
      entryLook({ ...base, kind: "MAKEUP", clash: { teacher: true, room: true } }),
    ).toMatchObject({ tone: "danger", note: "Trùng GV và phòng" });
    expect(entryLook({ ...base, clash: { teacher: false, room: true } }).note).toBe("Trùng phòng");
    expect(entryLook({ ...base, guest: true, moved: true })).toMatchObject({
      tone: "success",
      note: "Học bù",
    });
    expect(
      entryLook({ ...base, status: "CANCELLED", clash: { teacher: true, room: false } }),
    ).toEqual({ tone: "neutral", note: "Đã nghỉ", struck: true });
  });

  it("explains field errors and failures", () => {
    expect(scheduleFieldError("reason", "too_short")).toBe("Lý do quá ngắn (ít nhất 3 ký tự).");
    expect(scheduleFieldError("date", "past")).toBe("Ngày này đã qua.");
    expect(scheduleFieldError("start", "past")).toBe("Giờ này đã qua.");
    expect(scheduleFieldError("duration", "invalid")).toContain("15 tới 480");
    expect(scheduleFieldError("room", "required")).toBe("Vui lòng nhập phòng.");
    expect(noticeForScheduleFailure({ reason: "clashes", clashes: [line()] }).body).toContain(
      "Trùng GV 1 buổi.",
    );
    expect(noticeForScheduleFailure({ reason: "forbidden" }).tone).toBe("danger");
    expect(noticeForScheduleFailure({ reason: "invalid", errors: { a: "x", b: "y" } }).title).toBe(
      "Còn 2 ô cần sửa.",
    );
  });
});
