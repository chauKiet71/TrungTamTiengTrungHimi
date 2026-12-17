/**
 * [VI] API công khai của module tài khoản (ADR-0002): đăng nhập, tra phiên, đăng xuất, thu hồi phiên, đổi mật khẩu,
 *      đồng ý điều khoản, và `accountsRuntime()` nối sẵn DB + Redis cho app. App chỉ import file này, hoặc
 *      `client.ts` cho code chạy trên trình duyệt.
 * [EN] Public API of the accounts module (ADR-0002): sign-in, session lookup, sign-out, session revocation, password
 *      change, terms acceptance, and `accountsRuntime()` wiring the DB and Redis for apps. Apps import only this file,
 *      or `client.ts` for code that runs in the browser.
 * @req 3A
 * @see ADR-0002, ADR-0005
 */
import { getDb, getRedis, transactionRunner } from "../kernel/runtime";
import type { AccountsDeps } from "./service";
import { createRedisLoginThrottle } from "./throttle";

export {
  ABSOLUTE_SESSION_SECONDS,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  IDLE_TIMEOUT_SECONDS,
  LOCKOUT_SECONDS,
  MAX_FAILED_SIGN_INS,
  MAX_FAILED_SIGN_INS_PER_NETWORK,
  TOUCH_INTERVAL_SECONDS,
} from "./rules";
export {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  checkNewPassword,
  passwordLength,
  type PasswordIssue,
} from "./password-policy";
export type { AcceptTermsInput, ChangePasswordInput, SignInInput } from "./schema";
export { TERMS, TERMS_VERSION, type TermsDocument, type TermsSection } from "./terms";
export {
  acceptTerms,
  changePassword,
  resolveSession,
  revokeAllSessions,
  signIn,
  signOut,
  type AcceptTermsResult,
  type AccountsDeps,
  type ChangePasswordResult,
  type SessionEndReason,
  type SessionLookup,
  type SignInResult,
} from "./service";
export {
  createMemoryLoginThrottle,
  createRedisLoginThrottle,
  type LoginThrottle,
  type Reservation,
  type ThrottleState,
} from "./throttle";
export type { OnboardingStep, SessionUserView, SessionView } from "./views";

/**
 * [VI] Phụ thuộc thật cho app: Prisma client và Redis của tiến trình, đồng hồ hệ thống.
 * [EN] Real dependencies for apps: the process Prisma client and Redis, plus the system clock.
 * @req 3A
 */
export async function accountsRuntime(): Promise<AccountsDeps> {
  const db = getDb();
  return {
    db,
    transact: transactionRunner(db),
    throttle: createRedisLoginThrottle(await getRedis()),
    now: () => new Date(),
  };
}
