/**
 * [VI] Test luật thuần của module teachers (G2-02): form hồ sơ, bằng cấp, hợp đồng (bắt buộc điều khoản không lôi kéo
 *      HV), mức lương (đọc số kiểu VN), tình trạng hợp đồng và mức lương theo ngày.
 * [EN] Tests for the teachers module's pure rules (G2-02): profile, qualification, contract (no-poaching clause
 *      required) and pay rate forms (Vietnamese number parsing), contract state and pay rate by date.
 * @req 3C, 1
 */
import { describe, expect, it } from "vitest";
import {
  contractState,
  currentContract,
  isQualificationExpired,
  parseContract,
  parsePayRate,
  parseQualification,
  parseTeacherProfile,
  parseVndAmount,
  payRatesOn,
} from "./rules";

const day = (text: string) => new Date(`${text}T00:00:00Z`);
const today = day("2026-12-19");

describe("parseTeacherProfile", () => {
  it("normalises a valid profile", () => {
    const result = parseTeacherProfile(
      {
        fullName: "  Nguyễn   Thị Lan ",
        phone: "+84 90 123 4567",
        email: "Lan@Example.com",
        specialization: " HSK 3–6 ",
        startedOn: "2024-09-01",
      },
      today,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        fullName: "Nguyễn Thị Lan",
        phone: "0901234567",
        email: "lan@example.com",
        specialization: "HSK 3–6",
        startedOn: day("2024-09-01"),
      },
    });
  });

  it("collects every issue at once", () => {
    const result = parseTeacherProfile(
      {
        fullName: "A",
        phone: "12345",
        email: "x@",
        specialization: "x".repeat(201),
        startedOn: "2030-01-01",
      },
      today,
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        fullName: "too_short",
        phone: "invalid",
        email: "invalid",
        specialization: "too_long",
        startedOn: "invalid",
      },
    });
  });
});

describe("parseQualification", () => {
  it("accepts a certificate and rejects future or inverted dates", () => {
    const ok = parseQualification(
      {
        kind: "HSKK",
        title: "HSKK Cao cấp",
        level: "Cao cấp",
        issuer: "Hanban",
        issuedOn: "2023-05-10",
        expiresOn: "",
      },
      today,
    );
    expect(ok.ok && ok.value.kind).toBe("HSKK");
    const bad = parseQualification(
      {
        kind: "XYZ",
        title: "",
        level: "",
        issuer: "",
        issuedOn: "2027-01-01",
        expiresOn: "2026-01-01",
      },
      today,
    );
    expect(bad).toEqual({
      ok: false,
      errors: { kind: "invalid", title: "required", issuedOn: "invalid", expiresOn: "invalid" },
    });
  });
});

describe("parseContract", () => {
  const base = {
    kind: "PART_TIME",
    startsOn: "2026-01-01",
    endsOn: "2026-12-31",
    nonSolicitation: true,
    note: "",
  };

  it("requires the no-poaching clause", () => {
    expect(parseContract(base).ok).toBe(true);
    expect(parseContract({ ...base, nonSolicitation: false })).toEqual({
      ok: false,
      errors: { nonSolicitation: "required" },
    });
  });

  it("refuses an end date before the start", () => {
    expect(parseContract({ ...base, endsOn: "2025-12-31" })).toEqual({
      ok: false,
      errors: { endsOn: "invalid" },
    });
    expect(parseContract({ ...base, startsOn: "" })).toEqual({
      ok: false,
      errors: { startsOn: "required" },
    });
  });
});

describe("parseVndAmount and parsePayRate", () => {
  it("reads amounts typed the Vietnamese way", () => {
    expect(parseVndAmount("180.000")).toBe(180000);
    expect(parseVndAmount("180 000 đ")).toBe(180000);
    expect(parseVndAmount("1,250,000")).toBe(1250000);
    expect(parseVndAmount("180000")).toBe(180000);
    expect(parseVndAmount("180.5")).toBeNull();
    expect(parseVndAmount("abc")).toBeNull();
  });

  it("checks unit, range and the effective date window", () => {
    expect(
      parsePayRate(
        { unit: "HOUR", amount: "200.000", effectiveFrom: "2027-01-01", note: "" },
        today,
      ),
    ).toEqual({
      ok: true,
      value: { unit: "HOUR", amountVnd: 200000, effectiveFrom: day("2027-01-01"), note: null },
    });
    expect(
      parsePayRate({ unit: "DAY", amount: "5.000", effectiveFrom: "2020-01-01", note: "" }, today),
    ).toEqual({
      ok: false,
      errors: { unit: "invalid", amount: "invalid", effectiveFrom: "invalid" },
    });
  });
});

describe("contract state and pay by date", () => {
  it("tells upcoming, active, expiring and expired contracts apart", () => {
    expect(contractState({ startsOn: day("2027-01-01"), endsOn: null }, today)).toBe("upcoming");
    expect(contractState({ startsOn: day("2026-01-01"), endsOn: null }, today)).toBe("active");
    expect(contractState({ startsOn: day("2026-01-01"), endsOn: day("2027-01-10") }, today)).toBe(
      "expiring",
    );
    expect(contractState({ startsOn: day("2025-01-01"), endsOn: day("2026-12-18") }, today)).toBe(
      "expired",
    );
  });

  it("picks the contract in force, else the next one, else the last ended", () => {
    const old = { id: "old", startsOn: day("2024-01-01"), endsOn: day("2025-01-01") };
    const now = { id: "now", startsOn: day("2026-01-01"), endsOn: null };
    const soon = { id: "soon", startsOn: day("2027-02-01"), endsOn: null };
    const later = { id: "later", startsOn: day("2027-06-01"), endsOn: null };
    expect(currentContract([old, now, soon], today)?.id).toBe("now");
    expect(currentContract([old, later, soon], today)?.id).toBe("soon");
    expect(currentContract([old], today)?.id).toBe("old");
    expect(currentContract([], today)).toBeNull();
  });

  it("finds the rate in force and the next scheduled one", () => {
    const rates = [
      { id: "a", effectiveFrom: day("2025-01-01") },
      { id: "b", effectiveFrom: day("2026-12-19") },
      { id: "c", effectiveFrom: day("2027-03-01") },
    ];
    const { current, next } = payRatesOn(rates, today);
    expect(current?.id).toBe("b");
    expect(next?.id).toBe("c");
    expect(payRatesOn([], today)).toEqual({ current: null, next: null });
  });

  it("knows when a certificate expired", () => {
    expect(isQualificationExpired(null, today)).toBe(false);
    expect(isQualificationExpired(day("2026-12-18"), today)).toBe(true);
    expect(isQualificationExpired(day("2026-12-19"), today)).toBe(false);
  });
});
