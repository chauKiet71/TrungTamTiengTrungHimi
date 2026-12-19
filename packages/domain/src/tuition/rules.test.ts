/**
 * [VI] Test luật học phí với số cụ thể (G2-07): chia đợt, ngày bắt đầu tính phí, trạng thái đợt, mức giảm của Giáo vụ,
 *      trải giảm giá, tiền mặt, gia hạn, số biên nhận, đọc số tiền bằng chữ. G2-12: form cài đặt, tài khoản ngân hàng.
 * [EN] Tuition rule tests with concrete numbers (G2-07): splitting, billing start, installment states, the staff
 *      discount limit, discount spreading, cash, extensions, receipt numbers and amounts in words. G2-12: the settings
 *      form and the bank account.
 * @req I.1, I.2, I.3
 */
import { describe, expect, it } from "vitest";
import {
  accountTail,
  normalizeAccountName,
  parseBankAccount,
  parseSettings,
  type SettingsInput,
} from "./settings-rules";
import {
  billingStart,
  chargeState,
  extensionIssue,
  installmentPlan,
  installmentState,
  paymentIssue,
  receiptCode,
  splitAmount,
  spreadDiscount,
  vndInWords,
  withinStaffLimit,
  refundCode,
  refundSuggestion,
  sessionCounts,
  settlementOf,
} from "./rules";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

describe("splitAmount / installmentPlan", () => {
  it("chia tròn nghìn, phần lẻ vào đợt 1", () => {
    expect(splitAmount(7_200_000, 3)).toEqual([2_400_000, 2_400_000, 2_400_000]);
    expect(splitAmount(7_250_500, 3)).toEqual([2_418_500, 2_416_000, 2_416_000]);
    expect(splitAmount(4_500_000, 1)).toEqual([4_500_000]);
    expect(splitAmount(1_500, 3)).toEqual([1_500]);
  });

  it("hạn đợt 1 = ngày bắt đầu + 7, các đợt sau cách 30 ngày", () => {
    const plan = installmentPlan(6_000_000, day("2026-12-01"), {
      installmentCount: 2,
      firstDueDays: 7,
      installmentGapDays: 30,
    });
    expect(plan.map((row) => [row.seq, row.amountVnd, iso(row.dueOn)])).toEqual([
      [1, 3_000_000, "2026-12-08"],
      [2, 3_000_000, "2027-01-07"],
    ]);
  });

  it("tính phí từ ngày mở lớp, HV vào sau thì từ ngày vào lớp", () => {
    expect(iso(billingStart(day("2026-12-01"), day("2026-11-20")))).toBe("2026-12-01");
    expect(iso(billingStart(day("2026-12-01"), day("2026-12-10")))).toBe("2026-12-10");
    expect(iso(billingStart(null, day("2026-12-10")))).toBe("2026-12-10");
  });
});

describe("installmentState / chargeState", () => {
  const today = day("2026-12-19");
  it("đủ, thiếu, quá hạn, chờ đóng", () => {
    expect(
      installmentState({ amountVnd: 100, paidVnd: 100, dueOn: day("2026-12-01") }, today),
    ).toBe("paid");
    expect(installmentState({ amountVnd: 100, paidVnd: 40, dueOn: day("2026-12-18") }, today)).toBe(
      "overdue",
    );
    expect(installmentState({ amountVnd: 100, paidVnd: 40, dueOn: day("2026-12-19") }, today)).toBe(
      "partial",
    );
    expect(installmentState({ amountVnd: 100, paidVnd: 0, dueOn: day("2026-12-20") }, today)).toBe(
      "due",
    );
  });

  it("khoản thu quá hạn khi có một đợt quá hạn", () => {
    const rows = [
      { amountVnd: 100, paidVnd: 100, dueOn: day("2026-11-01") },
      { amountVnd: 100, paidVnd: 0, dueOn: day("2026-12-10") },
    ];
    expect(chargeState({ status: "OPEN" }, rows, today)).toBe("overdue");
    expect(chargeState({ status: "OPEN" }, rows.slice(0, 1), today)).toBe("open");
    expect(chargeState({ status: "VOID" }, rows, today)).toBe("void");
    expect(chargeState({ status: "PAID" }, rows, today)).toBe("paid");
  });
});

