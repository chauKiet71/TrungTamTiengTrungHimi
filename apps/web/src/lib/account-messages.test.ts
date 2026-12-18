/**
 * [VI] Test chữ của màn hình quản lý tài khoản (G1-11): mọi lỗi đều có lời nhắn, "không bị khóa" nói đúng theo thao
 *      tác, mật khẩu tạm không bao giờ nằm trong câu chữ, lỗi tạo tài khoản trỏ đúng ô nhập.
 * [EN] Copy tests for the account administration screens (G1-11): every failure has a notice, "not locked" reads right
 *      per action, the temporary password never appears inside text, creation failures point at the right field.
 * @req 3A, 10
 */
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_OPS,
  OP_COPY,
  fieldForCreateFailure,
  minutesLeft,
  noticeForCreateFailure,
  noticeForOpDone,
  noticeForOpFailure,
  noticeForRegenerateFailure,
  type AccountOpFailure,
  type CreateAccountFailure,
} from "./account-messages";

const OP_FAILURES: AccountOpFailure["reason"][] = [
  "forbidden",
  "not_found",
  "self",
  "already_locked",
  "deactivated",
  "last_owner",
  "invalid_reason",
  "not_locked",
  "not_enabled",
  "invalid_op",
  "unavailable",
];

describe("account actions", () => {
  it("names the person in every confirmation and has a notice for every failure", () => {
    for (const op of ACCOUNT_OPS) {
      expect(OP_COPY[op].confirmTitle("Cô Mai")).toContain("Cô Mai");
      for (const reason of OP_FAILURES) {
        expect(noticeForOpFailure(op, { reason }).title.length).toBeGreaterThan(0);
      }
    }
  });

  it("explains 'not locked' differently for an account unlock and an early sign-in unlock", () => {
    expect(noticeForOpFailure("unlock", { reason: "not_locked" }).title).not.toBe(
      noticeForOpFailure("clear-sign-in-lock", { reason: "not_locked" }).title,
    );
  });

  it("never puts the temporary password into the notice text", () => {
    const notice = noticeForOpDone(
      { op: "reset-password", temporaryPassword: "abcd-efgh-jkmn", sessionsEnded: 2 },
      "Cô Mai",
    );
    expect(`${notice.title} ${notice.body ?? ""}`).not.toContain("abcd-efgh-jkmn");
    expect(notice.body).toContain("2 phiên");
  });

  it("tells whether an unlocked minor can sign in yet", () => {
    expect(
      noticeForOpDone({ op: "unlock", restoredStatus: "PENDING_CONSENT" }, "Em Na").body,
    ).toContain("chờ phụ huynh");
    expect(noticeForOpDone({ op: "unlock", restoredStatus: "ACTIVE" }, "Em Na").body).toContain(
      "đăng nhập được ngay",
    );
  });
});

describe("account creation", () => {
  const failures: CreateAccountFailure[] = [
    { reason: "forbidden" },
    { reason: "invalid_role" },
    { reason: "invalid_name" },
    { reason: "invalid_username" },
    { reason: "invalid_branch" },
    { reason: "invalid_birth_date" },
    { reason: "guardian_required" },
    { reason: "invalid_guardian" },
    { reason: "invalid_guardian_phone" },
    { reason: "student_needs_profile" },
    { reason: "unavailable" },
    { reason: "username_taken", suggestion: "hv.an2" },
  ];

  it("has a notice for every failure and offers the free name when one is taken", () => {
    for (const failure of failures) expect(noticeForCreateFailure(failure).title).toBeTruthy();
    expect(
      noticeForCreateFailure({ reason: "username_taken", suggestion: "hv.an2" }).body,
    ).toContain("hv.an2");
  });

  it("points each failure at the field to fix", () => {
    expect(fieldForCreateFailure({ reason: "username_taken", suggestion: "x" })).toBe("username");
    expect(fieldForCreateFailure({ reason: "invalid_guardian_phone" })).toBe("guardianPhone");
    expect(fieldForCreateFailure({ reason: "invalid_birth_date" })).toBe("dateOfBirth");
    expect(fieldForCreateFailure({ reason: "unavailable" })).toBeUndefined();
  });
});

describe("recovery code regeneration", () => {
  it("warns about the lock only when two or fewer tries are left", () => {
    expect(
      noticeForRegenerateFailure({ reason: "wrong_code", failuresLeft: 4 }).body,
    ).not.toContain("15 phút");
    expect(noticeForRegenerateFailure({ reason: "wrong_code", failuresLeft: 2 }).body).toContain(
      "15 phút",
    );
  });

  it("rounds waiting time up to whole minutes, at least one", () => {
    expect(minutesLeft(1)).toBe("1 phút");
    expect(minutesLeft(61)).toBe("2 phút");
    expect(noticeForRegenerateFailure({ reason: "locked_out", retryAfterSeconds: 840 }).body).toBe(
      "Thử lại sau 14 phút.",
    );
  });
});
