/**
 * [VI] Test chữ trang giao dịch ngân hàng (G2-18): đọc thẻ, dựng đường dẫn, giờ Việt Nam, cộng ngày, lời báo lỗi.
 * [EN] Tests for the bank transaction page text (G2-18): tab parsing, links, Vietnam time, day shifting, notices.
 * @req I.5, 10
 */
import { describe, expect, it } from "vitest";
import {
  BANK_PAGE,
  bankHref,
  bankTabOf,
  bankTransactionHref,
  noticeForBankFailure,
  shiftDay,
  sourceText,
  vnDateTime,
  type BankFailureReason,
} from "./bank-transaction-messages";

describe("bank transaction messages", () => {
  it("đọc thẻ và dựng đường dẫn / parses tabs and builds links", () => {
    expect(bankTabOf(undefined)).toBe("unmatched");
    expect(bankTabOf("can-xu-ly")).toBe("review");
    expect(bankTabOf("theo-ngay")).toBe("day");
    expect(bankTabOf("la")).toBe("unmatched");
    expect(bankHref("unmatched")).toBe(BANK_PAGE);
    expect(bankHref("review")).toBe(`${BANK_PAGE}?tab=can-xu-ly`);
    expect(bankHref("day", "2026-12-19")).toBe(`${BANK_PAGE}?tab=theo-ngay&ngay=2026-12-19`);
    expect(bankTransactionHref("abc", "gan")).toBe(`${BANK_PAGE}/abc?xong=gan`);
  });

  it("giờ Việt Nam và cộng ngày / Vietnam time and day shifting", () => {
    expect(vnDateTime(new Date("2026-12-19T17:05:00Z"))).toBe("00:05 20/12/2026");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(sourceText("WEBHOOK", true)).toBe("Giáo vụ gán tay");
    expect(sourceText("RECONCILE", false)).toBe("Đối soát bù");
  });

  it("mọi lý do lỗi đều có lời báo / every failure has a notice", () => {
    const reasons: BankFailureReason[] = [
      "forbidden",
      "not_found",
      "state",
      "closed",
      "other_student",
      "note_required",
      "unavailable",
    ];
    for (const reason of reasons) {
      expect(noticeForBankFailure(reason).title.length).toBeGreaterThan(5);
    }
  });
});
