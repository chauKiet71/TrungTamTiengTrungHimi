/**
 * [VI] Luật đăng nhập và phiên (3A), dạng hàm thuần để test không cần DB: sai 5 lần khóa 15 phút,
 *      không hoạt động 30 phút thì hết phiên (Chủ TT và Giáo vụ 15 phút), phiên sống tối đa 12 giờ.
 * [EN] Sign-in and session rules (3A) as pure functions, testable without a DB: 5 wrong passwords lock
 *      for 15 minutes, 30 idle minutes end the session (15 for owner and staff), 12 hours at most per session.
 * @req 3A
 * @see ADR-0005
 */
import { stripAccents, type Role } from "@ttt/shared";

/** [VI] Số lần sai liên tiếp thì khóa. / [EN] Consecutive failures that trigger a lock. */
export const MAX_FAILED_SIGN_INS = 5;

/** [VI] Thời gian khóa sau 5 lần sai, cũng là cửa sổ đếm lần sai. / [EN] Lock length, also the failure-count window. */
export const LOCKOUT_SECONDS = 15 * 60;

/**
 * [VI] Số lần thử chưa thành công tối đa từ một IP trong cửa sổ LOCKOUT_SECONDS. Đăng nhập đúng trả lại một chỗ,
 *      nên cả lớp học chung một mạng vẫn vào được; chỉ máy dò mật khẩu hàng loạt mới chạm ngưỡng.
 *      Yêu cầu không nêu con số này; chọn 30, ghi ở ADR-0005.
 * [EN] Most unsuccessful attempts from one IP within LOCKOUT_SECONDS. A correct sign-in gives a slot back, so a
 *      whole classroom behind one network still gets in; only a machine guessing passwords in bulk hits the limit.
 *      The requirements give no number; 30 is chosen and recorded in ADR-0005.
 */
export const MAX_FAILED_SIGN_INS_PER_NETWORK = 30;

/** [VI] Hết phiên khi không hoạt động, mặc định. / [EN] Default idle timeout. */
export const IDLE_TIMEOUT_SECONDS = 30 * 60;

/** [VI] Hết phiên khi không hoạt động, cho Chủ TT và Giáo vụ. / [EN] Idle timeout for the owner and staff. */
export const ADMIN_IDLE_TIMEOUT_SECONDS = 15 * 60;

/**
 * [VI] Giới hạn cứng của một phiên dù vẫn hoạt động: hết một ngày làm việc thì đăng nhập lại.
 *      Yêu cầu không nêu con số này; chọn 12 giờ, ghi ở ADR-0005.
 * [EN] Hard cap on a session even while active: sign in again after a working day.
 *      The requirements give no number; 12 hours is chosen and recorded in ADR-0005.
 */
export const ABSOLUTE_SESSION_SECONDS = 12 * 60 * 60;

/**
 * [VI] Chỉ ghi lastSeenAt khi đã qua ít nhất chừng này giây, để mỗi lần tải trang không thành một lần ghi DB.
 *      Hệ quả: hết phiên có thể trễ tối đa 60 giây.
 * [EN] lastSeenAt is written only after this many seconds, so every page load is not a DB write.
 *      Consequence: an idle timeout can fire up to 60 seconds late.
 */
export const TOUCH_INTERVAL_SECONDS = 60;

const ADMIN_ROLES: readonly Role[] = ["OWNER", "STAFF"];

/**
 * [VI] 2FA vừa xác minh trong chừng này giây thì coi là "mới", đủ cho thao tác nhạy cảm (sửa tài khoản ngân hàng...,
 *      policy `recentTwoFactor`). Quá thì hỏi lại mã. Yêu cầu không nêu số này; chọn 10 phút.
 * [EN] A 2FA check within this many seconds counts as "recent", enough for sensitive operations (bank account edits...,
 *      policy `recentTwoFactor`). Older means asking for a code again. Not in the requirements; 10 minutes chosen.
 */
export const RECENT_TWO_FACTOR_SECONDS = 10 * 60;

/** [VI] Tên hiện trong ứng dụng xác thực. / [EN] Name shown in authenticator apps. */
export const TOTP_ISSUER = "Trung tâm tiếng Trung";

/**
 * [VI] Tài khoản có bắt buộc 2FA không: có vai trò Chủ TT hoặc Giáo vụ (3A).
 * [EN] Whether an account must use 2FA: it holds the owner or staff role (3A).
 * @req 3A
 */
export function requiresTwoFactor(roles: readonly Role[]): boolean {
  return roles.some((role) => ADMIN_ROLES.includes(role));
}

/**
 * [VI] Thời gian chờ của phiên theo vai trò. Có bất kỳ vai trò admin nào thì dùng mức chặt hơn (15 phút).
 * [EN] Idle timeout for a set of roles. Any admin role means the stricter 15-minute limit.
 * @req 3A
 */
