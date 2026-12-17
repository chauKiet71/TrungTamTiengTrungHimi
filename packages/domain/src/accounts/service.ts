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
 * @req 3A
 * @see ADR-0002, ADR-0005
 */
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  isWellFormedSessionToken,
  passwordNeedsRehash,
  verifyPassword,
} from "@ttt/crypto";
import * as repo from "./repo";
import type { AccountsDb, SessionEndReason } from "./repo";

export type { SessionEndReason };
import {
  ABSOLUTE_SESSION_SECONDS,
  idleTimeoutSecondsFor,
  normalizeUsername,
  sessionClockState,
  shouldTouch,
} from "./rules";
import { SignInInput } from "./schema";
import type { LoginThrottle } from "./throttle";
import { toSessionView, type SessionView } from "./views";

/** [VI] Phụ thuộc của module, truyền vào để test thay được. / [EN] Module dependencies, injected so tests can swap them. */
export interface AccountsDeps {
  db: AccountsDb;
  throttle: LoginThrottle;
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
