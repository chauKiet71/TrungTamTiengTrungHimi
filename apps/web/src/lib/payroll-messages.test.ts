/**
 * [VI] Test chữ của lương GV (G6-02): đường dẫn, tên tháng, thời lượng, lời báo đủ mọi lý do.
 * [EN] Payroll copy tests (G6-02): links, month names, durations, a notice for every reason.
 * @req 3J
 */
import { describe, expect, it } from "vitest";
import {
  durationText,
  monthLabel,
  noticeForPayrollFailure,
  PAYROLL_PAGE,
  payrollHref,
  type PayrollFailureReason,
} from "./payroll-messages";

describe("payroll messages", () => {
  it("builds links and labels", () => {
    expect(payrollHref(PAYROLL_PAGE, "2026-12")).toBe("/quan-tri/luong?thang=2026-12");
    expect(payrollHref(PAYROLL_PAGE, "2026-12", "t1")).toBe("/quan-tri/luong?thang=2026-12&gv=t1");
    expect(monthLabel(new Date(Date.UTC(2026, 11, 1)))).toBe("Tháng 12/2026");
    expect(durationText(1650)).toBe("27 giờ 30 phút");
    expect(durationText(45)).toBe("45 phút");
    expect(durationText(180)).toBe("3 giờ");
  });

  it("has a notice for every failure", () => {
    const reasons: PayrollFailureReason[] = [
      "forbidden",
      "not_over",
      "already_closed",
      "not_closed",
      "unavailable",
    ];
    for (const reason of reasons) {
      expect(noticeForPayrollFailure(reason).title.length).toBeGreaterThan(5);
    }
  });
});
