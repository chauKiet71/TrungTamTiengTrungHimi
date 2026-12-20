/**
 * [VI] Test mã hóa/giải mã bí mật (G3-04): đúng khóa thì ra lại bản gốc, khóa sai / aad sai / bị sửa / sai dạng thì lỗi,
 *      khóa phải đúng 32 byte, đọc khóa từ file secret được ưu tiên hơn biến môi trường.
 * [EN] Secret encryption tests (G3-04): the right key round-trips, a wrong key / wrong aad / tampered / malformed
 *      value throws, keys must be exactly 32 bytes, and a secret file wins over the environment value.
 * @req 6.5, 9
 */
import { describe, expect, it } from "vitest";
import {
  generateEncryptionKey,
  loadEncryptionKey,
  openSecret,
  parseEncryptionKey,
  sealSecret,
} from "./secret-box";

const key = parseEncryptionKey(generateEncryptionKey());
const otherKey = parseEncryptionKey(generateEncryptionKey());

describe("sealSecret / openSecret", () => {
  it("round-trips Vietnamese, Chinese and emoji text", () => {
    const plain = "Gọi mình 0912 345 678 nhé 你好 🙂";
    const sealed = sealSecret(plain, key, "msg-1");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("0912");
    expect(openSecret(sealed, key, "msg-1")).toBe(plain);
  });

  it("uses a fresh IV, so the same text never seals to the same value", () => {
    expect(sealSecret("xin chào", key, "a")).not.toBe(sealSecret("xin chào", key, "a"));
  });

  it("throws with the wrong key", () => {
    const sealed = sealSecret("bí mật", key, "msg-1");
    expect(() => openSecret(sealed, otherKey, "msg-1")).toThrow();
  });

  it("throws when the associated data differs (copied onto another row)", () => {
    const sealed = sealSecret("bí mật", key, "msg-1");
    expect(() => openSecret(sealed, key, "msg-2")).toThrow();
  });

  it("throws when the ciphertext was tampered with", () => {
    const sealed = sealSecret("bí mật", key, "msg-1");
    const body = Buffer.from(sealed.slice(3), "base64url");
    body[body.length - 1] = (body[body.length - 1] ?? 0) ^ 1;
    expect(() => openSecret(`v1.${body.toString("base64url")}`, key, "msg-1")).toThrow();
  });

  it("throws on malformed or unknown-version values", () => {
    expect(() => openSecret("not-a-secret", key, "msg-1")).toThrow();
    expect(() => openSecret("v9.AAAA", key, "msg-1")).toThrow();
    expect(() => openSecret("v1.AAAA", key, "msg-1")).toThrow();
  });
});

describe("parseEncryptionKey / loadEncryptionKey", () => {
  it("accepts exactly 32 bytes and rejects other lengths", () => {
    expect(parseEncryptionKey(generateEncryptionKey()).length).toBe(32);
    expect(() => parseEncryptionKey(Buffer.alloc(16).toString("base64"))).toThrow();
    expect(() => parseEncryptionKey("")).toThrow();
  });

  it("prefers the secret file over the environment value, trimming the trailing newline", () => {
    const fileKey = generateEncryptionKey();
    const loaded = loadEncryptionKey(
      { value: generateEncryptionKey(), file: "/run/secrets/chat_key" },
      "CHAT_ENCRYPTION_KEY",
      (path) => (path === "/run/secrets/chat_key" ? `${fileKey}\n` : ""),
    );
    expect(loaded.equals(parseEncryptionKey(fileKey))).toBe(true);
  });

  it("falls back to the value and refuses to run without any key", () => {
    const value = generateEncryptionKey();
    expect(loadEncryptionKey({ value }, "K").equals(parseEncryptionKey(value))).toBe(true);
    expect(() => loadEncryptionKey({}, "K")).toThrow(/K/);
    expect(() => loadEncryptionKey({ value: "  " }, "K")).toThrow(/K/);
  });
});
