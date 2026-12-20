/**
 * [VI] Test luật hóa đơn điện tử (G2B-07): cài đặt, người mua, chặn phát hành, treo, lỗi quá 24 giờ, tách thuế, XML.
 * [EN] E-invoice rule tests (G2B-07): settings, buyer, issue blockers, stuck, failed over 24 hours, VAT split, XML.
 * @req U
 */
import { describe, expect, it } from "vitest";
import {
  buyerFor,
  failedTooLong,
  invoiceCode,
  invoiceXml,
  isStuck,
  isTaxCode,
  issueBlocker,
  parseBuyer,
  parseInvoiceSettings,
  paymentDescription,
  vatSplit,
} from "./rules";

const NOW = new Date("2026-12-20T03:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

const SETTINGS = {
  provider: "SANDBOX",
  sellerTaxCode: "0101234567",
  templateCode: "1",
  series: "c26taa",
  vatRate: "KCT",
  autoIssue: "on",
  username: "",
  secret: "",
};

describe("isTaxCode", () => {
  it("accepts 10 digits or 10-3 digits for a branch", () => {
    expect(isTaxCode("0101234567")).toBe(true);
    expect(isTaxCode("0101234567-001")).toBe(true);
    expect(isTaxCode("010123456")).toBe(false);
    expect(isTaxCode("0101234567-01")).toBe(false);
    expect(isTaxCode("01012345AB")).toBe(false);
  });
});

describe("parseInvoiceSettings", () => {
  it("accepts the sandbox outside production and upper-cases the series", () => {
    const parsed = parseInvoiceSettings(SETTINGS, true);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.series).toBe("C26TAA");
    expect(parsed.value.autoIssue).toBe(true);
    expect(parsed.value.staffMayIssue).toBe(false);
    // [VI] Ô trống nghĩa là giữ khóa cũ. / [EN] Blank fields keep the stored key.
    expect(parsed.value.username).toBeNull();
    expect(parsed.value.secret).toBeNull();
  });

  it("refuses the sandbox in production and providers without an adapter", () => {
    expect(parseInvoiceSettings(SETTINGS, false)).toEqual({
      ok: false,
      errors: { provider: "not_ready" },
    });
    expect(parseInvoiceSettings({ ...SETTINGS, provider: "MISA" }, true)).toEqual({
      ok: false,
      errors: { provider: "not_ready" },
    });
  });

  it("needs the seller tax code once a provider is chosen, but not when disconnected", () => {
    const missing = parseInvoiceSettings({ ...SETTINGS, sellerTaxCode: "" }, true);
    expect(missing.ok ? null : missing.errors.sellerTaxCode).toBe("required");
    expect(
      parseInvoiceSettings({ ...SETTINGS, provider: "NONE", sellerTaxCode: "" }, true).ok,
    ).toBe(true);
  });

  it("checks series, template and VAT rate", () => {
    const bad = parseInvoiceSettings(
      { ...SETTINGS, series: "X26TAA", templateCode: "", vatRate: "VAT7" },
      true,
    );
    expect(bad.ok ? null : bad.errors).toEqual({
      series: "invalid",
      templateCode: "required",
      vatRate: "invalid",
    });
  });
});

describe("parseBuyer", () => {
  it("needs name, tax code and address for a company", () => {
    expect(parseBuyer({ kind: "COMPANY" })).toEqual({
      ok: false,
      errors: { companyName: "required", taxCode: "required", address: "required" },
    });
    const ok = parseBuyer({
      kind: "COMPANY",
      companyName: " Công ty ABC ",
      taxCode: "0101234567",
      address: "Hà Nội",
      email: "KeToan@ABC.vn",
    });
    expect(ok).toEqual({
      ok: true,
      value: {
        kind: "COMPANY",
        companyName: "Công ty ABC",
        taxCode: "0101234567",
        address: "Hà Nội",
        email: "ketoan@abc.vn",
      },
    });
  });

  it("drops company fields for a student or guardian and rejects a bad email", () => {
    const parsed = parseBuyer({ kind: "GUARDIAN", companyName: "X", taxCode: "1" });
    expect(parsed.ok && parsed.value.companyName).toBeNull();
    expect(parseBuyer({ kind: "STUDENT", email: "abc" })).toEqual({
      ok: false,
      errors: { email: "invalid" },
    });
    expect(parseBuyer({ kind: "BOSS" }).ok).toBe(false);
  });
});

describe("buyerFor", () => {
  it("uses the student by default and when a guardian choice has no guardian", () => {
    expect(buyerFor({ profile: null, studentName: "An", guardianName: null }).name).toBe("An");
    const guardianless = buyerFor({
      profile: { kind: "GUARDIAN", companyName: null, taxCode: null, address: null, email: null },
      studentName: "An",
      guardianName: null,
    });
    expect(guardianless).toMatchObject({ kind: "STUDENT", name: "An" });
  });

  it("uses the guardian or the company when chosen", () => {
    expect(
      buyerFor({
        profile: { kind: "GUARDIAN", companyName: null, taxCode: null, address: null, email: null },
        studentName: "An",
        guardianName: "Bố An",
      }),
    ).toMatchObject({ kind: "GUARDIAN", name: "Bố An" });
    expect(
      buyerFor({
        profile: {
          kind: "COMPANY",
          companyName: "ABC",
          taxCode: "0101234567",
          address: "HN",
          email: "a@b.vn",
        },
        studentName: "An",
        guardianName: null,
      }),
    ).toEqual({
      kind: "COMPANY",
      name: "ABC",
      taxCode: "0101234567",
      address: "HN",
      email: "a@b.vn",
    });
  });
});

