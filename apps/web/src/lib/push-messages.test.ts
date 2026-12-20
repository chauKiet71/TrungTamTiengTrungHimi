/**
 * [VI] Kiểm thử chữ và hàm thuần của nút bật push. / [EN] Tests for the push switch copy and helpers.
 * @req 4O
 */
import { describe, expect, it } from "vitest";
import { PUSH_STATE_TEXT, vapidKeyBytes } from "./push-messages";

describe("vapidKeyBytes", () => {
  it("giải mã base64url không đệm", () => {
    // [VI] "-_8" là base64url của 0xfb 0xff. / [EN] "-_8" is the base64url of 0xfb 0xff.
    expect([...vapidKeyBytes("-_8")]).toEqual([0xfb, 0xff]);
    expect([...vapidKeyBytes("AQID")]).toEqual([1, 2, 3]);
  });

  it("khóa P-256 công khai dài 65 byte", () => {
    const key = Buffer.from(new Uint8Array(65).fill(4)).toString("base64url");
    expect(vapidKeyBytes(key)).toHaveLength(65);
  });
});

describe("PUSH_STATE_TEXT", () => {
  it("có câu cho mọi trạng thái", () => {
    for (const text of Object.values(PUSH_STATE_TEXT)) expect(text.length).toBeGreaterThan(10);
  });
});