describe("giảm giá / discounts", () => {
  it("Giáo vụ giảm tối đa 10% giá gốc, tính cả lần giảm trước", () => {
    const base = { listPriceVnd: 4_500_000, maxPercent: 10 };
    expect(withinStaffLimit({ ...base, discountVnd: 0, addVnd: 450_000 })).toBe(true);
    expect(withinStaffLimit({ ...base, discountVnd: 0, addVnd: 451_000 })).toBe(false);
    expect(withinStaffLimit({ ...base, discountVnd: 300_000, addVnd: 200_000 })).toBe(false);
  });

  it("trải từ đợt cuối ngược lên, không đụng phần đã đóng", () => {
    const rows = [
      { id: "a", seq: 1, amountVnd: 2_400_000, paidVnd: 2_400_000 },
      { id: "b", seq: 2, amountVnd: 2_400_000, paidVnd: 1_000_000 },
      { id: "c", seq: 3, amountVnd: 2_400_000, paidVnd: 0 },
    ];
    expect([...(spreadDiscount(rows, 500_000) ?? [])]).toEqual([["c", 1_900_000]]);
    expect([...(spreadDiscount(rows, 3_000_000) ?? [])]).toEqual([
      ["c", 0],
      ["b", 1_800_000],
    ]);
    expect(spreadDiscount(rows, 3_800_001)).toBeNull();
    expect(spreadDiscount(rows, 0)).toBeNull();
  });
});

describe("tiền mặt, gia hạn / cash, extensions", () => {
  it("không đóng quá phần còn thiếu", () => {
    const row = { amountVnd: 2_400_000, paidVnd: 400_000 };
    expect(paymentIssue(row, 2_000_000)).toBeNull();
    expect(paymentIssue(row, 2_000_001)).toBe("too_much");
    expect(paymentIssue(row, 0)).toBe("amount_invalid");
    expect(paymentIssue(row, null)).toBe("amount_invalid");
    expect(paymentIssue({ amountVnd: 1, paidVnd: 1 }, 1)).toBe("already_paid");
  });

  it("hạn mới phải sau hạn cũ, không trong quá khứ, không quá 180 ngày", () => {
    const today = day("2026-12-19");
    const row = { amountVnd: 100, paidVnd: 0, dueOn: day("2026-12-10") };
    expect(extensionIssue(row, day("2026-12-31"), today)).toBeNull();
    expect(extensionIssue(row, day("2026-12-10"), today)).toBe("not_later");
    expect(extensionIssue(row, day("2026-12-15"), today)).toBe("past");
    expect(extensionIssue(row, day("2027-06-18"), today)).toBe("too_far");
    expect(extensionIssue(row, null, today)).toBe("date_invalid");
    expect(extensionIssue({ ...row, paidVnd: 100 }, day("2026-12-31"), today)).toBe("already_paid");
  });
});

describe("biên nhận / receipts", () => {
  it("số biên nhận 6 chữ số", () => {
    expect(receiptCode(12)).toBe("BN-000012");
    expect(receiptCode(1_234_567)).toBe("BN-1234567");
  });

  it("đọc số tiền bằng chữ", () => {
    expect(vndInWords(2_400_000)).toBe("Hai triệu bốn trăm nghìn đồng");
    expect(vndInWords(2_250_000)).toBe("Hai triệu hai trăm năm mươi nghìn đồng");
    expect(vndInWords(1_005_000)).toBe("Một triệu không trăm linh năm nghìn đồng");
    expect(vndInWords(15_000)).toBe("Mười lăm nghìn đồng");
    expect(vndInWords(21_000_000)).toBe("Hai mươi mốt triệu đồng");
    expect(vndInWords(105)).toBe("Một trăm linh năm đồng");
    expect(vndInWords(1_000_000_000)).toBe("Một tỷ đồng");
    expect(vndInWords(0)).toBe("Không đồng");
  });
});

