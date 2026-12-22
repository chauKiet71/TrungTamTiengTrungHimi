/**
 * [VI] Use case đăng nhập, kiểm phiên, đăng xuất (3A, G1-07). Đăng nhập chạy trước khi có actor nên không gọi policy;
 *      mọi use case khác của module (G1-08 trở đi) gọi policy ở dòng đầu như ADR-0002.
 *      Không lộ tên đăng nhập nào có thật: tên sai và mật khẩu sai trả cùng một lỗi, cùng thời gian (vẫn chạy argon2),
 *      và cùng bị đếm khóa. Chỉ sau khi mật khẩu đúng mới nói tài khoản đang chờ phụ huynh, bị khóa hay đã nghỉ.
 * [EN] Sign-in, session lookup and sign-out use cases (3A, G1-07). Sign-in runs before there is an actor, so it does not
 *      call policy; every other use case in this module (G1-08 on) calls policy first, as ADR-0002 requires.
 *      Usernames are never revealed: an unknown name and a wrong password get the same error in the same time (argon2
 *      still runs) and count towards the same lock. Only after a correct password does it say the account awaits
 *      parental consent, is locked or has been deactivated.
 *      Đổi mật khẩu và đồng ý điều khoản (G1-08) chỉ tác động lên chính tài khoản đang đăng nhập (lấy từ phiên, không
 *      nhận userId từ ngoài), nên không cần luật policy riêng; mỗi việc ghi audit log trong cùng transaction.
 * [EN] Password change and terms acceptance (G1-08) only touch the signed-in account (taken from the session, never a
 *      userId from outside), so they need no policy rule; each is audited in the same transaction.
 *      2FA (G1-09) cũng vậy: bật, nhập mã, dùng mã dự phòng đều cho chính tài khoản trong phiên. Bí mật TOTP được mã hóa
 *      AES-GCM bằng khóa trong biến môi trường trước khi vào DB; mã dự phòng chỉ lưu hash.
 * [EN] 2FA (G1-09) likewise: setup, code entry and recovery codes all act on the session's own account. The TOTP secret
 *      is AES-GCM encrypted with a key from the environment before it reaches the DB; recovery codes are stored hashed.
 * @req 3A
 * @see ADR-0002, ADR-0005
 */
import { recordAudit } from "@ttt/audit";
import { toSearchText, type Role } from "@ttt/shared";
import {
  generateRecoveryCodes,
  generateSessionToken,
  generateTotpSecret,
  hashPassword,
  hashRecoveryCode,
  hashSessionToken,
  isWellFormedSessionToken,
  normalizeRecoveryCode,
  openSecret,
  passwordNeedsRehash,
  sealSecret,
  totpUri,
  verifyPassword,
  verifyTotp,
} from "@ttt/crypto";
import type { Transact } from "../kernel/runtime";
import { checkNewPassword, type PasswordIssue } from "./password-policy";
import * as repo from "./repo";
import type { AccountsDb, SessionEndReason } from "./repo";

export type { SessionEndReason };
import {
  ABSOLUTE_SESSION_SECONDS,
  hasAdminRole,
  idleTimeoutSecondsFor,
  normalizeUsername,
  requiresTwoFactor,
  sessionClockState,
  shouldTouch,
  TOTP_ISSUER,
} from "./rules";
import {
  AcceptTermsInput,
  ChangePasswordInput,
  ConfirmTwoFactorInput,
  SignInInput,
  VerifyTwoFactorInput,
} from "./schema";
import { TERMS_VERSION } from "./terms";
import type { LoginThrottle } from "./throttle";
import { toSessionView, type SessionView } from "./views";

/** [VI] Phụ thuộc của module, truyền vào để test thay được. / [EN] Module dependencies, injected so tests can swap them. */
export interface AccountsDeps {
  db: AccountsDb;
  /** [VI] Mở transaction cho việc ghi nhiều bảng kèm audit. / [EN] Opens a transaction for multi-table writes plus audit. */
  transact: Transact;
  throttle: LoginThrottle;
  /** [VI] Khóa 32 byte mã hóa bí mật TOTP. / [EN] 32-byte key that encrypts TOTP secrets. */
  twoFactorKey: Buffer;
  now: () => Date;
}

/** [VI] Kết quả đăng nhập. / [EN] Sign-in outcome. */
export type SignInResult =
  | { ok: true; token: string; session: SessionView }
  | { ok: false; reason: "invalid_input" }
  | { ok: false; reason: "invalid_credentials"; failuresLeft: number }
  | { ok: false; reason: "locked_out"; retryAfterSeconds: number }
  | { ok: false; reason: "too_many_attempts"; retryAfterSeconds: number }
  | {
      ok: false;
      reason: "pending_consent" | "account_locked" | "account_deactivated" | "no_role";
    };

