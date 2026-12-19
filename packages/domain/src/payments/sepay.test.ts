/**
 * [VI] Test adapter SePay (G2-16): đọc đúng webhook mẫu trong tài liệu SePay, từ chối body sai, đổi giờ Việt Nam, đọc
 *      giao dịch từ API (số tiền dạng chuỗi), kiểm khóa API, lọc IP, gom mã trong nội dung và trường `code`.
 *      G2-17: client API (header Bearer, tham số, lỗi HTTP), giờ VN cho tham số API, luật webhook im lặng 3 ngày.
 * [EN] SePay adapter tests (G2-16): reads SePay's documented sample webhook, rejects bad bodies, converts Vietnam time,
 *      reads API transactions (string amounts), checks the API key, filters IPs, collects codes from note and `code`.
 *      G2-17: the API client (Bearer header, parameters, HTTP errors), VN time for the API parameter, 3-day silence rule.
 * @req I.5, 9
 */
import { describe, expect, it } from "vitest";
import { codesOf } from "./ingest-service";
import {
  formatVnStamp,
  ipAllowed,
  parseIpList,
  parseSepayApiTransaction,
  parseSepayWebhook,
  parseVnStamp,
  sepayKeyMatches,
  webhookSilent,
} from "./sepay";
import { createSepayApi, SEPAY_API_URL, SepayApiError } from "./sepay-api";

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

describe("SePay API client (G2-17)", () => {
  it("gửi Bearer token và tham số đúng tài liệu / sends the Bearer token and documented parameters", async () => {
    const calls: { url: string; auth: string | null }[] = [];
    const fake: typeof fetch = (url, init) => {
      calls.push({
        url: url instanceof URL ? url.href : JSON.stringify(url),
        auth: new Headers(init?.headers).get("authorization"),
      });
      return Promise.resolve(
        Response.json({
          status: 200,
          error: null,
          messages: { success: true },
          transactions: [{ id: 1 }],
        }),
      );
    };
    const api = createSepayApi("tok-test", fake);
    const rows = await api.listTransactions({
      fromVn: "2026-12-17 09:00:00",
      accountNumber: "0071000123456",
    });
    expect(rows).toEqual([{ id: 1 }]);
    const url = new URL(calls[0]?.url ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(SEPAY_API_URL);
    expect(url.searchParams.get("transaction_date_min")).toBe("2026-12-17 09:00:00");
    expect(url.searchParams.get("account_number")).toBe("0071000123456");
    expect(url.searchParams.get("limit")).toBe("5000");
    expect(calls[0]?.auth).toBe("Bearer tok-test");
  });

  it("HTTP lỗi hay thiếu transactions thì ném lỗi không chứa token / errors never carry the token", async () => {
    const unauthorized = createSepayApi("tok-secret", () =>
      Promise.resolve(new Response("no", { status: 401 })),
    );
    await expect(
      unauthorized.listTransactions({ fromVn: "x", accountNumber: null }),
    ).rejects.toThrow(SepayApiError);
    await expect(
      unauthorized.listTransactions({ fromVn: "x", accountNumber: null }),
    ).rejects.not.toThrow(/tok-secret/);
    const malformed = createSepayApi("t", () => Promise.resolve(Response.json({ status: 200 })));
    await expect(malformed.listTransactions({ fromVn: "x", accountNumber: null })).rejects.toThrow(
      SepayApiError,
    );
  });
});

describe("reconciliation rules (G2-17)", () => {
  it("đổi thời điểm sang giờ VN cho API / formats instants in VN time for the API", () => {
    expect(formatVnStamp(new Date("2026-12-19T17:30:05Z"))).toBe("2026-12-20 00:30:05");
    const back = parseVnStamp(formatVnStamp(new Date("2026-03-01T02:03:04Z")));
    expect(back?.toISOString()).toBe("2026-03-01T02:03:04.000Z");
  });

  it("chỉ báo khi hơn 3 ngày im lặng mà còn khoản thu mở / alerts only after 3 silent days with open charges", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const base = { bankSavedAt: daysAgo(30), openCharges: true, now };
    expect(webhookSilent({ ...base, lastWebhookAt: daysAgo(2.9) })).toBe(false);
    expect(webhookSilent({ ...base, lastWebhookAt: daysAgo(3.1) })).toBe(true);
    expect(webhookSilent({ ...base, lastWebhookAt: daysAgo(5), openCharges: false })).toBe(false);
    // [VI] Chưa từng có webhook: tính từ lúc lưu tài khoản. / [EN] No webhook yet: counted from the bank save.
    expect(webhookSilent({ ...base, lastWebhookAt: null, bankSavedAt: daysAgo(1) })).toBe(false);
    expect(webhookSilent({ ...base, lastWebhookAt: null, bankSavedAt: daysAgo(4) })).toBe(true);
    expect(webhookSilent({ ...base, lastWebhookAt: null, bankSavedAt: null })).toBe(false);
  });
});
