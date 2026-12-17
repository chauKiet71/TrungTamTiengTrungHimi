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
  noticeForTwoFactorFailure,
  groupSecret,
  type PasswordStepFailure,
  type TermsStepFailure,
  type TwoFactorFailure,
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

describe("noticeForTwoFactorFailure", () => {
  it("warns about the lock only when two tries or fewer are left", () => {
    expect(noticeForTwoFactorFailure({ reason: "wrong_code", failuresLeft: 4 }).body).not.toContain(
      "Còn",
    );
    expect(noticeForTwoFactorFailure({ reason: "wrong_code", failuresLeft: 2 }).body).toContain(
      "Còn 2 lần thử",
    );
  });

  it("speaks about recovery codes when the user is typing one", () => {
    const failure: TwoFactorFailure = { reason: "wrong_code", failuresLeft: 4 };
    expect(noticeForTwoFactorFailure(failure, true).title).toContain("Mã dự phòng");
    expect(noticeForTwoFactorFailure({ reason: "invalid_input" }, true).title).toContain(
      "xxxx-xxxx-xxxx",
    );
  });

  it("rounds the lock up to whole minutes", () => {
    expect(
      noticeForTwoFactorFailure({ reason: "locked_out", retryAfterSeconds: 61 }).body,
    ).toContain("2 phút");
  });
});

describe("groupSecret", () => {
  it("splits the secret into groups of four", () => {
    expect(groupSecret("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")).toBe(
      "ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567",
    );
    expect(groupSecret("ABCDEF")).toBe("ABCD EF");
  });
});