/** [VI] Kết quả tra phiên từ cookie. / [EN] Outcome of looking up a session from its cookie. */
export type SessionLookup =
  | { status: "active"; session: SessionView }
  | { status: "ended"; reason: SessionEndReason }
  | { status: "none" };

// [VI] Hash giả để tên không tồn tại vẫn tốn đúng thời gian argon2 như tên có thật.
// [EN] Decoy hash so an unknown username costs the same argon2 time as a real one.
let decoyHash: Promise<string> | undefined;
const getDecoyHash = () => (decoyHash ??= hashPassword(generateSessionToken()));

/**
 * [VI] Đăng nhập bằng tên và mật khẩu. Thành công thì trả token (đặt vào cookie) và view của phiên.
 * [EN] Signs in with username and password. On success returns the token (for the cookie) and the session view.
 * @req 3A
 */
export async function signIn(deps: AccountsDeps, rawInput: SignInInput): Promise<SignInResult> {
  const parsed = SignInInput.safeParse(rawInput);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;
  const username = normalizeUsername(input.username);

  // [VI] Giữ chỗ trước khi chạy argon2: lần thử thứ 6 trở đi bị từ chối dù gửi cùng lúc với 5 lần trước.
  // [EN] Reserve before running argon2: attempt 6 onwards is refused even when sent alongside the first five.
  const gate = await deps.throttle.reserve(username, input.ipAddress);
  if (!gate.allowed) {
    return gate.scope === "network"
      ? { ok: false, reason: "too_many_attempts", retryAfterSeconds: gate.retryAfterSeconds }
      : { ok: false, reason: "locked_out", retryAfterSeconds: gate.retryAfterSeconds };
  }

  const user = await repo.findUserForSignIn(deps.db, username);
  const passwordOk = user
    ? await verifyPassword(user.passwordHash, input.password)
    : await verifyPassword(await getDecoyHash(), input.password).then(() => false);

  if (!user || !passwordOk) {
    const state = await deps.throttle.recordFailure(username, gate.attempt);
    // [VI] Tài khoản Chủ TT/Giáo vụ vừa bị khóa do sai 5 lần: ghi audit để Chủ TT thấy (G1-11, có thể có người dò mật khẩu).
    // [EN] An owner/staff account just got locked after 5 failures: audit it so owners can see (G1-11, possible guessing).
    if (state.locked && user && hasAdminRole(user.roleGrants.map((grant) => grant.role))) {
      const lockedUserId = user.id;
      await deps.transact((tx) =>
        recordAudit(tx, {
          actor: { kind: "system", job: "accounts.signIn" },
          action: "account.signInLockedOut",
          resource: { type: "User", id: lockedUserId },
          ip: input.ipAddress,
          metadata: { lockSeconds: state.retryAfterSeconds },
        }),
      );
    }
    return state.locked
      ? { ok: false, reason: "locked_out", retryAfterSeconds: state.retryAfterSeconds }
      : { ok: false, reason: "invalid_credentials", failuresLeft: state.failuresLeft };
  }
  await deps.throttle.succeeded(username, input.ipAddress);

  if (user.status === "PENDING_CONSENT") return { ok: false, reason: "pending_consent" };
  if (user.status === "LOCKED") return { ok: false, reason: "account_locked" };
  if (user.status === "DEACTIVATED") return { ok: false, reason: "account_deactivated" };
  if (user.roleGrants.length === 0) return { ok: false, reason: "no_role" };

  const now = deps.now();
  const token = generateSessionToken();
  const idleTimeoutSeconds = idleTimeoutSecondsFor(user.roleGrants.map((grant) => grant.role));
  const created = await repo.insertSession(deps.db, {
    tokenHash: hashSessionToken(token),
    userId: user.id,
    idleTimeoutSeconds,
    now,
    expiresAt: new Date(now.getTime() + ABSOLUTE_SESSION_SECONDS * 1000),
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });
  const rehashed = passwordNeedsRehash(user.passwordHash)
    ? await hashPassword(input.password)
    : undefined;
  await repo.markSignedIn(deps.db, user.id, now, rehashed);

  return { ok: true, token, session: toSessionView({ ...created, user }) };
}

/**
 * [VI] Tra phiên từ token trong cookie. Hết hạn hoặc quá thời gian chờ thì thu hồi ngay và báo lý do.
 *      `touch: true` khi người dùng thật sự thao tác (tải trang, bấm nút); yêu cầu chạy nền thì để false
 *      để chúng không giữ phiên sống mãi.
 * [EN] Looks up the session behind a cookie token. Expired or idle sessions are revoked on the spot with a reason.
 *      Use `touch: true` for real user activity (page loads, clicks); background requests pass false so they
 *      cannot keep a session alive forever.
 * @req 3A
 */
