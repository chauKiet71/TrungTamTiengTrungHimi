/**
 * [VI] Test luật thời khóa biểu: giờ Việt Nam, sinh buổi theo lịch tuần, trùng GV/phòng, form dời buổi và lý do nghỉ,
 *      đề xuất dạy bù, khoảng ngày của tuần/tháng.
 * [EN] Timetable rule tests: Vietnam time, planning sessions from weekly slots, teacher/room clashes, the move form and
 *      cancel reason, make-up suggestions, week/month ranges.
 * @req 3E
 */
import { describe, expect, it } from "vitest";
import {
  clashFlags,
  findClashes,
  isoWeekday,
  parseReason,
  parseSessionTime,
  planSessions,
  proposeMakeup,
  roomKeyOf,
  timetableRange,
  vnInstant,
  vnParts,
  type Booking,
} from "./rules";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const at = (iso: string) => new Date(iso);
const MON_WED = [
  { weekday: 1, startMinute: 18 * 60 + 30, durationMinutes: 90 },
  { weekday: 3, startMinute: 18 * 60 + 30, durationMinutes: 90 },
];

describe("giờ Việt Nam / Vietnam time", () => {
  it("đổi ngày + phút sang thời điểm UTC và ngược lại", () => {
    expect(vnInstant(day("2027-01-04"), 18 * 60 + 30).toISOString()).toBe(
      "2027-01-04T11:30:00.000Z",
    );
    // [VI] 01:00 sáng ngày 5 giờ VN là 18:00 UTC ngày 4. / [EN] 1 am on the 5th in VN is 6 pm UTC on the 4th.
    const parts = vnParts(at("2027-01-04T18:00:00.000Z"));
    expect(parts.day.toISOString()).toBe("2027-01-05T00:00:00.000Z");
    expect(parts.minute).toBe(60);
    expect(isoWeekday(day("2027-01-04"))).toBe(1);
    expect(isoWeekday(day("2027-01-10"))).toBe(7);
  });
});

describe("planSessions", () => {
  it("xếp bài theo thứ trong tuần và báo bài không còn chỗ", () => {
    const { planned, unplaced } = planSessions({
      slots: MON_WED,
      startsOn: day("2027-01-04"),
      endsOn: day("2027-01-13"),
      lessonNos: [1, 2, 3, 4, 5],
      notBefore: new Date(0),
    });
    expect(
      planned.map((s) => [s.lessonNo, s.startsAt.toISOString(), s.endsAt.toISOString()]),
    ).toEqual([
      [1, "2027-01-04T11:30:00.000Z", "2027-01-04T13:00:00.000Z"],
      [2, "2027-01-06T11:30:00.000Z", "2027-01-06T13:00:00.000Z"],
      [3, "2027-01-11T11:30:00.000Z", "2027-01-11T13:00:00.000Z"],
      [4, "2027-01-13T11:30:00.000Z", "2027-01-13T13:00:00.000Z"],
    ]);
    expect(unplaced).toEqual([5]);
  });

  it("bỏ qua buổi trước notBefore, xếp hai buổi cùng ngày theo giờ", () => {
    const { planned } = planSessions({
      slots: [
        { weekday: 1, startMinute: 18 * 60, durationMinutes: 60 },
        { weekday: 1, startMinute: 8 * 60, durationMinutes: 60 },
      ],
      startsOn: day("2027-01-04"),
      endsOn: day("2027-01-31"),
      lessonNos: [7, 8, 9],
      notBefore: at("2027-01-04T05:00:00.000Z"),
    });
    // [VI] 08:00 ngày 4 (01:00 UTC) đã qua nên bài 7 rơi vào 18:00. / [EN] 8 am on the 4th has passed, so lesson 7 is at 6 pm.
    expect(planned.map((s) => [s.lessonNo, s.startsAt.toISOString()])).toEqual([
      [7, "2027-01-04T11:00:00.000Z"],
      [8, "2027-01-11T01:00:00.000Z"],
      [9, "2027-01-11T11:00:00.000Z"],
    ]);
  });

  it("không có lịch tuần thì không xếp được bài nào", () => {
    const result = planSessions({
      slots: [],
      startsOn: day("2027-01-04"),
      endsOn: day("2027-02-04"),
      lessonNos: [1, 2],
      notBefore: new Date(0),
    });
    expect(result).toEqual({ planned: [], unplaced: [1, 2] });
  });
});

