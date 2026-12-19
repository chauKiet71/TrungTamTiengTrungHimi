/**
 * [VI] Test luật chuyển khoản (G2-15): mã đúng dạng và không trùng, tìm mã trong nội dung ngân hàng, CRC16 đúng chuẩn,
 *      chuỗi VietQR đúng cấu trúc EMVCo.
 * [EN] Transfer rule tests (G2-15): well-formed unique codes, finding codes in bank notes, a standard CRC16 and the
 *      EMVCo structure of the VietQR string.
 * @req I.5
 */
import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  crc16,
  findPaymentCodes,
  generatePaymentCode,
  isPaymentCode,
  vietQrPayload,
} from "./rules";

describe("payment codes", () => {
  it("are HM + 8 unambiguous characters and do not repeat", () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generatePaymentCode()));
    expect(codes.size).toBe(2000);
    for (const code of codes) expect(isPaymentCode(code)).toBe(true);
    expect(CODE_ALPHABET).not.toMatch(/[01OI]/);
    expect(generatePaymentCode(() => 0)).toBe("HM22222222");
    expect(generatePaymentCode((max) => max - 1)).toBe("HMZZZZZZZZ");
  });

  it("rejects malformed codes", () => {
    for (const bad of ["HM2222222", "HM222222222", "hm22222222", "HM2222222O", "XX22222222"]) {
      expect(isPaymentCode(bad)).toBe(false);
    }
  });

  it("finds codes in messy bank notes", () => {
    expect(findPaymentCodes("CT tu 0123 toi HM7K2P9QXA nop hoc phi")).toEqual(["HM7K2P9QXA"]);
    expect(findPaymentCodes("hm7k2p9qxa")).toEqual(["HM7K2P9QXA"]);
    expect(findPaymentCodes("HM 7K2P-9QXA")).toEqual(["HM7K2P9QXA"]);
    expect(findPaymentCodes("HM7K2P9QXA HM7K2P9QXA HMABCDEFGH")).toEqual([
      "HM7K2P9QXA",
      "HMABCDEFGH",
    ]);
    expect(findPaymentCodes("Nộp học phí")).toEqual([]);
  });
});

describe("VietQR", () => {
  it("uses CRC-16/CCITT-FALSE", () => {
    expect(crc16("123456789")).toBe("29B1");
  });

  it("builds an EMVCo to-account payload with amount, note and CRC", () => {
    const payload = vietQrPayload({
      bankBin: "970436",
      accountNumber: "0123456789",
      amountVnd: 1_500_000,
      note: "HM7K2P9QXA",
    });
    expect(payload.startsWith("000201010212")).toBe(true);
    expect(payload).toContain("38540010A00000072701240006970436011001234567890208QRIBFTTA");
    expect(payload).toContain("5303704");
    expect(payload).toContain("54071500000");
    expect(payload).toContain("5802VN");
    expect(payload).toContain("62140810HM7K2P9QXA");
    const body = payload.slice(0, -4);
    expect(body.endsWith("6304")).toBe(true);
    expect(payload.slice(-4)).toBe(crc16(body));
  });
});
