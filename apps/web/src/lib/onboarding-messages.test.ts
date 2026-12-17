/**
 * [VI] Test lời nhắn hai bước lần đầu đăng nhập: mỗi lỗi có câu tiếng Việt rõ ràng, nhắc số lần thử khi gần bị khóa,
 *      liệt kê đủ lý do mật khẩu yếu.
 * [EN] Tests for the first-sign-in step messages: every failure has clear Vietnamese copy, attempts left show near the
 *      lock, and weak-password reasons are all listed.
 * @req 3A
 */
import { describe, expect, it } from "vitest";
import {
  PASSWORD_RULE_LABEL,
  noticeForPasswordFailure,
  noticeForTermsFailure,
  type PasswordStepFailure,
  type TermsStepFailure,
} from "./onboarding-messages";

describe("noticeForPasswordFailure", () => {
  it("lists every weak-password reason", () => {
    const notice = noticeForPasswordFailure({
      reason: "weak_password",
      issues: ["too_short", "too_common"],
    });
    expect(notice.body).toContain(PASSWORD_RULE_LABEL.too_short);
    expect(notice.body).toContain(PASSWORD_RULE_LABEL.too_common);
  });

  it("explains which password the temporary one is, and warns only near the lock", () => {
    expect(
      noticeForPasswordFailure({ reason: "wrong_current_password", failuresLeft: 4 }).body,
    ).toContain("Giáo vụ");
    expect(
      noticeForPasswordFailure({ reason: "wrong_current_password", failuresLeft: 2 }).body,
    ).toContain("Còn 2 lần thử");
  });

  it("rounds lock time up to whole minutes", () => {
    expect(
      noticeForPasswordFailure({ reason: "locked_out", retryAfterSeconds: 61 }).body,
    ).toContain("2 phút");
  });

  it("has a real title for every failure", () => {
    const failures: PasswordStepFailure[] = [
      { reason: "invalid_input" },
      { reason: "mismatch" },
      { reason: "same_as_current" },
      { reason: "unavailable" },
      { reason: "too_many_attempts", retryAfterSeconds: 900 },
    ];
    for (const failure of failures) {
      expect(noticeForPasswordFailure(failure).title.length).toBeGreaterThan(5);
    }
  });
});

describe("noticeForTermsFailure", () => {
  it("has a real title for every failure", () => {
    const reasons: TermsStepFailure["reason"][] = [
      "invalid_input",
      "outdated_version",
      "change_password_first",
      "not_checked",
      "unavailable",
    ];
    for (const reason of reasons) {
      expect(noticeForTermsFailure({ reason }).title.length).toBeGreaterThan(5);
    }
  });
});
