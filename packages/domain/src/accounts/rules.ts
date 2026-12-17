/**
 * [VI] Luật đăng nhập và phiên (3A), dạng hàm thuần để test không cần DB: sai 5 lần khóa 15 phút,
 *      không hoạt động 30 phút thì hết phiên (Chủ TT và Giáo vụ 15 phút), phiên sống tối đa 12 giờ.
 * [EN] Sign-in and session rules (3A) as pure functions, testable without a DB: 5 wrong passwords lock
 *      for 15 minutes, 30 idle minutes end the session (15 for owner and staff), 12 hours at most per session.
 * @req 3A
 * @see ADR-0005
 */
import type { Role } from "@ttt/shared";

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