export async function resolveSession(
  deps: AccountsDeps,
  token: string | undefined,
  options: { touch: boolean },
): Promise<SessionLookup> {
  if (!token || !isWellFormedSessionToken(token)) return { status: "none" };
  const tokenHash = hashSessionToken(token);
  const now = deps.now();

  const record = await repo.findLiveSession(deps.db, tokenHash);
  if (!record) {
    const reason = await repo.findEndReason(deps.db, tokenHash);
    return reason ? { status: "ended", reason } : { status: "none" };
  }

  const endReason = endReasonFor(record, now);
  if (endReason) {
    await repo.revokeSession(deps.db, { id: record.id }, endReason, now);
    return { status: "ended", reason: endReason };
  }

  if (options.touch && shouldTouch(record.lastSeenAt, now)) {
    await repo.touchSession(deps.db, record.id, now);
    return { status: "active", session: toSessionView(record, now) };
  }
  return { status: "active", session: toSessionView(record) };
}

/**
 * [VI] Phiên phải kết thúc không, vì sao: tài khoản không còn hoạt động, hết hạn, hoặc không hoạt động quá lâu.
 * [EN] Whether and why a session must end: the account is no longer active, it expired, or it sat idle too long.
 */
function endReasonFor(
  record: { userStatus: string; lastSeenAt: Date; expiresAt: Date; idleTimeoutSeconds: number },
  now: Date,
): SessionEndReason | null {
  if (record.userStatus === "LOCKED") return "ACCOUNT_LOCKED";
  if (record.userStatus !== "ACTIVE") return "ACCOUNT_DEACTIVATED";
  const clock = sessionClockState(record, now);
  if (clock === "expired") return "EXPIRED";
  if (clock === "idle") return "IDLE";
  return null;
}

/**
 * [VI] Đăng xuất: thu hồi phiên của token này. Token rác hoặc đã thu hồi thì bỏ qua.
 *      `IDLE` khi trình duyệt tự đăng xuất vì người dùng không thao tác (đồng hồ phía trình duyệt chạy trước máy chủ).
 * [EN] Signs out: revokes the session behind this token. Junk or already-revoked tokens are ignored.
 *      `IDLE` when the browser signs out on its own after inactivity (the browser timer fires before the server's).
 * @req 3A
 */
export async function signOut(
  deps: AccountsDeps,
  token: string | undefined,
  reason: "SIGNED_OUT" | "IDLE" = "SIGNED_OUT",
): Promise<void> {
  if (!token || !isWellFormedSessionToken(token)) return;
  await repo.revokeSession(deps.db, { tokenHash: hashSessionToken(token) }, reason, deps.now());
}

/**
 * [VI] Thu hồi mọi phiên của một tài khoản. G1-11 gọi trong cùng transaction khi khóa hoặc vô hiệu tài khoản
 *      (ADR-0003, account.locked); G1-08 gọi khi đổi mật khẩu, giữ lại phiên hiện tại.
 * [EN] Revokes every session of an account. G1-11 calls it inside the same transaction when locking or deactivating
 *      (ADR-0003, account.locked); G1-08 calls it on a password change, keeping the current session.
 * @req 3A
 */
export function revokeAllSessions(
  deps: Pick<AccountsDeps, "db" | "now">,
  userId: string,
  reason: Exclude<SessionEndReason, "IDLE" | "EXPIRED">,
  exceptSessionId?: string,
): Promise<number> {
  return repo.revokeUserSessions(deps.db, userId, reason, deps.now(), exceptSessionId);
}

/** [VI] Kết quả đổi mật khẩu. / [EN] Password change outcome. */
export type ChangePasswordResult =
  | { ok: true; otherSessionsEnded: number }
  | { ok: false; reason: "no_session" }
  | { ok: false; reason: "invalid_input" | "same_as_current" }
  | { ok: false; reason: "weak_password"; issues: PasswordIssue[] }
  | { ok: false; reason: "wrong_current_password"; failuresLeft: number }
  | { ok: false; reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number };

/**
 * [VI] Đổi mật khẩu của chính mình (bắt buộc ở lần đăng nhập đầu, 3A). Phải nhập đúng mật khẩu hiện tại, và lần nhập
 *      sai bị đếm chung bộ đếm với đăng nhập, nên form này không thành chỗ dò mật khẩu. Đổi xong thì mọi phiên khác của
 *      tài khoản kết thúc, phiên đang dùng giữ lại.
 * [EN] Changes one's own password (mandatory on first sign-in, 3A). The current password is required, and wrong
 *      attempts share the sign-in counter, so this form cannot be used to guess passwords. Afterwards every other
 *      session of the account ends; the current one stays.
 * @req 3A, 9
 */
