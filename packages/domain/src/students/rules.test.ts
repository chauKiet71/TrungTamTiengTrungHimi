/**
 * [VI] Test luật đồng ý phụ huynh: tuổi theo ngày Việt Nam (kể cả sinh 29/2), nhận loại file theo nội dung, che số,
 *      SMS không dấu và vừa một tin. G1-11: ngày sinh hợp lý, chuẩn hóa số điện thoại, mã HV kế tiếp.
 * [EN] Parental consent rule tests: age by the Vietnam date (29 Feb births included), content-based file types, phone
 *      masking, accent-free SMS that fits one message. G1-11: plausible birth dates, phone normalisation, next code.
 * @req 3A
 */
import { describe, expect, it } from "vitest";
import {
  adultCutoff,
  ageOn,
  consentSmsText,
  isAcceptableSigningDate,
  isPlausibleBirthDate,
  maskPhone,
  nextStudentCode,
  normalizeVnPhone,
  parseIsoDate,
  sniffScanType,
  stripAccents,
  vnToday,
} from "./rules";

const d = (text: string) => parseIsoDate(text) ?? new Date(Number.NaN);

describe("vnToday", () => {
  it("uses the Vietnam date, which is ahead of UTC in the evening", () => {
    expect(vnToday(new Date("2026-12-17T16:59:59Z"))).toEqual(d("2026-12-17"));
    expect(vnToday(new Date("2026-12-17T17:00:00Z"))).toEqual(d("2026-12-18"));
  });
});

describe("ageOn and adultCutoff", () => {
  it("turns 18 exactly on the birthday", () => {
    expect(ageOn(d("2008-12-18"), d("2026-12-17"))).toBe(17);
    expect(ageOn(d("2008-12-18"), d("2026-12-18"))).toBe(18);
  });

  it("treats 1 March as the birthday of a 29 February child in common years", () => {
    expect(ageOn(d("2008-02-29"), d("2026-02-28"))).toBe(17);
    expect(ageOn(d("2008-02-29"), d("2026-03-01"))).toBe(18);
  });

  it("puts the cutoff so that born after it means under 18", () => {
    const today = d("2026-12-17");
    const cutoff = adultCutoff(today);
    expect(cutoff).toEqual(d("2008-12-17"));
    expect(ageOn(new Date(cutoff.getTime() + 86_400_000), today)).toBe(17);
    expect(ageOn(cutoff, today)).toBe(18);
  });
});

describe("parseIsoDate and isAcceptableSigningDate", () => {
  it("rejects malformed and impossible dates", () => {
    expect(parseIsoDate("2026-02-30")).toBeNull();
    expect(parseIsoDate("17/12/2026")).toBeNull();
  });

  it("accepts today and up to a year back, never the future", () => {
    const today = d("2026-12-17");
    expect(isAcceptableSigningDate(today, today)).toBe(true);
    expect(isAcceptableSigningDate(d("2025-12-17"), today)).toBe(true);
    expect(isAcceptableSigningDate(d("2025-12-16"), today)).toBe(false);
    expect(isAcceptableSigningDate(d("2026-12-18"), today)).toBe(false);
  });
});

describe("sniffScanType", () => {
  const bytes = (...values: number[]) => Uint8Array.from(values);
  it("recognises PDF, JPEG, PNG and WebP by their first bytes", () => {
    expect(sniffScanType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffScanType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffScanType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffScanType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
  });

  it("refuses anything else, whatever its name", () => {
    expect(sniffScanType(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(sniffScanType(new TextEncoder().encode("MZ\x90\0"))).toBeNull();
    expect(sniffScanType(new Uint8Array())).toBeNull();
  });
});

describe("maskPhone and SMS text", () => {
  it("keeps only the first and last three digits", () => {
    expect(maskPhone("0900 000 005")).toBe("090•••005");
    expect(maskPhone("123")).toBe("•••");
  });

  it("strips accents, including đ", () => {
    expect(stripAccents("Đặng Thị Hương Giang")).toBe("Dang Thi Huong Giang");
  });

  it("fits one 160-character message with a long name and the real domain length", () => {
    const text = consentSmsText({
      studentName: "Nguyễn Hoàng Bảo Ngọc",
      code: "123456",
      appUrl: "https://app.trungtamtiengtrung.vn/",
    });
    expect(text).toContain("123456");
    expect(text).toContain("https://app.trungtamtiengtrung.vn/dieu-khoan");
    expect(text).toMatch(/^[\x20-\x7e]+$/);
    expect(text.length).toBeLessThanOrEqual(160);
  });
});

describe("new student profile", () => {
  const today = new Date(Date.UTC(2026, 11, 17));
  it("accepts ages 3 to 99 only, never a future date", () => {
    expect(isPlausibleBirthDate(new Date(Date.UTC(2010, 2, 15)), today)).toBe(true);
    expect(isPlausibleBirthDate(new Date(Date.UTC(2024, 0, 1)), today)).toBe(false);
    expect(isPlausibleBirthDate(new Date(Date.UTC(1900, 0, 1)), today)).toBe(false);
    expect(isPlausibleBirthDate(new Date(Date.UTC(2027, 0, 1)), today)).toBe(false);
  });

  it("normalises Vietnamese mobile numbers to 10 digits", () => {
    expect(normalizeVnPhone("+84 90 123 4567")).toBe("0901234567");
    expect(normalizeVnPhone("84.912.345.678")).toBe("0912345678");
    expect(normalizeVnPhone("0912-345-678")).toBe("0912345678");
    for (const bad of ["0123", "0212345678", "09123456789", "abc"]) {
      expect(normalizeVnPhone(bad)).toBeNull();
    }
  });

  it("numbers students HV0001, HV0002, … from the largest code", () => {
    expect(nextStudentCode(null)).toBe("HV0001");
    expect(nextStudentCode("HV0041")).toBe("HV0042");
    expect(nextStudentCode("HV9999")).toBe("HV10000");
  });
});