describe("issueBlocker and isStuck", () => {
  it("allows drafts and failures with a ready provider", () => {
    expect(
      issueBlocker({ status: "DRAFT", provider: "SANDBOX", claimedAt: null, now: NOW }),
    ).toBeNull();
    expect(
      issueBlocker({ status: "FAILED", provider: "SANDBOX", claimedAt: null, now: NOW }),
    ).toBeNull();
  });

  it("blocks issued, recently claimed and unconfigured invoices", () => {
    expect(issueBlocker({ status: "ISSUED", provider: "SANDBOX", claimedAt: null, now: NOW })).toBe(
      "already_issued",
    );
    expect(
      issueBlocker({ status: "ISSUING", provider: "SANDBOX", claimedAt: minutesAgo(1), now: NOW }),
    ).toBe("busy");
    expect(issueBlocker({ status: "DRAFT", provider: "NONE", claimedAt: null, now: NOW })).toBe(
      "not_configured",
    );
    expect(issueBlocker({ status: "DRAFT", provider: "MISA", claimedAt: null, now: NOW })).toBe(
      "not_configured",
    );
  });

  it("treats issuing for 5 minutes or more as stuck", () => {
    expect(isStuck(minutesAgo(4), NOW)).toBe(false);
    expect(isStuck(minutesAgo(5), NOW)).toBe(true);
    expect(
      issueBlocker({ status: "ISSUING", provider: "SANDBOX", claimedAt: minutesAgo(6), now: NOW }),
    ).toBeNull();
  });

  it("flags failures older than 24 hours", () => {
    expect(failedTooLong(null, NOW)).toBe(false);
    expect(failedTooLong(minutesAgo(23 * 60), NOW)).toBe(false);
    expect(failedTooLong(minutesAgo(24 * 60), NOW)).toBe(true);
  });
});

describe("text helpers", () => {
  it("formats codes and lines", () => {
    expect(invoiceCode(123)).toBe("HĐ-000123");
    expect(paymentDescription({ className: "HSK3 tối", seq: 1, count: 3 })).toBe(
      "Học phí lớp HSK3 tối, đợt 1/3",
    );
    expect(paymentDescription({ className: "HSK3 tối", seq: 1, count: 1 })).toBe(
      "Học phí lớp HSK3 tối",
    );
  });

  it("splits a tax-inclusive total so the parts add up", () => {
    expect(vatSplit(1_000_000, "KCT")).toEqual({ netVnd: 1_000_000, vatVnd: 0 });
    const split = vatSplit(1_080_000, "VAT8");
    expect(split).toEqual({ netVnd: 1_000_000, vatVnd: 80_000 });
    const odd = vatSplit(999_999, "VAT10");
    expect(odd.netVnd + odd.vatVnd).toBe(999_999);
  });
});

describe("invoiceXml", () => {
  const base = {
    kind: "ORIGINAL" as const,
    code: "HĐ-000001",
    provider: "SANDBOX" as const,
    templateCode: "1",
    series: "C26TAA",
    providerNumber: "00000001",
    issuedAt: NOW,
    seller: { name: "Himi Chinese", taxCode: "0101234567" },
    buyer: {
      kind: "COMPANY" as const,
      name: "Công ty A & B <test>",
      taxCode: "0101234567",
      address: "HN",
      email: null,
    },
    description: "Học phí lớp HSK3",
    amountVnd: 1_080_000,
    vatRate: "VAT8" as const,
    original: null,
  };

  it("escapes text, marks the sandbox and carries the totals", () => {
    const xml = invoiceXml(base);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain("<Ten>Công ty A &amp; B &lt;test&gt;</Ten>");
    expect(xml).toContain("<MoiTruongThu>1</MoiTruongThu>");
    expect(xml).toContain("<TgTThue>80000</TgTThue>");
    expect(xml).toContain("<TgTTTBSo>1080000</TgTTTBSo>");
    expect(xml).not.toContain("DCTDTu");
    expect(xml).not.toContain("HDonLQuan");
  });

  it("links an adjustment to its original", () => {
    const xml = invoiceXml({
      ...base,
      kind: "ADJUSTMENT",
      original: { series: "C26TAA", providerNumber: "00000001", issuedAt: NOW },
    });
    expect(xml).toContain("<TCHDon>2</TCHDon>");
    expect(xml).toContain("<HDonLQuan><KHHDon>C26TAA</KHHDon><SHDon>00000001</SHDon>");
  });
});