export async function changePassword(
  deps: AccountsDeps,
  token: string | undefined,
  rawInput: ChangePasswordInput,
): Promise<ChangePasswordResult> {
  const parsed = ChangePasswordInput.safeParse(rawInput);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;

  const lookup = await resolveSession(deps, token, { touch: true });
  if (lookup.status !== "active") return { ok: false, reason: "no_session" };
  const { user, sessionId } = lookup.session;

  const issues = checkNewPassword(input.newPassword, user.username);
  if (issues.length > 0) return { ok: false, reason: "weak_password", issues };

  const gate = await deps.throttle.reserve(user.username, input.ipAddress);
  if (!gate.allowed) {
    return {
      ok: false,
      reason: gate.scope === "network" ? "too_many_attempts" : "locked_out",
      retryAfterSeconds: gate.retryAfterSeconds,
    };
  }
  const account = await repo.findPasswordHash(deps.db, user.id);
  if (!account || !(await verifyPassword(account.passwordHash, input.currentPassword))) {
    const state = await deps.throttle.recordFailure(user.username, gate.attempt);
    return state.locked
      ? { ok: false, reason: "locked_out", retryAfterSeconds: state.retryAfterSeconds }
      : { ok: false, reason: "wrong_current_password", failuresLeft: state.failuresLeft };
  }
  await deps.throttle.succeeded(user.username, input.ipAddress);

  if (await verifyPassword(account.passwordHash, input.newPassword)) {
    return { ok: false, reason: "same_as_current" };
  }
  const newHash = await hashPassword(input.newPassword);
  const now = deps.now();

  const otherSessionsEnded = await deps.transact(async (tx) => {
    await repo.updatePassword(tx, user.id, newHash, now);
    const ended = await repo.revokeUserSessions(tx, user.id, "PASSWORD_CHANGED", now, sessionId);
    await recordAudit(tx, {
      actor: { kind: "user", userId: user.id, role: primaryRole(user.roles) },
      action: "account.passwordChanged",
      resource: { type: "User", id: user.id },
      ip: input.ipAddress,
      metadata: { firstSignIn: account.mustChangePassword, otherSessionsEnded: ended },
    });
    return ended;
  });
  return { ok: true, otherSessionsEnded };
}

/** [VI] Kết quả đồng ý điều khoản. / [EN] Terms acceptance outcome. */
export type AcceptTermsResult =
  | { ok: true }
  | { ok: false; reason: "no_session" }
  | { ok: false; reason: "invalid_input" | "outdated_version" | "change_password_first" };

/**
 * [VI] Ghi nhận người dùng đồng ý điều khoản (3A). Chỉ nhận đúng phiên bản hiện hành, để không ai "đồng ý" một bản cũ
 *      đang mở ở tab khác. Phải đổi mật khẩu tạm trước, để lời đồng ý chắc chắn là của chủ tài khoản.
 *      Bấm hai lần không tạo hai dòng.
 * [EN] Records that the user accepts the terms (3A). Only the current version is accepted, so nobody "accepts" an old
 *      copy left open in another tab. The temporary password must be changed first, so the consent surely comes from
 *      the account holder. Pressing twice does not create two rows.
 * @req 3A, 8.2
 */