describe("trùng lịch / clashes", () => {
  const booking = (over: Partial<Booking> & { id: string }): Booking & { id: string } => ({
    classId: "A",
    startsAt: at("2027-01-04T11:30:00.000Z"),
    endsAt: at("2027-01-04T13:00:00.000Z"),
    teacherId: "gv1",
    roomKey: "p.201",
    ...over,
  });

  it("phòng so không dấu, không phân biệt hoa thường; online không có phòng", () => {
    expect(roomKeyOf("Phòng  201")).toBe(roomKeyOf("phong 201"));
    expect(roomKeyOf(null)).toBeNull();
    expect(roomKeyOf("   ")).toBeNull();
  });

  it("cùng GV và cùng phòng giờ chồng nhau thì báo cả hai; nối đuôi nhau thì không", () => {
    const candidate: Booking = {
      classId: "B",
      startsAt: at("2027-01-04T12:00:00.000Z"),
      endsAt: at("2027-01-04T13:30:00.000Z"),
      teacherId: "gv1",
      roomKey: "p.201",
    };
    const clashes = findClashes([candidate], [booking({ id: "s1" })]);
    expect(clashes.map((c) => [c.kind, c.other.id])).toEqual([
      ["room", "s1"],
      ["teacher", "s1"],
    ]);

    const backToBack = {
      ...candidate,
      startsAt: at("2027-01-04T13:00:00.000Z"),
      endsAt: at("2027-01-04T14:00:00.000Z"),
    };
    expect(findClashes([backToBack], [booking({ id: "s1" })])).toEqual([]);
  });

  it("khác GV, khác phòng, buổi online hoặc chính nó thì không trùng", () => {
    const one = booking({ id: "s1" });
    const others = [one];
    expect(findClashes([{ ...one, teacherId: "gv2", roomKey: "p.202" }], others)).toEqual([]);
    expect(findClashes([{ ...one, teacherId: null, roomKey: null }], others)).toEqual([]);
    expect(findClashes(others, others)).toEqual([]);
  });

  it("clashFlags đánh dấu cả hai buổi trùng nhau", () => {
    const flags = clashFlags([
      booking({ id: "s1" }),
      booking({ id: "s2", classId: "B", teacherId: "gv2" }),
      booking({ id: "s3", classId: "C", teacherId: "gv3", roomKey: "p.301" }),
    ]);
    expect(flags.get("s1")).toEqual({ teacher: false, room: true });
    expect(flags.get("s2")).toEqual({ teacher: false, room: true });
    expect(flags.has("s3")).toBe(false);
  });
});

describe("parseSessionTime", () => {
  const today = day("2026-12-19");
  const valid = { date: "2027-01-05", start: "18:30", duration: "90", room: "  Phòng   201 " };

  it("ra giờ bắt đầu/kết thúc theo giờ VN và gọn tên phòng", () => {
    const parsed = parseSessionTime(valid, { online: false, today });
    expect(parsed).toEqual({
      ok: true,
      value: {
        startsAt: at("2027-01-05T11:30:00.000Z"),
        endsAt: at("2027-01-05T13:00:00.000Z"),
        room: "Phòng 201",
        roomKey: "phong 201",
      },
    });
  });

  it("báo từng ô thiếu hoặc sai", () => {
    expect(
      parseSessionTime({ date: "", start: "", duration: "", room: "" }, { online: false, today }),
    ).toEqual({
      ok: false,
      errors: { date: "required", start: "required", duration: "required", room: "required" },
    });
    const bad = parseSessionTime(
      { date: "2026-12-18", start: "25:00", duration: "10", room: "x".repeat(61) },
      { online: false, today },
    );
    expect(bad).toEqual({
      ok: false,
      errors: { date: "past", start: "invalid", duration: "invalid", room: "too_long" },
    });
  });

  it("không quá 1 năm, không qua nửa đêm; online bỏ qua phòng", () => {
    expect(
      parseSessionTime({ ...valid, date: "2027-12-20" }, { online: false, today }),
    ).toMatchObject({
      ok: false,
      errors: { date: "invalid" },
    });
    expect(
      parseSessionTime({ ...valid, start: "23:30", duration: "60" }, { online: false, today }),
    ).toMatchObject({
      ok: false,
      errors: { duration: "invalid" },
    });
    const online = parseSessionTime({ ...valid, room: "" }, { online: true, today });
    expect(online).toMatchObject({ ok: true, value: { room: null, roomKey: null } });
  });
});

