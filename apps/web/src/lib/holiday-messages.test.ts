/**
 * [VI] Test chữ và hàm thuần của trang "Ngày nghỉ" (G2-19). / [EN] Tests for the "Days off" page copy and helpers.
 * @req S, 10
 */
import { describe, expect, it } from "vitest";
import {
  daysUntilLabel,
  holidayDayLabel,
  holidayFieldError,
  holidaysHref,
  impactSummary,
  noticeForHolidayFailure,
  yearOfParam,
} from "./holiday-messages";

describe("holiday messages", () => {
  it("builds year links with an optional notice", () => {
    expect(holidaysHref(2027)).toBe("/quan-tri/ngay-nghi?nam=2027");
    expect(holidaysHref(2027, "them")).toBe("/quan-tri/ngay-nghi?nam=2027&xong=them");
  });

  it("formats days with the weekday and counts days left", () => {
    expect(holidayDayLabel("2027-03-08")).toBe("Thứ Hai, 08/03/2027");
    expect(holidayDayLabel("2027-02-07")).toBe("Chủ nhật, 07/02/2027");
    expect(daysUntilLabel("2027-03-08", "2027-03-08")).toBe("Hôm nay");
    expect(daysUntilLabel("2027-03-09", "2027-03-08")).toBe("Ngày mai");
    expect(daysUntilLabel("2027-03-20", "2027-03-08")).toBe("Còn 12 ngày");
    expect(daysUntilLabel("2027-03-01", "2027-03-08")).toBe("Đã qua");
  });

  it("keeps the year param within last year .. five years ahead", () => {
    expect(yearOfParam("2027", 2026)).toBe(2027);
    expect(yearOfParam("2025", 2026)).toBe(2025);
    expect(yearOfParam("2024", 2026)).toBe(2026);
    expect(yearOfParam("abc", 2026)).toBe(2026);
    expect(yearOfParam(undefined, 2026)).toBe(2026);
  });

  it("explains field errors and failures in plain Vietnamese", () => {
    expect(holidayFieldError("day", "required")).toBe("Chọn ngày nghỉ.");
    expect(holidayFieldError("name", "too_short")).toBe("Tên cần ít nhất 2 ký tự.");
    expect(noticeForHolidayFailure("exists").title).toBe("Ngày này đã là ngày nghỉ.");
    expect(noticeForHolidayFailure("forbidden").tone).toBe("danger");
    expect(impactSummary(0)).toContain("Không có buổi học");
    expect(impactSummary(3)).toBe("3 buổi học rơi vào ngày nghỉ, cần dời.");
  });
});
