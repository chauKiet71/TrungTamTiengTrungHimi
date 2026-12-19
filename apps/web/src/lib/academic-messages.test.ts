/**
 * [VI] Test chữ phần học vụ (G2-21): đường dẫn, lời báo lỗi, số ngày còn lại, số tiền có dấu, tóm tắt báo giá.
 * [EN] Academic copy tests (G2-21): links, failure notices, days left, signed amounts, quote summaries.
 * @req R, 10
 */
import { describe, expect, it } from "vitest";
import {
  daysLeftLabel,
  deskHref,
  moveHref,
  noticeForMoveFailure,
  noticeForRefundFailure,
  quoteSummary,
  refundSlipHref,
  resumeHref,
  signedVnd,
} from "./academic-messages";

describe("academic messages", () => {
  it("builds links", () => {
    expect(deskHref()).toBe("/quan-tri/hoc-vu");
    expect(deskHref("da-chi")).toBe("/quan-tri/hoc-vu?xong=da-chi");
    expect(moveHref("e1")).toBe("/quan-tri/hoc-vu/ghi-danh/e1");
    expect(resumeHref("r1")).toBe("/quan-tri/hoc-vu/bao-luu/r1");
    expect(refundSlipHref("h1")).toBe("/hoc-phi/phieu-hoan/h1");
  });

  it("explains failures in plain words", () => {
    expect(noticeForMoveFailure("too_long").title).toContain("tối đa");
    expect(noticeForMoveFailure("class_full").tone).toBe("warning");
    expect(noticeForMoveFailure("unavailable").tone).toBe("danger");
    expect(noticeForRefundFailure("balance_short").title).toContain("không đủ");
  });

  it("describes days left and signed amounts", () => {
    expect(daysLeftLabel(12)).toBe("Còn 12 ngày");
    expect(daysLeftLabel(0)).toBe("Hết hạn hôm nay");
    expect(daysLeftLabel(-2)).toBe("Quá hạn 2 ngày");
    expect(signedVnd(400_000)).toBe("+400.000 đ");
    expect(signedVnd(-270_000)).toBe("−270.000 đ");
    expect(signedVnd(0)).toBe("0 đ");
  });

  it("summarises a transfer quote", () => {
    const base = { newCostVnd: 600_000, useVnd: 400_000 };
    expect(quoteSummary({ ...base, topUpVnd: 200_000, toBalanceVnd: 0 })).toBe(
      "Đóng thêm 200.000 đ",
    );
    expect(quoteSummary({ ...base, topUpVnd: 0, toBalanceVnd: 350_000 })).toBe(
      "Dư 350.000 đ vào số dư",
    );
    expect(quoteSummary({ ...base, topUpVnd: 0, toBalanceVnd: 0 })).toBe(
      "Vừa đủ, không phải đóng thêm",
    );
  });
});