describe("settings form (G2-12)", () => {
  const good: SettingsInput = {
    installmentCount: "2",
    firstDueDays: "7",
    installmentGapDays: "30",
    staffDiscountMaxPercent: "10",
    payOncePercent: "5",
    siblingPercent: "0",
    returningPercent: "0",
    reminderDaysBefore: "3",
    reminderHour: "8",
    cashEnabled: true,
    onlineEnabled: false,
    shiftDueOnHolidays: true,
  };

  it("accepts sane values and keeps the toggles", () => {
    expect(parseSettings(good)).toEqual({
      ok: true,
      value: {
        installmentCount: 2,
        firstDueDays: 7,
        installmentGapDays: 30,
        staffDiscountMaxPercent: 10,
        payOncePercent: 5,
        siblingPercent: 0,
        returningPercent: 0,
        reminderDaysBefore: 3,
        reminderHour: 8,
        cashEnabled: true,
        onlineEnabled: false,
        shiftDueOnHolidays: true,
      },
    });
    // [VI] G2-19: bỏ tick thì tắt lùi hạn. / [EN] G2-19: unticked turns due-date shifting off.
    expect(parseSettings({ ...good, shiftDueOnHolidays: false })).toMatchObject({
      ok: true,
      value: { shiftDueOnHolidays: false },
    });
  });

  it("reports blanks, non-numbers, out-of-range values and no payment method", () => {
    expect(
      parseSettings({
        ...good,
        installmentCount: "",
        firstDueDays: "7.5",
        installmentGapDays: "3",
        reminderDaysBefore: "31",
        cashEnabled: false,
      }),
    ).toEqual({
      ok: false,
      errors: {
        installmentCount: "required",
        firstDueDays: "invalid",
        installmentGapDays: "out_of_range",
        reminderDaysBefore: "out_of_range",
        methods: "no_method",
      },
    });
  });
});

describe("bank account (G2-12)", () => {
  it("normalises the holder name like banks print it", () => {
    expect(normalizeAccountName("  Đặng   Thị Ngọc Hoa ")).toBe("DANG THI NGOC HOA");
  });

  it("strips spaces and dots from the number and checks the bank", () => {
    expect(
      parseBankAccount({ bankBin: "970436", accountNumber: "0123.456 789", accountName: "le an" }),
    ).toEqual({
      ok: true,
      value: { bankBin: "970436", accountNumber: "0123456789", accountName: "LE AN" },
    });
    expect(
      parseBankAccount({ bankBin: "123456", accountNumber: "12345", accountName: "An 2" }),
    ).toEqual({
      ok: false,
      errors: { bankBin: "invalid", accountNumber: "invalid", accountName: "invalid" },
    });
  });

  it("shows only the last 4 digits", () => {
    expect(accountTail("0123456789")).toBe("6789");
  });
});

