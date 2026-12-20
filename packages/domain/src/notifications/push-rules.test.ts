/**
 * [VI] Test luật thông báo đẩy: không lộ nội dung, chỉ đường dẫn trong app, kiểm dữ liệu đăng ký.
 * [EN] Push rule tests: no content leaks, in-app links only, subscription validation.
 * @req 4O, 13
 */
import { describe, expect, it } from "vitest";
import { NOTIFICATION_KINDS } from "./rules";
import { parsePushSubscription, PUSH_FALLBACK_URL, PUSH_LINE, pushPayload } from "./push-rules";

const KEYS = {
  p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
  auth: "tBHItJI5svbpez7KI4CCXg",
};

describe("Luật push / Push rules", () => {
  it("carries a generic line per kind and never the content", () => {
    for (const kind of NOTIFICATION_KINDS) {
      const payload = pushPayload(kind, "/hoc-phi");
      expect(payload).toEqual({
        title: "Himi Chinese",
        body: PUSH_LINE[kind],
        url: "/hoc-phi",
        tag: kind,
      });
      expect(payload.body).not.toMatch(/\d/);
    }
  });

  it("tin chat chỉ có tên người gửi, không nội dung / chat pushes carry only the sender name", () => {
    expect(pushPayload("CHAT_MESSAGE", "/tin-nhan/abc", "Cô Lan")).toEqual({
      title: "Himi Chinese",
      body: "Bạn có tin nhắn mới từ Cô Lan.",
      url: "/tin-nhan/abc",
      tag: "CHAT_MESSAGE",
    });
    expect(pushPayload("CHAT_MESSAGE", null, "  ").body).toBe(PUSH_LINE.CHAT_MESSAGE);
    // [VI] Tên chỉ dùng cho tin chat. / [EN] The name is only used for chat.
    expect(pushPayload("GENERAL", null, "Cô Lan").body).toBe(PUSH_LINE.GENERAL);
  });

  it("only links inside the app", () => {
    expect(pushPayload("GENERAL", null).url).toBe(PUSH_FALLBACK_URL);
    expect(pushPayload("GENERAL", "https://evil.example/x").url).toBe(PUSH_FALLBACK_URL);
    expect(pushPayload("GENERAL", "//evil.example").url).toBe(PUSH_FALLBACK_URL);
  });

  it("accepts browser subscriptions and refuses malformed ones", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc:def";
    expect(parsePushSubscription({ endpoint, keys: KEYS, expirationTime: null })).toEqual({
      endpoint,
      ...KEYS,
    });
    expect(parsePushSubscription({ endpoint: "http://push.example/x", keys: KEYS })).toBeNull();
    expect(parsePushSubscription({ endpoint: "không phải địa chỉ", keys: KEYS })).toBeNull();
    expect(parsePushSubscription({ endpoint, keys: { ...KEYS, auth: "ngắn" } })).toBeNull();
    expect(parsePushSubscription({ endpoint, keys: { ...KEYS, p256dh: "a b" } })).toBeNull();
    expect(
      parsePushSubscription({ endpoint: `https://x.example/${"a".repeat(1000)}`, keys: KEYS }),
    ).toBeNull();
    expect(parsePushSubscription(null)).toBeNull();
  });
});
