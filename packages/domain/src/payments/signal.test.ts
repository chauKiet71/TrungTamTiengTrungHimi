/**
 * [VI] Test tín hiệu trang chuyển khoản (G4-08): chỉ nhận tín hiệu đúng dạng, consumer báo đúng HV và đợt, lỗi Redis không
 *      làm hỏng việc phát sự kiện.
 * [EN] Transfer page signal tests (G4-08): only well-formed signals parse, the consumer nudges the right student and
 *      installment, and Redis failures never break event dispatch.
 * @req I.5
 */
import { afterEach, describe, expect, it } from "vitest";
import { signalPaymentPageConsumer } from "./consumers";
import { parsePaymentSignal, setPaymentPublisher, type PaymentSignal } from "./signal";

const USER = "01a2b3c4-0000-7000-8000-000000000001";
const INSTALLMENT = "01a2b3c4-0000-7000-8000-000000000002";

afterEach(() => {
  setPaymentPublisher();
});

describe("tín hiệu thanh toán / payment signal", () => {
  it("chỉ nhận tín hiệu đúng dạng / parses only well-formed signals", () => {
    const ok = JSON.stringify({ type: "tuition", userId: USER, installmentId: INSTALLMENT });
    expect(parsePaymentSignal(ok)).toEqual({
      type: "tuition",
      userId: USER,
      installmentId: INSTALLMENT,
    });
    expect(parsePaymentSignal("{")).toBeNull();
    expect(parsePaymentSignal(JSON.stringify({ type: "chat", userId: USER }))).toBeNull();
    expect(
      parsePaymentSignal(
        JSON.stringify({ type: "tuition", userId: "x", installmentId: INSTALLMENT }),
      ),
    ).toBeNull();
  });

  it("consumer báo đúng HV và đợt, không có số tiền / nudges the right page, no amounts", async () => {
    const seen: PaymentSignal[] = [];
    setPaymentPublisher((signal) => {
      seen.push(signal);
      return Promise.resolve();
    });
    const payload = {
      tuitionPaymentId: "01a2b3c4-0000-7000-8000-000000000003",
      receiptId: "01a2b3c4-0000-7000-8000-000000000004",
      chargeId: "01a2b3c4-0000-7000-8000-000000000005",
      installmentId: INSTALLMENT,
      studentId: "01a2b3c4-0000-7000-8000-000000000006",
      userId: USER,
      amountVnd: 1_500_000,
      method: "bankTransfer",
      installmentStatus: "paid",
    };
    await signalPaymentPageConsumer.handle({} as never, { payload } as never);
    expect(seen).toEqual([{ type: "tuition", userId: USER, installmentId: INSTALLMENT }]);
    expect(JSON.stringify(seen)).not.toContain("1500000");
  });

  it("lỗi Redis không làm hỏng consumer / Redis failures are swallowed", async () => {
    setPaymentPublisher(() => Promise.reject(new Error("redis down")));
    await expect(
      signalPaymentPageConsumer.handle(
        {} as never,
        {
          payload: { userId: USER, installmentId: INSTALLMENT },
        } as never,
      ),
    ).resolves.toBeUndefined();
  });
});
