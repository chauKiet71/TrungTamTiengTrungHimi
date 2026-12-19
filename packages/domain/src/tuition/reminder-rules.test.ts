/**
 * [VI] Test luật nhắc học phí (G2-14): ca của kế hoạch "hạn 20/12, nhắc trước 3 ngày → 8:00 ngày 17/12", khoản tạo sau
 *      giờ nhắc thì nhắc ngay, quá hạn không nhắc, đóng đủ bỏ qua, gia hạn đổi khóa, chữ khi đóng một phần.
 * [EN] Tuition reminder rule tests (G2-14): the plan's case "due 20/12, 3 days before → 08:00 on 17/12", charges created
 *      after the reminder time are reminded at once, overdue gets nothing, paid is skipped, an extension changes the
 *      key, and the copy for a partial payment.
 * @req I.4
 */
import { describe, expect, it } from "vitest";
import {
  reminderAt,
  reminderDecision,
  reminderKey,
  reminderText,
  reminderWindow,
} from "./reminder-rules";

const SETTINGS = { reminderDaysBefore: 3, reminderHour: 8 };
const DUE = new Date("2026-12-20T00:00:00.000Z");
const row = (over: Partial<{ dueOn: Date; amountVnd: number; paidVnd: number }> = {}) => ({
  id: "0190f5a4-2222-7000-8000-000000000001",
  dueOn: DUE,
  amountVnd: 1_500_000,
  paidVnd: 0,
  ...over,
});
/** [VI] Giờ VN → Date. / [EN] Vietnam wall time → Date. */
const vn = (iso: string) => new Date(`${iso}+07:00`);

describe("reminderAt / reminderDecision", () => {
  it("hạn 20/12, nhắc trước 3 ngày lúc 8:00 → 8:00 ngày 17/12 giờ VN", () => {
    expect(reminderAt(DUE, SETTINGS).toISOString()).toBe("2026-12-17T01:00:00.000Z");
    expect(reminderDecision(row(), SETTINGS, vn("2026-12-17T07:59:59"))).toBe("wait");
    expect(reminderDecision(row(), SETTINGS, vn("2026-12-17T08:00:00"))).toBe("remind");
    // [VI] Khoản tạo sau giờ nhắc vẫn được nhắc ngay. / [EN] Created later, still reminded at once.
    expect(reminderDecision(row(), SETTINGS, vn("2026-12-19T15:00:00"))).toBe("remind");
    // [VI] Đúng ngày hạn vẫn nhắc. / [EN] Still reminded on the due day.
    expect(reminderDecision(row(), SETTINGS, vn("2026-12-20T23:59:00"))).toBe("remind");
  });

  it("quá hạn không nhắc, đóng đủ bỏ qua / overdue and paid are not reminded", () => {
    expect(reminderDecision(row(), SETTINGS, vn("2026-12-21T00:00:00"))).toBe("overdue");
    expect(reminderDecision(row({ paidVnd: 1_500_000 }), SETTINGS, vn("2026-12-18T09:00:00"))).toBe(
      "paid",
    );
    // [VI] Đóng một phần vẫn nhắc số còn thiếu. / [EN] A partial payment is still reminded.
    expect(reminderDecision(row({ paidVnd: 500_000 }), SETTINGS, vn("2026-12-18T09:00:00"))).toBe(
      "remind",
    );
  });

  it("nhắc ngay trong ngày khi đặt 0 ngày / same-day reminders with 0 days", () => {
    const sameDay = { reminderDaysBefore: 0, reminderHour: 18 };
    expect(reminderDecision(row(), sameDay, vn("2026-12-20T17:00:00"))).toBe("wait");
    expect(reminderDecision(row(), sameDay, vn("2026-12-20T18:00:00"))).toBe("remind");
  });
});

describe("reminderWindow / reminderKey", () => {
  it("khoảng hạn cần quét theo ngày VN / the scan window by Vietnam day", () => {
    // [VI] 01:30 ngày 17/12 giờ VN vẫn là ngày 17. / [EN] 01:30 on 17/12 Vietnam time is still the 17th.
    expect(reminderWindow(new Date("2026-12-16T18:30:00.000Z"), SETTINGS).from.toISOString()).toBe(
      "2026-12-17T00:00:00.000Z",
    );
    const window = reminderWindow(vn("2026-12-17T08:00:00"), SETTINGS);
    expect(window.from.toISOString()).toBe("2026-12-17T00:00:00.000Z");
    expect(window.to.toISOString()).toBe("2026-12-20T00:00:00.000Z");
  });

  it("gia hạn đổi khóa nên nhắc lại theo hạn mới / an extension changes the key", () => {
    const id = "0190f5a4-2222-7000-8000-000000000001";
    expect(reminderKey(id, DUE)).toBe(`nhac:${id}:2026-12-20`);
    expect(reminderKey(id, new Date("2026-12-27T00:00:00.000Z"))).not.toBe(reminderKey(id, DUE));
    expect(reminderKey(id, DUE).length).toBeLessThanOrEqual(120);
  });
});

describe("reminderText", () => {
  it("chữ nhắc theo đợt và khi đóng một phần / copy per instalment and partial payment", () => {
    expect(
      reminderText({
        className: "HSK2 tối 2-4-6",
        seq: 1,
        count: 3,
        amountVnd: 1_500_000,
        paidVnd: 0,
        dueOn: DUE,
      }),
    ).toEqual({
      title: "Sắp đến hạn học phí 20/12",
      body: "Lớp HSK2 tối 2-4-6 đợt 1/3: cần đóng 1.500.000đ, hạn 20/12. Bạn đóng tại quầy hoặc chuyển khoản theo hướng dẫn ở trang Học phí.",
    });
    expect(
      reminderText({
        className: "HSK1",
        seq: 1,
        count: 1,
        amountVnd: 2_000_000,
        paidVnd: 500_000,
        dueOn: DUE,
      }).body,
    ).toContain("Lớp HSK1: còn thiếu 1.500.000đ");
  });
});
