/**
 * [VI] Test chữ trang chuyển khoản: đường dẫn, số tài khoản chia nhóm, số tiền chữ số trơn, nhãn mã QR.
 * [EN] Transfer page copy tests: links, grouped account numbers, plain-digit amounts, the QR label.
 * @req I.5, 10
 */
import { describe, expect, it } from "vitest";
import {
  amountDigits,
  groupAccount,
  qrLabel,
  transferHref,
  transferStatusHref,
} from "./payment-messages";

describe("payment-messages", () => {
  it("đường dẫn / links", () => {
    expect(transferHref("abc")).toBe("/hoc-phi/thanh-toan/abc");
    expect(transferStatusHref("abc")).toBe("/hoc-phi/thanh-toan/abc/trang-thai");
  });

  it("số tài khoản và số tiền / account and amount", () => {
    expect(groupAccount("0123456789")).toBe("0123 4567 89");
    expect(groupAccount("12345678")).toBe("1234 5678");
    expect(groupAccount("123")).toBe("123");
    expect(amountDigits(1_500_000)).toBe("1500000");
    expect(qrLabel("Vietcombank", "HM7K2P9QXA")).toBe(
      "Mã QR chuyển khoản tới Vietcombank, nội dung HM7K2P9QXA",
    );
  });
});
