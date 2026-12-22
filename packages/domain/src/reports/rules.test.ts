/**
 * [VI] Test luật báo cáo (G6-03): tháng gần nhất theo giờ VN (cả lúc giao thừa năm), % thay đổi, % lấp đầy, bộ lọc
 *      nhật ký từ URL (giá trị lạ về mặc định, trang bị kẹp) và rút gọn metadata.
 * [EN] Report rule tests (G6-03): latest months in Vietnam time (across a year boundary), percent change, fill percent,
 *      the log filter from the URL (odd values fall back, the page is clamped) and metadata flattening.
 * @req 3L, 3M
 */
import { describe, expect, it } from "vitest";
import {
  changePercent,
  fillPercent,
  lastMonths,
  metadataPairs,
  parseAuditFilter,
  REPORT_LIMITS,
} from "./rules";

describe("lastMonths", () => {
  it("lấy 3 tháng gần nhất theo giờ VN, cũ trước / takes the last 3 VN months, oldest first", () => {
    // [VI] 18:00 UTC ngày 31/12 đã là 1/1 năm sau ở VN. / [EN] 18:00 UTC on 31 Dec is already 1 Jan in VN.
    const months = lastMonths(new Date("2026-12-31T18:00:00Z"), 3);
    expect(months.map((row) => row.month.toISOString().slice(0, 7))).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
    ]);
    expect(months[2]?.from.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(months[2]?.to.toISOString()).toBe("2027-01-31T17:00:00.000Z");
  });

  it("số tháng âm thì rỗng / a negative count is empty", () => {
    expect(lastMonths(new Date(), -1)).toEqual([]);
  });
});

describe("changePercent và fillPercent / changePercent and fillPercent", () => {
  it("tính % và tránh chia 0 / computes percents and avoids dividing by 0", () => {
    expect(changePercent(150, 100)).toBe(50);
    expect(changePercent(50, 100)).toBe(-50);
    expect(changePercent(10, 0)).toBeNull();
    expect(fillPercent(7, 10)).toBe(70);
    expect(fillPercent(3, 0)).toBeNull();
  });
});

describe("parseAuditFilter", () => {
  it("đọc giá trị hợp lệ / reads valid values", () => {
    expect(parseAuditFilter({ days: "30", action: "payroll.", page: "3" })).toEqual({
      days: 30,
      actionPrefix: "payroll.",
      page: 3,
    });
  });

  it("giá trị lạ về mặc định, trang bị kẹp / odd values fall back and the page is clamped", () => {
    expect(parseAuditFilter({ days: "13", action: "x' OR 1=1", page: "-4" })).toEqual({
      days: 7,
      actionPrefix: null,
      page: 1,
    });
    expect(parseAuditFilter({ page: "99999" }).page).toBe(REPORT_LIMITS.auditMaxPage);
    expect(parseAuditFilter({}).page).toBe(1);
  });
});

describe("metadataPairs", () => {
  it("chỉ giữ giá trị đơn, cắt chuỗi dài / keeps scalars only and cuts long strings", () => {
    const pairs = metadataPairs({
      month: "2026-11",
      teachers: 3,
      ok: true,
      nested: { a: 1 },
      list: [1, 2],
      long: "x".repeat(100),
    });
    expect(pairs.slice(0, 3)).toEqual([
      ["month", "2026-11"],
      ["teachers", "3"],
      ["ok", "true"],
    ]);
    expect(pairs).toHaveLength(4);
    expect(pairs[3]?.[1]).toHaveLength(REPORT_LIMITS.metadataValueChars);
  });

  it("không phải object thì rỗng, tối đa 8 cặp / non-objects are empty, at most 8 pairs", () => {
    expect(metadataPairs(null)).toEqual([]);
    expect(metadataPairs([1])).toEqual([]);
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`k${String(i)}`, i]));
    expect(metadataPairs(many)).toHaveLength(REPORT_LIMITS.metadataPairs);
  });
});