describe("tất toán khi rời lớp / settlement (G2-21)", () => {
  it("đã đóng một nửa, đã học 8/24 buổi → dư 400.000đ vào số dư, khoản thu còn đúng số đã đóng", () => {
    expect(
      settlementOf({
        amountVnd: 2_400_000,
        paidVnd: 1_200_000,
        plannedSessions: 24,
        usedSessions: 8,
      }),
    ).toEqual({
      sessionPriceVnd: 100_000,
      consumedVnd: 800_000,
      creditVnd: 400_000,
      owedVnd: 0,
      reduceVnd: 1_200_000,
      sessionsRemaining: 16,
    });
  });

  it("đóng ít hơn phần đã học → còn nợ, không có tiền dư", () => {
    const result = settlementOf({
      amountVnd: 2_400_000,
      paidVnd: 500_000,
      plannedSessions: 24,
      usedSessions: 8,
    });
    expect(result.creditVnd).toBe(0);
    expect(result.owedVnd).toBe(300_000);
    expect(result.reduceVnd).toBe(1_600_000);
  });

  it("chưa học buổi nào, chưa đóng → giảm hết", () => {
    const result = settlementOf({
      amountVnd: 1_000_000,
      paidVnd: 0,
      plannedSessions: 10,
      usedSessions: 0,
    });
    expect(result).toMatchObject({
      consumedVnd: 0,
      creditVnd: 0,
      reduceVnd: 1_000_000,
      sessionsRemaining: 10,
    });
  });

  it("đã đóng đủ, học hết → không dư, không giảm", () => {
    const result = settlementOf({
      amountVnd: 900_000,
      paidVnd: 900_000,
      plannedSessions: 9,
      usedSessions: 9,
    });
    expect(result).toMatchObject({ creditVnd: 0, owedVnd: 0, reduceVnd: 0, sessionsRemaining: 0 });
  });

  it("lớp chưa có buổi nào → đơn giá 0, mọi tiền đã đóng là chưa dùng", () => {
    const result = settlementOf({
      amountVnd: 600_000,
      paidVnd: 200_000,
      plannedSessions: 0,
      usedSessions: 0,
    });
    expect(result).toMatchObject({ sessionPriceVnd: 0, creditVnd: 200_000, reduceVnd: 400_000 });
  });

  it("đơn giá làm tròn đồng và phần đã dùng không vượt số phải đóng", () => {
    const result = settlementOf({
      amountVnd: 1_000_000,
      paidVnd: 1_000_000,
      plannedSessions: 3,
      usedSessions: 3,
    });
    expect(result.sessionPriceVnd).toBe(333_333);
    expect(result.consumedVnd).toBe(999_999);
    expect(result.creditVnd).toBe(1);
  });
});

describe("gợi ý hoàn phí / refund suggestion (G2-21)", () => {
  it("dư 400.000đ, phí 10% → hoàn 360.000đ", () => {
    expect(refundSuggestion(400_000, 10)).toEqual({
      baseVnd: 400_000,
      feeVnd: 40_000,
      suggestedVnd: 360_000,
    });
  });

  it("phí 0% (mặc định) → hoàn đủ; số âm → 0", () => {
    expect(refundSuggestion(250_000, 0).suggestedVnd).toBe(250_000);
    expect(refundSuggestion(-5, 10)).toEqual({ baseVnd: 0, feeVnd: 0, suggestedVnd: 0 });
  });

  it("số phiếu hoàn", () => {
    expect(refundCode(12)).toBe("HT-000012");
  });
});

describe("đếm buổi của lượt học / session counts (G2-21)", () => {
  const at = (iso: string) => new Date(iso);
  const rows = [
    { status: "SCHEDULED", startsAt: at("2026-12-01T11:00:00Z") },
    { status: "SCHEDULED", startsAt: at("2026-12-05T11:00:00Z") },
    { status: "CANCELLED", startsAt: at("2026-12-08T11:00:00Z") },
    { status: "SCHEDULED", startsAt: at("2026-12-12T11:00:00Z") },
    { status: "SCHEDULED", startsAt: at("2026-12-19T11:00:00Z") },
  ];

  it("chỉ đếm buổi còn diễn ra từ ngày bắt đầu tính phí; đã qua = bắt đầu trước lúc tính", () => {
    expect(sessionCounts(rows, at("2026-12-05T00:00:00Z"), at("2026-12-12T12:00:00Z"))).toEqual({
      planned: 3,
      used: 2,
    });
  });

  it("ngày bắt đầu theo giờ VN: buổi 18h ngày 05/12 (11h UTC) thuộc ngày 05/12", () => {
    expect(
      sessionCounts(rows, at("2026-12-05T00:00:00Z"), at("2026-12-01T00:00:00Z")).planned,
    ).toBe(3);
  });
});