describe("parseReason", () => {
  it("bắt buộc, từ 3 tới 200 ký tự, gọn khoảng trắng", () => {
    expect(parseReason("  ")).toEqual({ ok: false, errors: { reason: "required" } });
    expect(parseReason("ốm")).toEqual({ ok: false, errors: { reason: "too_short" } });
    expect(parseReason("x".repeat(201))).toEqual({ ok: false, errors: { reason: "too_long" } });
    expect(parseReason("  GV   ốm  ")).toEqual({ ok: true, value: "GV ốm" });
  });
});

describe("proposeMakeup", () => {
  const rows: [string, "SCHEDULED" | "CANCELLED"][] = [
    ["2027-01-04T11:30:00.000Z", "SCHEDULED"],
    ["2027-01-06T11:30:00.000Z", "CANCELLED"],
    ["2027-01-11T11:30:00.000Z", "SCHEDULED"],
    ["2027-01-13T11:30:00.000Z", "SCHEDULED"],
  ];
  const sessions = rows.map(([start, status]) => ({
    kind: "REGULAR" as const,
    status,
    startsAt: at(start),
    endsAt: new Date(at(start).getTime() + 90 * 60_000),
  }));

  it("nối cuối khóa: buổi trống đầu tiên sau buổi cuối, đúng thứ và giờ quen", () => {
    expect(proposeMakeup(sessions, at("2027-01-05T00:00:00.000Z"))).toEqual({
      date: "2027-01-18",
      start: 18 * 60 + 30,
      duration: 90,
    });
  });

  it("buổi cuối bị nghỉ thì không đề xuất trùng chính giờ đó", () => {
    const lastCancelled = sessions.map((s, i) =>
      i === 3 ? { ...s, status: "CANCELLED" as const } : s,
    );
    expect(proposeMakeup(lastCancelled, at("2027-01-05T00:00:00.000Z"))?.date).toBe("2027-01-18");
  });

  it("lớp đã học xong thì đề xuất sau lúc này; không có buổi thường thì null", () => {
    expect(proposeMakeup(sessions, at("2027-01-20T00:00:00.000Z"))?.date).toBe("2027-01-20");
    expect(
      proposeMakeup(
        sessions.map((s) => ({ ...s, kind: "MAKEUP" as const })),
        new Date(),
      ),
    ).toBeNull();
  });

  it("G2-19: bỏ qua ngày nghỉ, kể cả nhiều ngày liền", () => {
    const now = at("2027-01-05T00:00:00.000Z");
    expect(proposeMakeup(sessions, now, new Set(["2027-01-18"]))?.date).toBe("2027-01-20");
    const longBreak = new Set(["2027-01-18", "2027-01-20", "2027-01-25"]);
    expect(proposeMakeup(sessions, now, longBreak)?.date).toBe("2027-01-27");
  });
});

describe("timetableRange", () => {
  const today = day("2026-12-19");

  it("tuần từ thứ Hai 0h giờ VN tới thứ Hai tuần sau", () => {
    const range = timetableRange("week", "2027-01-07", today);
    expect(range.day).toBe("2027-01-07");
    expect(range.from.toISOString()).toBe("2027-01-03T17:00:00.000Z");
    expect(range.to.toISOString()).toBe("2027-01-10T17:00:00.000Z");
  });

  it("tháng gồm 6 tuần từ thứ Hai trước ngày 1; ngày sai dạng thì lấy hôm nay", () => {
    const range = timetableRange("month", "2027-02-15", today);
    // [VI] 1/2/2027 là thứ Hai. / [EN] 1 Feb 2027 is a Monday.
    expect(range.from.toISOString()).toBe("2027-01-31T17:00:00.000Z");
    expect(range.to.toISOString()).toBe("2027-03-14T17:00:00.000Z");
    expect(timetableRange("week", "khong-phai-ngay", today).day).toBe("2026-12-19");
  });
});
