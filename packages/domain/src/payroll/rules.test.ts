/**
 * [VI] Test tính lương (G6-02): tháng theo giờ VN, mức lương theo ngày dạy (đổi giữa tháng), tiền theo giờ và theo
 *      buổi, buổi chưa có đơn giá, buổi không có GV, khi nào chốt được.
 * [EN] Payroll calculation tests (G6-02): Vietnam-time months, the rate in force on the teaching day (changing mid
 *      month), hourly and per-session pay, unpriced sessions, sessions without a teacher, when a month may close.
 * @req 3J
 */
import { describe, expect, it } from "vitest";
import {
  canCloseMonth,
  computePayroll,
  monthKey,
  monthOf,
  monthRange,
  parseMonth,
  rateOn,
  sessionPay,
  shiftMonth,
  type PaySession,
  type RateEntry,
} from "./rules";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const A = "teacher-a";
const B = "teacher-b";

/** [VI] Một buổi 18:30 giờ VN dài `minutes` phút. / [EN] A 18:30 Vietnam-time session lasting `minutes`. */
function session(id: string, teacherId: string | null, vnDay: string, minutes = 90): PaySession {
  const startsAt = new Date(`${vnDay}T11:30:00Z`);
  return {
    sessionId: id,
    classId: "class-1",
    teacherId,
    startsAt,
    endsAt: new Date(startsAt.getTime() + minutes * 60_000),
  };
}

describe("months", () => {
  it("parses, formats and shifts months", () => {
    expect(parseMonth("2026-12")).toEqual(day("2026-12-01"));
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth(undefined)).toBeNull();
    expect(monthKey(day("2027-01-01"))).toBe("2027-01");
    expect(shiftMonth(day("2026-12-01"), 1)).toEqual(day("2027-01-01"));
    expect(shiftMonth(day("2026-01-01"), -1)).toEqual(day("2025-12-01"));
  });

  it("uses Vietnam time for month edges", () => {
    // [VI] 17:30 UTC ngày 31/12 là 00:30 ngày 1/1 giờ VN. / [EN] 17:30 UTC on 31 Dec is 00:30 on 1 Jan in Vietnam.
    expect(monthOf(new Date("2026-12-31T17:30:00Z"))).toEqual(day("2027-01-01"));
    expect(monthRange(day("2026-12-01"))).toEqual({
      from: new Date("2026-11-30T17:00:00Z"),
      to: new Date("2026-12-31T17:00:00Z"),
    });
  });

  it("closes only once the month is over", () => {
    const december = day("2026-12-01");
    expect(canCloseMonth(december, new Date("2026-12-31T16:59:59Z"))).toBe(false);
    expect(canCloseMonth(december, new Date("2026-12-31T17:00:00Z"))).toBe(true);
  });
});

describe("rates and pay", () => {
  const history: RateEntry[] = [
    { unit: "HOUR", amountVnd: 240_000, effectiveFrom: day("2027-03-15") },
    { unit: "HOUR", amountVnd: 200_000, effectiveFrom: day("2027-01-01") },
  ];

  it("picks the latest rate on or before the day", () => {
    expect(rateOn(history, day("2027-03-14"))?.amountVnd).toBe(200_000);
    expect(rateOn(history, day("2027-03-15"))?.amountVnd).toBe(240_000);
    expect(rateOn(history, day("2026-12-31"))).toBeNull();
  });

  it("pays hourly by the minute and per session flat", () => {
    expect(sessionPay(90, { unit: "HOUR", amountVnd: 200_000 })).toBe(300_000);
    expect(sessionPay(50, { unit: "HOUR", amountVnd: 100_000 })).toBe(83_333);
    expect(sessionPay(120, { unit: "SESSION", amountVnd: 350_000 })).toBe(350_000);
  });

  it("totals confirmed sessions per teacher, flagging unpriced ones", () => {
    const result = computePayroll(
      [
        session("s2", A, "2027-03-17"),
        session("s1", A, "2027-03-03"),
        session("s3", B, "2027-03-05", 60),
        session("s4", null, "2027-03-06"),
      ],
      new Map([[A, history]]),
    );
    expect(result.totalVnd).toBe(660_000);
    expect(result.lines).toHaveLength(2);
    const a = result.lines.find((line) => line.teacherId === A);
    expect(a).toMatchObject({ sessions: 2, minutes: 180, unpriced: 0, amountVnd: 660_000 });
    expect(a?.items.map((item) => item.sessionId)).toEqual(["s1", "s2"]);
    expect(a?.items.map((item) => item.rateVnd)).toEqual([200_000, 240_000]);
    expect(result.lines.find((line) => line.teacherId === B)).toMatchObject({
      sessions: 1,
      minutes: 60,
      unpriced: 1,
      amountVnd: 0,
    });
  });
});
