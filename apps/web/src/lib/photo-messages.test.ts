/**
 * [VI] Test chữ ảnh đại diện: đường dẫn ảnh, lời báo đủ cho mọi lý do. / [EN] Avatar copy tests: links, notices.
 * @req 6.1
 */
import { describe, expect, it } from "vitest";
import {
  avatarSrc,
  noticeForPhotoFailure,
  PHOTO_DONE,
  REJECT_REASONS,
  type PhotoFailureReason,
} from "./photo-messages";

describe("photo-messages", () => {
  it("đường dẫn ảnh chỉ có khi có ảnh / photo link only with a photo", () => {
    expect(avatarSrc(null)).toBeNull();
    expect(avatarSrc(undefined)).toBeNull();
    expect(avatarSrc("abc")).toBe("/anh-dai-dien/abc");
  });

  it("mọi lý do đều có lời báo / every reason has a notice", () => {
    const reasons: PhotoFailureReason[] = [
      "forbidden",
      "not_found",
      "file_missing",
      "file_too_large",
      "file_type",
      "reason_required",
      "already_reviewed",
      "unavailable",
    ];
    for (const reason of reasons)
      expect(noticeForPhotoFailure(reason).title.length).toBeGreaterThan(5);
    expect(Object.keys(PHOTO_DONE)).toContain("cho-duyet");
    expect(REJECT_REASONS.every((reason) => reason.length <= 200)).toBe(true);
  });
});
