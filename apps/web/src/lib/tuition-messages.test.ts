/**
 * [VI] Test chữ của học phí (G2-07): đường dẫn, thẻ, ngày hạn, nhãn đợt, phần trăm, lời báo lỗi.
 * [EN] Tuition copy tests (G2-07): links, tabs, due wording, installment labels, percentages, failure notices.
 * @req I.2, I.3
 */
import { describe, expect, it } from "vitest";
import {
  chargeHref,
  dayText,
  daysUntil,
  dueText,
  installmentLabel,
  noticeForTuitionFailure,
  percentText,
  receiptHref,
  TUITION_DONE,
  tuitionHref,
  tuitionTabOf,
  type TuitionFailureReason,
} from "./tuition-messages";

describe("tuition links", () => {
  it("builds charge, receipt and tab links", () => {
    expect(chargeHref("abc")).toBe("/quan-tri/hoc-phi/abc");
    expect(chargeHref("abc", "tien-mat")).toBe("/quan-tri/hoc-phi/abc?xong=tien-mat");
    expect(receiptHref("r1")).toBe("/hoc-phi/bien-nhan/r1");
    expect(tuitionHref("open")).toBe("/quan-tri/hoc-phi");
    expect(tuitionHref("overdue", "an", 2)).toBe("/quan-tri/hoc-phi?tab=qua-han&q=an&trang=2");
  });

  it("reads tabs back, defaulting to open", () => {
    expect(tuitionTabOf("cho-duyet")).toBe("approvals");
    expect(tuitionTabOf("da-huy")).toBe("void");
    expect(tuitionTabOf(undefined)).toBe("open");
    expect(tuitionTabOf("lung-tung")).toBe("open");
  });
});

describe("due dates", () => {
  it("formats days and the gap to today", () => {
    expect(dayText("2026-12-20T00:00:00.000Z")).toBe("20/12/2026");
    expect(daysUntil("2026-12-20", "2026-12-17")).toBe(3);
    expect(dueText("2026-12-20", "2026-12-17")).toBe("Hạn 20/12/2026 · còn 3 ngày");
    expect(dueText("2026-12-20", "2026-12-20")).toBe("Hạn 20/12/2026 · hôm nay");
    expect(dueText("2026-12-15", "2026-12-20")).toBe("Hạn 15/12/2026 · quá 5 ngày");
  });

  it("labels installments and percentages", () => {
    expect(installmentLabel(2, 3)).toBe("Đợt 2/3");
    expect(installmentLabel(1, 1)).toBe("Một lần");
    expect(percentText(400_000, 3_000_000)).toBe("13,3%");
    expect(percentText(300_000, 3_000_000)).toBe("10%");
    expect(percentText(1, 0)).toBe("0%");
  });
});

describe("notices", () => {
  it("has a title for every failure and every done key", () => {
    const reasons: TuitionFailureReason[] = [
      "forbidden",
      "not_found",
      "conflict",
      "closed",
      "cash_disabled",
      "kind_invalid",
      "reason_required",
      "note_too_long",
      "has_payments",
      "pending_exists",
      "amount_invalid",
      "too_much",
      "already_paid",
      "date_invalid",
      "not_later",
      "past",
      "too_far",
      "unavailable",
    ];
    for (const reason of reasons) {
      expect(noticeForTuitionFailure(reason).title.length).toBeGreaterThan(5);
    }
    expect(Object.values(TUITION_DONE).every((text) => text.endsWith("."))).toBe(true);
  });
});