export async function acceptTerms(
  deps: AccountsDeps,
  token: string | undefined,
  rawInput: AcceptTermsInput,
): Promise<AcceptTermsResult> {
  const parsed = AcceptTermsInput.safeParse(rawInput);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;

  const lookup = await resolveSession(deps, token, { touch: true });
  if (lookup.status !== "active") return { ok: false, reason: "no_session" };
  const { user } = lookup.session;
  if (input.termsVersion !== TERMS_VERSION) return { ok: false, reason: "outdated_version" };
  if (user.pendingSteps.includes("change_password")) {
    return { ok: false, reason: "change_password_first" };
  }

  const now = deps.now();
  await deps.transact(async (tx) => {
    const inserted = await repo.insertTermsAcceptance(tx, {
      userId: user.id,
      termsVersion: TERMS_VERSION,
      acceptedAt: now,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
    if (!inserted) return;
    await recordAudit(tx, {
      actor: { kind: "user", userId: user.id, role: primaryRole(user.roles) },
      action: "account.termsAccepted",
      resource: { type: "User", id: user.id },
      ip: input.ipAddress,
      metadata: { termsVersion: TERMS_VERSION },
    });
  });
  return { ok: true };
}

/** [VI] Kết quả mở màn hình bật 2FA. / [EN] Outcome of opening the 2FA setup screen. */
export type StartTwoFactorSetupResult =
  | { ok: true; secret: string; uri: string; account: string }
  | {
      ok: false;
      reason: "no_session" | "already_enabled" | "not_required" | "finish_previous_steps";
    };

/**
 * [VI] Bắt đầu bật 2FA: tạo bí mật TOTP (hoặc dùng lại bí mật đang chờ, để tải lại trang không làm hỏng mã đã quét),
 *      trả về để vẽ QR. Chỉ cho tài khoản bắt buộc 2FA, sau khi đã đổi mật khẩu và đồng ý điều khoản.
 * [EN] Starts 2FA setup: creates a TOTP secret (or reuses the pending one, so a reload does not break a code already
 *      scanned) and returns it for the QR code. Only for accounts that require 2FA, after the password change and terms.
 * @req 3A
 */
export async function startTwoFactorSetup(
  deps: AccountsDeps,
  token: string | undefined,
): Promise<StartTwoFactorSetupResult> {
  const lookup = await resolveSession(deps, token, { touch: true });
  if (lookup.status !== "active") return { ok: false, reason: "no_session" };
  const { user } = lookup.session;
  if (user.twoFactorEnabled) return { ok: false, reason: "already_enabled" };
  if (!requiresTwoFactor(user.roles)) return { ok: false, reason: "not_required" };
  if (user.pendingSteps[0] !== "setup_two_factor") {
    return { ok: false, reason: "finish_previous_steps" };
  }

  const aad = totpAad(user.id);
  const existing = await repo.findTotp(deps.db, user.id);
  let secret: string;
  if (existing && !existing.confirmedAt) {
    secret = openSecret(existing.secretBox, deps.twoFactorKey, aad);
  } else {
    secret = generateTotpSecret();
    const sealed = sealSecret(secret, deps.twoFactorKey, aad);
    await repo.savePendingTotp(deps.db, user.id, sealed, deps.now());
  }
  return {
    ok: true,
    secret,
    uri: totpUri({ secret, account: user.username, issuer: TOTP_ISSUER }),
    account: user.username,
  };
}

/** [VI] Kết quả bật 2FA. / [EN] Outcome of turning 2FA on. */
export type ConfirmTwoFactorResult =
  | { ok: true; recoveryCodes: string[] }
  | { ok: false; reason: "no_session" }
  | { ok: false; reason: "already_enabled" }
  | { ok: false; reason: "invalid_input" | "not_started" }
  | { ok: false; reason: "wrong_code"; failuresLeft: number }
  | { ok: false; reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number };

/**
 * [VI] Bật 2FA: người dùng nhập mã đầu tiên từ ứng dụng để chứng minh đã quét đúng. Đúng thì bật, tạo 10 mã dự phòng
 *      (trả về đúng một lần, DB chỉ giữ hash), và phiên hiện tại tính là đã xác minh. Các phiên khác của tài khoản từ
 *      giờ phải nhập mã. Sai 5 lần thì khóa 15 phút như đăng nhập.
 * [EN] Turns 2FA on: the user enters the first code from the app to prove the scan worked. On success 2FA is enabled,
 *      10 recovery codes are created (returned exactly once, the DB keeps only hashes) and the current session counts as
 *      verified. Other sessions of the account must now enter a code. 5 wrong codes lock for 15 minutes, as at sign-in.
 * @req 3A, 9
 */
export async function confirmTwoFactorSetup(
  deps: AccountsDeps,
  token: string | undefined,
  rawInput: ConfirmTwoFactorInput,
): Promise<ConfirmTwoFactorResult> {
  const parsed = ConfirmTwoFactorInput.safeParse(rawInput);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;

  const lookup = await resolveSession(deps, token, { touch: true });
  if (lookup.status !== "active") return { ok: false, reason: "no_session" };
  const { user, sessionId } = lookup.session;
  if (user.twoFactorEnabled) return { ok: false, reason: "already_enabled" };
  const pending = await repo.findTotp(deps.db, user.id);
  if (!pending || pending.confirmedAt) return { ok: false, reason: "not_started" };

  const throttleKey = twoFactorThrottleKey(user.username);
  const gate = await deps.throttle.reserve(throttleKey, input.ipAddress);
  if (!gate.allowed) return throttled(gate);
  const secret = openSecret(pending.secretBox, deps.twoFactorKey, totpAad(user.id));
  const now = deps.now();
  const step = verifyTotp(secret, input.code, now);
  if (step === null) return wrongCode(deps, throttleKey, gate.attempt);
  await deps.throttle.succeeded(throttleKey, input.ipAddress);

  const recoveryCodes = generateRecoveryCodes();
  const hashes = recoveryCodes.map((code) => hashRecoveryCode(normalizeRecoveryCode(code) ?? code));
  const enabled = await deps.transact(async (tx) => {
    // [VI] Hai tab bấm cùng lúc: chỉ một tab bật được, tab kia báo "đã bật". / [EN] Two tabs at once: only one wins.
    if (!(await repo.confirmTotp(tx, user.id, step, now))) return false;
    await repo.replaceRecoveryCodes(tx, user.id, hashes, now);
    await repo.markSessionTwoFactor(tx, sessionId, now);
    await recordAudit(tx, {
      actor: { kind: "user", userId: user.id, role: primaryRole(user.roles) },
      action: "account.twoFactorEnabled",
      resource: { type: "User", id: user.id },
      ip: input.ipAddress,
      metadata: { recoveryCodesIssued: recoveryCodes.length },
    });
    return true;
  });
  return enabled ? { ok: true, recoveryCodes } : { ok: false, reason: "already_enabled" };
}

/** [VI] Kết quả nhập mã 2FA. / [EN] Outcome of entering a 2FA code. */
export type VerifyTwoFactorResult =
  | { ok: true; method: "totp" }
  | { ok: true; method: "recovery_code"; recoveryCodesLeft: number }
  | { ok: false; reason: "no_session" }
  | { ok: false; reason: "not_enabled" }
  | { ok: false; reason: "invalid_input" }
  | { ok: false; reason: "wrong_code"; failuresLeft: number }
  | { ok: false; reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number };

/**
 * [VI] Nhập mã 2FA cho phiên hiện tại: sau khi đăng nhập, hoặc để xác nhận lại trước thao tác nhạy cảm. Nhận mã 6 số
 *      (mỗi mã chỉ dùng một lần, kể cả khi hai yêu cầu gửi cùng lúc) hoặc mã dự phòng (dùng xong là hết; ghi audit).
 *      Sai 5 lần thì khóa 15 phút; bộ đếm riêng với mật khẩu.
 * [EN] Enters a 2FA code for the current session: after sign-in, or to re-verify before a sensitive operation. Takes a
 *      6-digit code (each usable once, even when two requests race) or a recovery code (spent on use; audited).
 *      5 wrong codes lock for 15 minutes; the counter is separate from the password one.
 * @req 3A, 9
 */
export async function verifyTwoFactor(
  deps: AccountsDeps,
  token: string | undefined,
  rawInput: VerifyTwoFactorInput,
): Promise<VerifyTwoFactorResult> {
  const parsed = VerifyTwoFactorInput.safeParse(rawInput);
  if (!parsed.success) return { ok: false, reason: "invalid_input" };
  const input = parsed.data;

  const lookup = await resolveSession(deps, token, { touch: true });
  if (lookup.status !== "active") return { ok: false, reason: "no_session" };
  const { user, sessionId } = lookup.session;
  const totp = await repo.findTotp(deps.db, user.id);
  if (!totp?.confirmedAt) return { ok: false, reason: "not_enabled" };

  const throttleKey = twoFactorThrottleKey(user.username);
  const gate = await deps.throttle.reserve(throttleKey, input.ipAddress);
  if (!gate.allowed) return throttled(gate);

  const now = deps.now();
  const digits = input.code.replace(/\s/g, "");
  let outcome: VerifyTwoFactorResult | null = null;
  if (/^\d{6}$/.test(digits)) {
    const secret = openSecret(totp.secretBox, deps.twoFactorKey, totpAad(user.id));
    const step = verifyTotp(secret, digits, now, { afterStep: totp.lastUsedStep });
    if (step !== null) {
      outcome = await deps.transact(async (tx) => {
        // [VI] Mã vừa dùng ở yêu cầu khác thì thua. / [EN] Loses if another request just used this code.
        if (!(await repo.recordTotpUse(tx, user.id, step))) return null;
        await repo.markSessionTwoFactor(tx, sessionId, now);
        return { ok: true, method: "totp" } as const;
      });
    }
  } else {
    const normalized = normalizeRecoveryCode(input.code);
    if (normalized) {
      const codeHash = hashRecoveryCode(normalized);
      outcome = await deps.transact(async (tx) => {
        if (!(await repo.spendRecoveryCode(tx, user.id, codeHash, now))) return null;
        await repo.markSessionTwoFactor(tx, sessionId, now);
        const recoveryCodesLeft = await repo.countUnusedRecoveryCodes(tx, user.id);
        await recordAudit(tx, {
          actor: { kind: "user", userId: user.id, role: primaryRole(user.roles) },
          action: "account.recoveryCodeUsed",
          resource: { type: "User", id: user.id },
          ip: input.ipAddress,
          metadata: { recoveryCodesLeft },
        });
        return { ok: true, method: "recovery_code", recoveryCodesLeft } as const;
      });
    }
  }

  if (!outcome) return wrongCode(deps, throttleKey, gate.attempt);
  await deps.throttle.succeeded(throttleKey, input.ipAddress);
  return outcome;
}

/**
 * [VI] Dữ liệu gắn kèm khi mã hóa: bí mật của người này không giải mã được nếu bị chép sang dòng người khác.
 * [EN] Associated data for encryption: one user's secret will not decrypt if copied onto another user's row.
 */
export function totpAad(userId: string): string {
  return `totp:${userId}`;
}

/**
 * [VI] Bộ đếm sai mã 2FA tách khỏi bộ đếm mật khẩu. / [EN] The wrong-2FA-code counter is separate from the password one.
 */
export function twoFactorThrottleKey(username: string): string {
  return `2fa:${username}`;
}

/** [VI] Lỗi khi bộ đếm không cho thử. / [EN] Result when the counter refuses an attempt. */
export function throttled(gate: { scope: "username" | "network"; retryAfterSeconds: number }) {
  return {
    ok: false,
    reason: gate.scope === "network" ? "too_many_attempts" : "locked_out",
    retryAfterSeconds: gate.retryAfterSeconds,
  } as const;
}

/** [VI] Ghi một lần sai mã, trả lỗi tương ứng. / [EN] Records one wrong code and returns the matching error. */
export async function wrongCode(deps: AccountsDeps, throttleKey: string, attempt: number) {
  const state = await deps.throttle.recordFailure(throttleKey, attempt);
  return state.locked
    ? ({ ok: false, reason: "locked_out", retryAfterSeconds: state.retryAfterSeconds } as const)
    : ({ ok: false, reason: "wrong_code", failuresLeft: state.failuresLeft } as const);
}

/**
 * [VI] Vai trò ghi vào audit: vai trò cao nhất (danh sách đã xếp OWNER trước). / [EN] Role for audit: the highest one.
 */
export function primaryRole(roles: readonly Role[]): Role {
  const role = roles[0];
  if (!role) throw new Error("[accounts] phiên không có vai trò / session without a role");
  return role;
}

/**
 * [VI] Gọi từ module students khi đã ghi nhận đồng ý của phụ huynh (G1-10), trong cùng transaction: tài khoản đang
 *      chờ đồng ý chuyển sang hoạt động. Trả true nếu có đổi.
 * [EN] Called by the students module once parental consent is recorded (G1-10), inside the same transaction: an account
 *      awaiting consent becomes active. Returns true if it changed.
 * @req 3A
 */
export function activateAfterParentalConsent(db: AccountsDb, userId: string): Promise<boolean> {
  return repo.activatePendingConsent(db, userId);
}

/**
 * [VI] Gọi từ module students khi HV nghỉ học hoặc hoàn thành (G2-01), và từ module teachers khi GV nghỉ việc (G2-02),
 *      trong cùng transaction: vô hiệu tài khoản và thu hồi mọi phiên, nên người đó bị đăng xuất ngay (bảng vòng đời
 *      mục 5). Trả true nếu có đổi.
 * [EN] Called by the students module when a student drops out or completes (G2-01), and by the teachers module when a
 *      teacher leaves (G2-02), inside the same transaction: deactivates the account and revokes every session, so the
 *      person is signed out at once (lifecycle table, section 5). Returns true if it changed.
 * @req 3B, 3C, 5
 */
export async function deactivateMemberAccount(
  db: AccountsDb,
  userId: string,
  now: Date,
): Promise<boolean> {
  const changed = await repo.deactivateAccount(db, userId, now);
  await repo.revokeUserSessions(db, userId, "ACCOUNT_DEACTIVATED", now);
  return changed;
}

/**
 * [VI] Gọi khi HV đã nghỉ/hoàn thành quay lại học (G2-01) hoặc GV quay lại làm (G2-02): mở lại tài khoản. HV dưới 18
 *      chưa có đồng ý của phụ huynh thì về "chờ đồng ý", không thành "hoạt động". Trả true nếu có đổi.
 * [EN] Called when a dropped/completed student comes back (G2-01) or a teacher returns (G2-02): reopens the account. A
 *      minor without parental consent returns to "awaiting consent", never "active". Returns true if it changed.
 * @req 3A, 3B, 3C, 5
 */
export function reactivateMemberAccount(
  db: AccountsDb,
  userId: string,
  awaitingConsent: boolean,
): Promise<boolean> {
  return repo.reactivateAccount(db, userId, awaitingConsent ? "PENDING_CONSENT" : "ACTIVE");
}

/**
 * [VI] Đổi tên hiển thị của tài khoản theo họ tên mới trên hồ sơ HV (G2-01) hoặc GV (G2-02). / [EN] Renames the
 *      account to match the edited student (G2-01) or teacher (G2-02) full name.
 * @req 3B, 3C
 */
export function renameAccount(db: AccountsDb, userId: string, displayName: string): Promise<void> {
  return repo.updateDisplayName(db, userId, displayName);
}

/** [VI] Tóm tắt tài khoản cho module khác. / [EN] Account summary for other modules. */
export interface AccountSummary {
  id: string;
  username: string;
  displayName: string;
  status: "ACTIVE" | "PENDING_CONSENT" | "LOCKED" | "DEACTIVATED";
}

/**
 * [VI] Tên đăng nhập và trạng thái của nhiều tài khoản (module students hiện trên danh sách chờ đồng ý).
 * [EN] Username and status of several accounts (the students module shows them on the consent queue).
 * @req 3A
 */
export async function accountSummaries(
  db: AccountsDb,
  userIds: readonly string[],
): Promise<Map<string, AccountSummary>> {
  if (userIds.length === 0) return new Map();
  const rows = await repo.findAccountStatuses(db, userIds);
  return new Map(rows.map((row) => [row.id, row]));
}

/** [VI] Tài khoản theo vai trò, kèm cơ sở của vai trò đó. / [EN] An account by role, with that role's branch. */
export interface RoleAccountSummary extends AccountSummary {
  branchId: string | null;
}

/**
 * [VI] Các tài khoản còn dùng được (chưa vô hiệu) có một vai trò, trừ các id cho trước. Module teachers dùng để tìm tài
 *      khoản GV chưa có hồ sơ (tạo trước G2-02 hoặc bằng lệnh) (G2-02).
 * [EN] Usable (not deactivated) accounts holding a role, except the given ids. The teachers module uses it to find
 *      teacher accounts with no profile (made before G2-02 or by a script) (G2-02).
 * @req 3C
 */
export async function accountsWithRole(
  db: AccountsDb,
  role: Role,
  exceptIds: readonly string[],
): Promise<RoleAccountSummary[]> {
  const rows = await repo.findAccountsWithRole(db, role, exceptIds);
  return rows.map(({ roleGrants, ...row }) => ({
    ...row,
    branchId: roleGrants[0]?.branchId ?? null,
  }));
}

/**
 * [VI] Mã mọi tài khoản đang hoạt động (G6-05, gửi thông báo toàn trung tâm). Khác `accountsWithRole` (tối đa 100
 *      dòng), hàm này không giới hạn. Hàm nhận DB: module gọi tự kiểm quyền.
 * [EN] Ids of every active account (G6-05, centre-wide notices). Unlike `accountsWithRole` (at most 100 rows) this has
 *      no limit. Takes the DB: callers check permissions.
 * @req 3K
 */
export async function activeAccountIds(db: AccountsDb): Promise<string[]> {
  return (await repo.findActiveAccountIds(db)).map((row) => row.id);
}

/** [VI] Một tài khoản để chọn làm người nhận. / [EN] An account offered as a recipient. */
export interface AccountPick {
  id: string;
  username: string;
  displayName: string;
  roles: Role[];
}

/**
 * [VI] Tìm tài khoản đang hoạt động theo tên không dấu hoặc tên đăng nhập (G6-05, chọn người nhận). Dưới 2 ký tự thì
 *      rỗng. Không trả thông tin liên lạc. Hàm nhận DB: module gọi tự kiểm quyền.
 * [EN] Finds active accounts by accent-free name or username (G6-05, recipient picker). Empty under 2 characters.
 *      Never returns contact details. Takes the DB: callers check permissions.
 * @req 3K
 */
export async function searchActiveAccounts(
  db: AccountsDb,
  text: string,
  take: number,
): Promise<AccountPick[]> {
  const search = toSearchText(text.slice(0, 64));
  if (search.length < 2) return [];
  const { rows } = await repo.listAccounts(db, { search, status: "ACTIVE", skip: 0, take });
  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    roles: row.roleGrants.map((grant) => grant.role),
  }));
}

/** [VI] Một cơ sở. / [EN] One branch. */
export interface BranchOption {
  id: string;
  code: string;
  name: string;
}

/**
 * [VI] Danh sách cơ sở (G2-03: lớp thuộc một cơ sở; chỉ có một thì form lớp tự chọn).
 * [EN] The branches (G2-03: a class belongs to one branch; with a single branch the class form picks it).
 * @req 2, 3D
 */
export function branchOptions(db: AccountsDb): Promise<BranchOption[]> {
  return repo.listBranches(db);
}
