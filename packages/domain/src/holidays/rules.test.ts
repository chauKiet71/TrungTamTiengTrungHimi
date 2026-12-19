/**
 * [VI] Test luật ngày nghỉ (mục S, G2-19): đổi âm lịch sang dương lịch khớp các năm đã biết (Tết, Giỗ Tổ, tháng nhuận),
 *      gợi ý ngày nghỉ theo năm, kiểm ô nhập, ngày làm việc kế tiếp.
 * [EN] Holiday rule tests (section S, G2-19): lunar → Gregorian matches known years (Tết, Hung Kings' day, leap
 *      months), yearly suggestions, input validation, next working day.
 * @req S
 */
import { describe, expect, it } from "vitest";
import { lunarToSolar } from "./lunar";
import {
  holidaySuggestions,
  holidayYearOf,
  nextWorkingDay,
  parseHolidayInput,
  shiftIsoDay,
} from "./rules";

describe("lunar calendar", () => {
  it("Tết Nguyên đán các năm đã biết / known Lunar New Year days", () => {
    expect(lunarToSolar(1, 1, 2023)).toBe("2023-01-22");
    expect(lunarToSolar(1, 1, 2024)).toBe("2024-02-10");
    expect(lunarToSolar(1, 1, 2025)).toBe("2025-01-29");
    expect(lunarToSolar(1, 1, 2026)).toBe("2026-02-17");
    expect(lunarToSolar(1, 1, 2027)).toBe("2027-02-06");
    expect(lunarToSolar(1, 1, 2028)).toBe("2028-01-26");
  });

  it("Giỗ Tổ 10/3 âm lịch / Hung Kings' day on lunar 10/3", () => {
    expect(lunarToSolar(10, 3, 2024)).toBe("2024-04-18");
    expect(lunarToSolar(10, 3, 2025)).toBe("2025-04-07");
    expect(lunarToSolar(10, 3, 2026)).toBe("2026-04-26");
  });

  it("tháng nhuận / leap months", () => {
    // [VI] 2023 nhuận tháng 2, 2025 nhuận tháng 6. / [EN] 2023 repeats month 2, 2025 repeats month 6.
    expect(lunarToSolar(1, 2, 2023, true)).toBe("2023-03-22");
    expect(lunarToSolar(1, 6, 2025, true)).toBe("2025-07-25");
    expect(lunarToSolar(1, 3, 2023, true)).toBeNull();
    expect(lunarToSolar(1, 6, 2026, true)).toBeNull();
  });
});

describe("holiday rules", () => {
  it("gợi ý ngày nghỉ năm 2027 / suggestions for 2027", () => {
    const days = holidaySuggestions(2027);
    expect(days.map((d) => d.day)).toEqual([
      "2027-01-01",
      "2027-02-05",
      "2027-02-06",
      "2027-02-07",
      "2027-02-08",
      "2027-04-16",
      "2027-04-30",
      "2027-05-01",
      "2027-09-02",
    ]);
    expect(days.find((d) => d.day === "2027-02-05")).toMatchObject({
      name: "Giao thừa Tết Nguyên đán",
      kind: "LUNAR",
    });
    expect(days.find((d) => d.day === "2027-04-16")?.name).toBe("Giỗ Tổ Hùng Vương");
    expect(days.filter((d) => d.kind === "FIXED")).toHaveLength(4);
  });

  it("kiểm ô nhập ngày nghỉ riêng / validates a custom day off", () => {
    expect(parseHolidayInput({ day: "2027-06-01", name: "  Nghỉ   hè  " })).toEqual({
      ok: true,
      value: { day: "2027-06-01", name: "Nghỉ hè" },
    });
    expect(parseHolidayInput({ day: "", name: "" })).toEqual({
      ok: false,
      errors: { day: "required", name: "required" },
    });
    expect(parseHolidayInput({ day: "2027-02-30", name: "A" })).toEqual({
      ok: false,
      errors: { day: "invalid", name: "too_short" },
    });
    expect(parseHolidayInput({ day: "1999-01-01", name: "x".repeat(81) })).toEqual({
      ok: false,
      errors: { day: "out_of_range", name: "too_long" },
    });
  });

  it("năm xem và ngày làm việc kế tiếp / view year and next working day", () => {
    expect(holidayYearOf("2028", 2026)).toBe(2028);
    expect(holidayYearOf("abc", 2026)).toBe(2026);
    expect(holidayYearOf("1900", 2026)).toBe(2026);
    expect(shiftIsoDay("2026-12-31", 1)).toBe("2027-01-01");
    const off = new Set(["2027-02-05", "2027-02-06", "2027-02-07", "2027-02-08"]);
    expect(nextWorkingDay("2027-02-06", off)).toBe("2027-02-09");
    expect(nextWorkingDay("2027-02-10", off)).toBe("2027-02-10");
  });
});
