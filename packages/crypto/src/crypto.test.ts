/**
 * [VI] Test băm mật khẩu và token phiên: đúng/sai mật khẩu, hash hỏng, nhận ra tham số cũ, token đủ ngẫu nhiên.
 * [EN] Tests for password hashing and session tokens: right/wrong password, broken hash, stale parameters,
 *      token randomness and format.
 * @req 3A
 */
import { hash } from "@node-rs/argon2";
import { describe, expect, it } from "vitest";
import {
  generateSessionToken,
  generateTemporaryPassword,
  hashPassword,
  hashSessionToken,
  isWellFormedSessionToken,
  passwordNeedsRehash,
  verifyPassword,
} from "./index";

describe("password", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("Mật-khẩu đúng 123");
    expect(stored.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(await verifyPassword(stored, "Mật-khẩu đúng 123")).toBe(true);
    expect(await verifyPassword(stored, "mật-khẩu đúng 123")).toBe(false);
  });

  it("returns false (never throws) for a malformed hash or out-of-range input", async () => {
    expect(await verifyPassword("not-a-hash", "whatever")).toBe(false);
    const stored = await hashPassword("x");
    expect(await verifyPassword(stored, "")).toBe(false);
    expect(await verifyPassword(stored, "a".repeat(257))).toBe(false);
  });

  it("refuses to hash empty or over-long passwords", async () => {
    await expect(hashPassword("")).rejects.toThrow(RangeError);
    await expect(hashPassword("a".repeat(257))).rejects.toThrow(RangeError);
  });

  it("flags hashes made with other parameters for re-hashing", async () => {
    expect(passwordNeedsRehash(await hashPassword("abc"))).toBe(false);
    const weaker = await hash("abc", { memoryCost: 4096, timeCost: 1, parallelism: 1 });
    expect(passwordNeedsRehash(weaker)).toBe(true);
    expect(passwordNeedsRehash("$2b$10$bcrypt-style")).toBe(true);
  });
});

describe("session token", () => {
  it("is 43 base64url chars and unique per call", () => {
    const tokens = new Set(Array.from({ length: 200 }, () => generateSessionToken()));
    expect(tokens.size).toBe(200);
    for (const token of tokens) expect(isWellFormedSessionToken(token)).toBe(true);
  });

  it("rejects junk cookie values", () => {
    for (const junk of ["", "abc", "a".repeat(44), `${"a".repeat(42)}=`, `${"a".repeat(42)}/`]) {
      expect(isWellFormedSessionToken(junk)).toBe(false);
    }
  });

  it("hashes to 64 lowercase hex chars, deterministically", () => {
    const token = generateSessionToken();
    const digest = hashSessionToken(token);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(token)).toBe(digest);
    expect(hashSessionToken(generateSessionToken())).not.toBe(digest);
  });
});

describe("temporary password", () => {
  it("is three groups of four unambiguous characters and differs each time", () => {
    const seen = new Set<string>();
    for (let index = 0; index < 200; index += 1) {
      const password = generateTemporaryPassword();
      expect(password).toMatch(/^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
      seen.add(password);
    }
    expect(seen.size).toBe(200);
  });
});
