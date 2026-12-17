/**
 * [VI] Test lời nhắn màn hình đồng ý phụ huynh: thời gian chờ đổi đơn vị đúng, nhắc số lần thử khi gần hết, mọi lỗi
 *      đều có câu tiếng Việt.
 * [EN] Parental consent screen copy tests: wait times use the right unit, attempts left show near the end, every failure
 *      has Vietnamese text.
 * @req 3A
 */
import { describe, expect, it } from "vitest";
import {
  noticeForConfirmFailure,
  noticeForPaperFailure,
  noticeForSendFailure,
} from "./consent-messages";

describe("consent messages", () => {
  it("states resend waits in seconds, minutes or hours", () => {
    expect(
      noticeForSendFailure({ reason: "resend_too_soon", retryAfterSeconds: 42 }).title,
    ).toContain("42 giây");
    expect(noticeForSendFailure({ reason: "daily_limit", retryAfterSeconds: 7200 }).body).toContain(
      "2 giờ",
    );
  });

  it("warns about the last tries only when two or fewer are left", () => {
    expect(noticeForConfirmFailure({ reason: "wrong_code", attemptsLeft: 4 }).body).not.toContain(
      "Còn",
    );
    expect(noticeForConfirmFailure({ reason: "wrong_code", attemptsLeft: 1 }).body).toContain(
      "Còn 1 lần thử",
    );
  });

  it("points to the paper form when SMS cannot be sent", () => {
    expect(noticeForSendFailure({ reason: "sms_unavailable" }).body).toContain("phiếu giấy");
  });

  it("covers every paper form failure with text", () => {
    for (const reason of [
      "invalid_date",
      "file_missing",
      "file_too_large",
      "file_type",
      "forbidden",
      "not_found",
      "not_minor",
      "already_consented",
      "unavailable",
    ] as const) {
      expect(noticeForPaperFailure({ reason }).title.length).toBeGreaterThan(5);
    }
  });
});
