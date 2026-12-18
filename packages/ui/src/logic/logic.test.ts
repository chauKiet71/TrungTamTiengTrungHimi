/**
 * [VI] Test phần tính toán của design system: bảng, lịch, chữ.
 * [EN] Tests for the design system's computation: table, calendar, text.
 * @req 10
 */
import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  groupByDay,
  longDay,
  monthGrid,
  todayInVietnam,
  weekDays,
  weekdayIndex,
} from "./calendar";
import { compareValues, nextSort, pageWindow, paginate, sortRows } from "./table";
import { foldText, initialsOf, matchScore, rankByQuery } from "./text";

describe("table", () => {
  it("so sánh tiếng Việt và số trong chuỗi / Vietnamese order and numeric strings", () => {
    const names = ["Đức", "Anh", "Ân", "Bình", "Dũng"];
    expect([...names].sort(compareValues)).toEqual(["Anh", "Ân", "Bình", "Dũng", "Đức"]);
    expect(["HV10", "HV9", "HV100"].sort(compareValues)).toEqual(["HV9", "HV10", "HV100"]);
    expect(compareValues(2, 10)).toBeLessThan(0);
    expect(compareValues(new Date(2026, 0, 2), new Date(2026, 0, 1))).toBeGreaterThan(0);
  });

  it("ô trống xếp cuối cả khi giảm dần / empty cells last even descending", () => {
    const rows = [{ v: 2 }, { v: null }, { v: 5 }, { v: 1 }];
    const value = (row: { v: number | null }) => row.v;
    expect(sortRows(rows, { key: "v", dir: "asc" }, value).map((r) => r.v)).toEqual([
      1,
      2,
      5,
      null,
    ]);
    expect(sortRows(rows, { key: "v", dir: "desc" }, value).map((r) => r.v)).toEqual([
      5,
      2,
      1,
      null,
    ]);
    expect(sortRows(rows, undefined, value)).toEqual(rows);
    expect(sortRows(rows, undefined, value)).not.toBe(rows);
  });

  it("giữ thứ tự cũ khi bằng nhau / stable on ties", () => {
    const rows = [
      { id: "a", g: 1 },
      { id: "b", g: 0 },
      { id: "c", g: 1 },
    ];
    expect(sortRows(rows, { key: "g", dir: "desc" }, (r) => r.g).map((r) => r.id)).toEqual([
      "a",
      "c",
      "b",
    ]);
  });

  it("vòng sắp xếp tăng → giảm → bỏ / sort cycle asc → desc → none", () => {
    expect(nextSort(undefined, "name")).toEqual({ key: "name", dir: "asc" });
    expect(nextSort({ key: "name", dir: "asc" }, "name")).toEqual({ key: "name", dir: "desc" });
    expect(nextSort({ key: "name", dir: "desc" }, "name")).toBeUndefined();
    expect(nextSort({ key: "name", dir: "desc" }, "age")).toEqual({ key: "age", dir: "asc" });
  });

  it("cắt trang và kéo trang ngoài khoảng về / pages and clamps", () => {
    const rows = Array.from({ length: 23 }, (_, i) => i);
    expect(paginate(rows, 3, 10)).toEqual({ rows: [20, 21, 22], page: 3, pageCount: 3, total: 23 });
    expect(paginate(rows, 99, 10).page).toBe(3);
    expect(paginate(rows, 0, 10).page).toBe(1);
    expect(paginate([], 1, 10)).toEqual({ rows: [], page: 1, pageCount: 1, total: 0 });
  });

  it("dãy số trang rút gọn / compact page list", () => {
    expect(pageWindow(6, 20)).toEqual([1, "gap", 5, 6, 7, "gap", 20]);
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 5)).toEqual([1, 2, "gap", 5]);
    expect(pageWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("calendar", () => {
  it("thứ và tuần bắt đầu thứ Hai / weekday and Monday-first week", () => {
    expect(weekdayIndex("2026-12-18")).toBe(4); // thứ Sáu / Friday
    expect(weekdayIndex("2026-12-20")).toBe(6); // Chủ nhật / Sunday
    expect(weekDays("2026-12-20")).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
  });

  it("cộng ngày qua tháng, năm, năm nhuận / crosses months, years, leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(() => addDays("2026-02-30", 1)).toThrow();
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });

  it("lưới tháng đủ tuần, đánh dấu ngày ngoài tháng / whole-week month grid", () => {
    const grid = monthGrid("2026-12");
    expect(grid[0]?.[0]).toEqual({ day: "2026-11-30", inMonth: false });
    expect(grid[0]?.[1]).toEqual({ day: "2026-12-01", inMonth: true });
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid.flat().filter((cell) => cell.inMonth)).toHaveLength(31);
    // [VI] Tháng 2/2027 bắt đầu thứ Hai, 28 ngày: đúng 4 hàng. / [EN] Feb 2027 starts Monday, 28 days: exactly 4 rows.
    expect(monthGrid("2027-02")).toHaveLength(4);
  });

  it("nhãn ngày và gom sự kiện theo giờ / labels and grouping by start", () => {
    expect(longDay("2026-12-18")).toBe("Thứ Sáu, 18/12/2026");
    const grouped = groupByDay([
      { date: "2026-12-18", start: "18:30" },
      { date: "2026-12-18", start: "08:00" },
      { date: "2026-12-19", start: "09:00" },
    ]);
    expect(grouped.get("2026-12-18")?.map((e) => e.start)).toEqual(["08:00", "18:30"]);
  });

  it("hôm nay theo giờ Việt Nam / today in Vietnam time", () => {
    // [VI] 18:00 UTC ngày 18 là 01:00 ngày 19 ở Việt Nam. / [EN] 18:00 UTC on the 18th is 01:00 on the 19th in Vietnam.
    expect(todayInVietnam(new Date("2026-12-18T18:00:00Z"))).toBe("2026-12-19");
  });
});

describe("text", () => {
  it("bỏ dấu và chữ đ / folds accents and đ", () => {
    expect(foldText("  Đặng   Thị Lân ")).toBe("dang thi lan");
  });

  it("chấm điểm khớp / match scoring", () => {
    expect(matchScore("lan", "Trần Thị Lân")).toBe(2);
    expect(matchScore("tran", "Trần Thị Lân")).toBe(3);
    expect(matchScore("an", "Trần Thị Lân")).toBe(1);
    expect(matchScore("lan hoa", "Trần Thị Lân")).toBe(0);
    expect(matchScore("hv.an", "hv.an")).toBe(3);
    expect(matchScore("", "abc")).toBe(0);
  });

  it("xếp kết quả khớp đầu từ lên trước / ranks word-start matches first", () => {
    const items = ["Học phí", "Phòng học", "Lịch học"];
    expect(rankByQuery(items, "hoc", (s) => s)).toEqual(["Học phí", "Phòng học", "Lịch học"]);
    expect(rankByQuery(items, "phi", (s) => s)).toEqual(["Học phí"]);
    expect(rankByQuery(items, " ", (s) => s)).toEqual(items);
  });

  it("chữ cái đầu cho avatar / avatar initials", () => {
    expect(initialsOf("Nguyễn Minh Anh")).toBe("MA");
    expect(initialsOf("Chen Wei")).toBe("CW");
    expect(initialsOf("Lan")).toBe("LA");
    expect(initialsOf("陈伟")).toBe("陈伟");
    expect(initialsOf("  ")).toBe("?");
  });
});