export function idleTimeoutSecondsFor(roles: readonly Role[]): number {
  return roles.some((role) => ADMIN_ROLES.includes(role))
    ? ADMIN_IDLE_TIMEOUT_SECONDS
    : IDLE_TIMEOUT_SECONDS;
}

/**
 * [VI] Chuẩn hóa tên đăng nhập như DB lưu: bỏ khoảng trắng hai đầu, dạng Unicode NFC, chữ thường.
 * [EN] Normalises a username the way the DB stores it: trimmed, Unicode NFC, lower case.
 * @req 3A
 */
export function normalizeUsername(raw: string): string {
  return raw.trim().normalize("NFC").toLowerCase();
}

/** [VI] Kết quả kiểm một phiên theo thời gian. / [EN] Outcome of checking a session against the clock. */
export type SessionClockState = "active" | "idle" | "expired";

/**
 * [VI] Phiên còn sống không: quá expiresAt là hết hạn, quá idle kể từ lastSeenAt là hết do không hoạt động.
 * [EN] Whether a session is alive: past expiresAt is expired; idle beyond the timeout since lastSeenAt is idle.
 * @req 3A
 */
export function sessionClockState(
  session: { lastSeenAt: Date; expiresAt: Date; idleTimeoutSeconds: number },
  now: Date,
): SessionClockState {
  if (now.getTime() >= session.expiresAt.getTime()) return "expired";
  const idleMs = now.getTime() - session.lastSeenAt.getTime();
  return idleMs >= session.idleTimeoutSeconds * 1000 ? "idle" : "active";
}

/**
 * [VI] Có nên ghi lại lastSeenAt lúc này không (xem TOUCH_INTERVAL_SECONDS).
 * [EN] Whether lastSeenAt should be written now (see TOUCH_INTERVAL_SECONDS).
 * @req 3A
 */
export function shouldTouch(lastSeenAt: Date, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() >= TOUCH_INTERVAL_SECONDS * 1000;
}

/**
 * [VI] Có vai trò Chủ TT hoặc Giáo vụ không (tài khoản "admin" chỉ Chủ TT quản lý, chốt G1-11).
 * [EN] Whether any role is owner or staff (an "admin" account only owners manage, decided in G1-11).
 * @req 3A, 7
 */
export function hasAdminRole(roles: readonly Role[]): boolean {
  return roles.some((role) => ADMIN_ROLES.includes(role));
}

/** [VI] Độ dài tên đăng nhập. / [EN] Username length limits. */
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 32;

// [VI] Chữ thường không dấu, số, dấu chấm, gạch dưới, gạch ngang; đầu và cuối là chữ hoặc số.
// [EN] Unaccented lower-case letters, digits, dot, underscore, hyphen; starts and ends with a letter or digit.
const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

/**
 * [VI] Tên đăng nhập hợp lệ cho tài khoản mới: 3–32 ký tự, không dấu, không khoảng trắng.
 * [EN] Whether a username is valid for a new account: 3–32 characters, unaccented, no spaces.
 * @req 3A
 */
export function isValidUsername(username: string): boolean {
  return (
    username.length >= MIN_USERNAME_LENGTH &&
    username.length <= MAX_USERNAME_LENGTH &&
    USERNAME_PATTERN.test(username)
  );
}

// [VI] Tiền tố theo vai trò, giống tài khoản mẫu (gv.lan, hv.an). / [EN] Role prefixes, matching the seed (gv.lan, hv.an).
const USERNAME_PREFIX: Readonly<Record<Role, string>> = {
  OWNER: "chu",
  STAFF: "giaovu",
  TEACHER: "gv",
  STUDENT: "hv",
};

/**
 * [VI] Gợi ý tên đăng nhập từ họ tên: tiền tố vai trò + tên gọi (chữ cuối) không dấu. "Lê Bảo An", HV → "hv.an".
 * [EN] Suggests a username from a full name: role prefix + given name (last word), unaccented. "Lê Bảo An" → "hv.an".
 * @req 3A
 */
export function suggestUsernameBase(fullName: string, role: Role): string {
  const words = stripAccents(fullName)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const given = (words.at(-1) ?? "").slice(0, MAX_USERNAME_LENGTH - 8);
  return given ? `${USERNAME_PREFIX[role]}.${given}` : USERNAME_PREFIX[role];
}

/**
 * [VI] Tên còn trống đầu tiên: base, base2, base3… (bỏ qua các tên đã có).
 * [EN] The first free name: base, base2, base3… (skipping names already taken).
 * @req 3A
 */
export function firstFreeUsername(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}${String(suffix)}`;
    if (!taken.has(candidate)) return candidate;
  }
}
