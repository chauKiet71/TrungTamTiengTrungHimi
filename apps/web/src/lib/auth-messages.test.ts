/**
 * [VI] Test chữ trên màn hình đăng nhập: chuyển hướng an toàn, lý do hết phiên khứ hồi qua URL, câu báo lỗi không lộ
 *      tên đăng nhập nào có thật, chỉ báo số lần thử khi còn ≤ 2.
 * [EN] Tests for sign-in screen copy: safe redirects, end reasons round-tripping through the URL, error copy that never
 *      reveals which usernames exist, and attempts-left shown only at 2 or fewer.
 * @req 3A, 9
 */
import { describe, expect, it } from "vitest";
import {
  endReasonToParam,
  noticeForFailure,
  noticeForParam,
  safeNextPath,
  type EndReason,
} from "./auth-messages";

describe("safeNextPath", () => {
  it("keeps internal paths with their query", () => {
    expect(safeNextPath("/lop/12?tab=diem")).toBe("/lop/12?tab=diem");
  });

  it.each([
    ["https://evil.example"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    ["/ok\nSet-Cookie: x"],
    ["/dang-nhap"],
    ["/dang-nhap?tiep=/"],
    [undefined],
    [42],
    [`/${"a".repeat(600)}`],
  ])("falls back to / for %j", (raw) => {
    expect(safeNextPath(raw)).toBe("/");
  });
});

describe("end reason notices", () => {
  const reasons: EndReason[] = [
    "SIGNED_OUT",
    "IDLE",
    "EXPIRED",
    "ACCOUNT_LOCKED",
    "ACCOUNT_DEACTIVATED",
    "PASSWORD_CHANGED",
    "PASSWORD_RESET",
    "TWO_FACTOR_RESET",
  ];

  it("round-trips every reason through its URL parameter", () => {
    for (const reason of reasons) expect(noticeForParam(endReasonToParam(reason))).toBeDefined();
    expect(endReasonToParam("IDLE")).toBe("het-phien");
  });

  it("shows nothing for unknown or missing parameters", () => {
    expect(noticeForParam(undefined)).toBeUndefined();
    expect(noticeForParam("<script>")).toBeUndefined();
  });
});

describe("sign-in failure notices", () => {
  it("uses one sentence for wrong name and wrong password, and warns only near the lock", () => {
    const early = noticeForFailure({ reason: "invalid_credentials", failuresLeft: 4 });
    expect(early.title).toBe("Tên đăng nhập hoặc mật khẩu không đúng.");
    expect(early.body).toBeUndefined();
    expect(noticeForFailure({ reason: "invalid_credentials", failuresLeft: 2 }).body).toContain(
      "Còn 2 lần thử",
    );
  });

  it("rounds the lock time up to whole minutes, at least one", () => {
    expect(noticeForFailure({ reason: "locked_out", retryAfterSeconds: 900 }).body).toContain(
      "15 phút",
    );
    expect(noticeForFailure({ reason: "locked_out", retryAfterSeconds: 61 }).body).toContain(
      "2 phút",
    );
    expect(noticeForFailure({ reason: "locked_out", retryAfterSeconds: 5 }).body).toContain(
      "1 phút",
    );
  });

  it("blames the network, not the account, when one network fails too often", () => {
    const notice = noticeForFailure({ reason: "too_many_attempts", retryAfterSeconds: 600 });
    expect(notice.title).toContain("mạng này");
    expect(notice.body).toContain("10 phút");
  });

  it("explains a minor waiting for parental consent", () => {
    expect(noticeForFailure({ reason: "pending_consent" }).body).toContain("phụ huynh");
  });
});
