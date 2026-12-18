/**
 * [VI] Test định dạng ngày và chuẩn hóa chữ để tìm không dấu (G2-01).
 * [EN] Tests for date formats and accent-free search normalisation (G2-01).
 * @req 10
 */
import { describe, expect, it } from "vitest";
import { formatCalendarDate, formatVnTimestamp } from "./date";
import { toSearchText } from "./text";

describe("dates", () => {
  it("formats calendar dates in UTC so the day never shifts", () => {
    expect(formatCalendarDate(new Date("2010-05-02T00:00:00Z"))).toBe("02/05/2010");
  });

  it("formats timestamps in Vietnam time, across midnight", () => {
    expect(formatVnTimestamp(new Date("2026-12-18T17:05:00Z"))).toBe("19/12/2026 00:05");
  });
});

describe("toSearchText", () => {
  it("drops accents, đ, case and extra spaces", () => {
    expect(toSearchText("  Chủ   Trung TÂM ")).toBe("chu trung tam");
    expect(toSearchText("Đỗ Quang Huy")).toBe("do quang huy");
  });

  it("matches what the database trigger stores for decomposed input", () => {
    expect(toSearchText("Nguye\u0302\u0303n")).toBe("nguyen");
  });
});
