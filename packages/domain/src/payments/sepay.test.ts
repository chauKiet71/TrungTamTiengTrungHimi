/**
 * [VI] Test adapter SePay (G2-16): đọc đúng webhook mẫu trong tài liệu SePay, từ chối body sai, đổi giờ Việt Nam, đọc
 *      giao dịch từ API (số tiền dạng chuỗi), kiểm khóa API, lọc IP, gom mã trong nội dung và trường `code`.
 * [EN] SePay adapter tests (G2-16): reads SePay's documented sample webhook, rejects bad bodies, converts Vietnam time,
 *      reads API transactions (string amounts), checks the API key, filters IPs, collects codes from note and `code`.
 * @req I.5, 9
 */
import { describe, expect, it } from "vitest";
import { codesOf } from "./ingest-service";
import {
  ipAllowed,
  parseIpList,
  parseSepayApiTransaction,
  parseSepayWebhook,
  parseVnStamp,
  sepayKeyMatches,
} from "./sepay";

/** [VI] Mẫu webhook theo tài liệu SePay. / [EN] SePay's documented webhook sample. */
const SAMPLE = {
  id: 92704,
  gateway: "Vietcombank",
  transactionDate: "2024-07-02 11:08:33",
  accountNumber: "1017588888",
  subAccount: "",
  code: null,
  content: "HM7K2P9QXA chuyen tien",
  transferType: "in",
  description: "NGUYEN VAN A chuyen tien",
  transferAmount: 5000000,
  accumulated: 105000000,
  referenceCode: "FT24012345678",
};

describe("SePay webhook", () => {
  it("reads the documented sample", () => {
    const transfer = parseSepayWebhook(SAMPLE);
    expect(transfer).toMatchObject({
      sepayId: 92704n,
      direction: "IN",
      amountVnd: 5_000_000,
      content: "HM7K2P9QXA chuyen tien",
      code: null,
      referenceCode: "FT24012345678",
      gateway: "Vietcombank",
    });
    expect(transfer?.transactionAt.toISOString()).toBe("2024-07-02T04:08:33.000Z");
    expect(transfer?.raw).toBe(SAMPLE);
    expect(parseSepayWebhook({ ...SAMPLE, transferType: "out" })?.direction).toBe("OUT");
  });

  it("rejects malformed bodies", () => {
    for (const bad of [
      null,
      "x",
      { ...SAMPLE, id: "92704" },
      { ...SAMPLE, id: 0 },
      { ...SAMPLE, transferAmount: -1 },
      { ...SAMPLE, transferAmount: 1.5 },
      { ...SAMPLE, transferType: "sideways" },
      { ...SAMPLE, transactionDate: "02/07/2024 11:08" },
    ]) {
      expect(parseSepayWebhook(bad)).toBeNull();
    }
    expect(parseVnStamp("2024-13-40 99:99:99")).toBeNull();
  });

  it("reads API rows with string amounts", () => {
    const row = {
      id: "123",
      bank_brand_name: "Vietcombank",
      account_number: "0123456789",
      transaction_date: "2026-12-20 08:00:00",
      amount_out: "0.00",
      amount_in: "1500000.00",
      accumulated: "0",
      transaction_content: "IBFT HM7K2P9QXA",
      reference_number: "FT1",
      code: null,
      sub_account: null,
      bank_account_id: "1",
    };
    expect(parseSepayApiTransaction(row)).toMatchObject({
      sepayId: 123n,
      direction: "IN",
      amountVnd: 1_500_000,
      content: "IBFT HM7K2P9QXA",
    });
    expect(
      parseSepayApiTransaction({ ...row, amount_in: "0", amount_out: "200000" }),
    ).toMatchObject({ direction: "OUT", amountVnd: 200_000 });
    expect(parseSepayApiTransaction({ ...row, amount_in: "abc" })).toBeNull();
  });

  it("collects codes from the note and the code field", () => {
    expect(codesOf({ content: "nop hm7k2p9qxa", code: "HM7K2P9QXA" })).toEqual(["HM7K2P9QXA"]);
    expect(codesOf({ content: "HMABCDEFGH", code: "HM7K2P9QXA" })).toEqual([
      "HMABCDEFGH",
      "HM7K2P9QXA",
    ]);
  });
});

describe("webhook guards", () => {
  it("accepts only the exact Apikey header", () => {
    expect(sepayKeyMatches("Apikey bi-mat-thu", "bi-mat-thu")).toBe(true);
    expect(sepayKeyMatches("apikey   bi-mat-thu ", "bi-mat-thu")).toBe(true);
    expect(sepayKeyMatches("Bearer bi-mat-thu", "bi-mat-thu")).toBe(false);
    expect(sepayKeyMatches("Apikey sai", "bi-mat-thu")).toBe(false);
    expect(sepayKeyMatches(null, "bi-mat-thu")).toBe(false);
    expect(sepayKeyMatches("Apikey ", "")).toBe(false);
  });

  it("filters IPs only when a list is set", () => {
    const list = parseIpList(" 172.236.138.20, 45.57.137.67\n171.244.35.2 ");
    expect(list).toEqual(["172.236.138.20", "45.57.137.67", "171.244.35.2"]);
    expect(ipAllowed("45.57.137.67", list)).toBe(true);
    expect(ipAllowed("1.2.3.4", list)).toBe(false);
    expect(ipAllowed(undefined, list)).toBe(false);
    expect(ipAllowed("1.2.3.4", [])).toBe(true);
  });
});
