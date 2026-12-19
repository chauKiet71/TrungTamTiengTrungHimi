/**
 * [VI] Test TOTP theo bộ test chuẩn của RFC 6238 (phụ lục B, SHA1), độ lệch ±1 chu kỳ, chống dùng lại mã, mã dự phòng,
 *      và hộp mã hóa AES-256-GCM (sai khóa, sai aad, bị sửa đều thất bại).
 * [EN] TOTP tests against RFC 6238 appendix B vectors (SHA1), ±1 period drift, replay protection, recovery codes, and
 *      the AES-256-GCM box (wrong key, wrong aad and tampering all fail).
 * @req 3A, 9
 */
import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateEncryptionKey,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  normalizeRecoveryCode,
  openSecret,
  parseEncryptionKey,
  sealSecret,
  totpCode,
  totpStep,
  totpUri,
  verifyTotp,
} from "./index";

// [VI] Bí mật trong RFC 6238 là chuỗi ASCII "12345678901234567890". / [EN] The RFC 6238 secret is that ASCII string.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it("matches RFC 6238 appendix B (SHA1, 8 digits)", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    const vectors: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
      [20000000000, "65353130"],
    ];
    for (const [seconds, code] of vectors) {
      expect(totpCode(RFC_SECRET, totpStep(new Date(seconds * 1000)), 8)).toBe(code);
    }
  });

  it("round-trips base32 and rejects foreign characters", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
    expect(base32Decode("gezd gnbv")).toEqual(base32Decode("GEZDGNBV"));
    expect(() => base32Decode("GEZD1")).toThrow();
  });

  it("accepts the current code and one period either side, nothing further", () => {
    const now = new Date("2026-12-17T08:00:15Z");
    const step = totpStep(now);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step), now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "12345", now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "abcdef", now)).toBeNull();
  });

  it("refuses a code from a period already used", () => {
    const now = new Date("2026-12-17T08:00:15Z");
    const step = totpStep(now);
    const code = totpCode(RFC_SECRET, step);
    expect(verifyTotp(RFC_SECRET, code, now, { afterStep: step })).toBeNull();
    expect(verifyTotp(RFC_SECRET, code, now, { afterStep: step - 1 })).toBe(step);
  });

  it("builds an otpauth URI authenticator apps understand", () => {
    const uri = totpUri({ secret: "ABC", account: "chutt", issuer: "Trung tâm" });
    expect(uri.startsWith("otpauth://totp/Trung%20t%C3%A2m:chutt?")).toBe(true);
    expect(uri).toContain("secret=ABC");
    expect(uri).toContain("digits=6");
  });
});

describe("recovery codes", () => {
  it("are unique, readable and normalise however they are typed", () => {
    const codes = generateRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    const [first = ""] = codes;
    expect(normalizeRecoveryCode(` ${first.toUpperCase().replace(/-/g, " ")} `)).toBe(
      first.replace(/-/g, ""),
    );
    expect(normalizeRecoveryCode("0000-1111-iiii")).toBeNull();
    expect(hashRecoveryCode("abcd")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("secret box", () => {
  const key = parseEncryptionKey(generateEncryptionKey());

  it("round-trips and never stores the plain text", () => {
    const sealed = sealSecret("JBSWY3DPEHPK3PXP", key, "user-1");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(openSecret(sealed, key, "user-1")).toBe("JBSWY3DPEHPK3PXP");
    expect(sealSecret("same", key, "u")).not.toBe(sealSecret("same", key, "u"));
  });

  it("fails on a wrong key, another user's row, or tampering", () => {
    const sealed = sealSecret("secret", key, "user-1");
    const otherKey = parseEncryptionKey(generateEncryptionKey());
    expect(() => openSecret(sealed, otherKey, "user-1")).toThrow();
    expect(() => openSecret(sealed, key, "user-2")).toThrow();
    // [VI] Lật 1 bit của byte cuối (không sửa ký tự base64 cuối: bit đệm của nó không đổi dữ liệu, test sẽ chập chờn).
    // [EN] Flip one bit of the last byte (not the last base64 char: its padding bits do not change the data, flaky).
    const [version = "", payload = ""] = sealed.split(".");
    const bytes = Buffer.from(payload, "base64url");
    bytes[bytes.length - 1] = (bytes.at(-1) ?? 0) ^ 1;
    expect(() => openSecret(`${version}.${bytes.toString("base64url")}`, key, "user-1")).toThrow();
  });

  it("rejects keys that are not 32 bytes", () => {
    expect(() => parseEncryptionKey(Buffer.alloc(16).toString("base64"))).toThrow();
  });
});
