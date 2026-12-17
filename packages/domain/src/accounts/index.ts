/**
 * [VI] API công khai của module tài khoản (ADR-0002): đăng nhập, tra phiên, đăng xuất, thu hồi phiên,
 *      và `accountsRuntime()` nối sẵn DB + Redis cho app. App không import file nào khác trong thư mục này.
 * [EN] Public API of the accounts module (ADR-0002): sign-in, session lookup, sign-out, session revocation,
 *      and `accountsRuntime()` wiring the DB and Redis for apps. Apps import nothing else from this folder.
 * @req 3A
 * @see ADR-0002, ADR-0005
 */
import { getDb, getRedis } from "../kernel/runtime";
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
export type { SignInInput } from "./schema";
export {
  resolveSession,
  revokeAllSessions,
  signIn,
  signOut,
  type AccountsDeps,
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
export type { SessionUserView, SessionView } from "./views";

/**
 * [VI] Phụ thuộc thật cho app: Prisma client và Redis của tiến trình, đồng hồ hệ thống.
 * [EN] Real dependencies for apps: the process Prisma client and Redis, plus the system clock.
 * @req 3A
 */
export async function accountsRuntime(): Promise<AccountsDeps> {
  return {
    db: getDb(),
    throttle: createRedisLoginThrottle(await getRedis()),
    now: () => new Date(),
  };
}
