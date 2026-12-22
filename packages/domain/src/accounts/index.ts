/**
 * [VI] API công khai của module tài khoản (ADR-0002): đăng nhập, tra phiên, đăng xuất, thu hồi phiên, đổi mật khẩu,
 *      đồng ý điều khoản, 2FA, quản lý tài khoản của admin (G1-11), và `accountsRuntime()` nối sẵn DB + Redis cho app. App chỉ import file này, hoặc
 *      `client.ts` cho code chạy trên trình duyệt.
 * [EN] Public API of the accounts module (ADR-0002): sign-in, session lookup, sign-out, session revocation, password
 *      change, terms acceptance, 2FA, admin account management (G1-11), and `accountsRuntime()` wiring the DB and Redis for apps. Apps import only this file,
 *      or `client.ts` for code that runs in the browser.
 * @req 3A
 * @see ADR-0002, ADR-0005
 */
import {
  getDb,
  getFileStore,
  getRedis,
  getTwoFactorKey,
  transactionRunner,
} from "../kernel/runtime";
import type { PhotoDeps } from "./photo-service";
import type { AccountsDeps } from "./service";
import { createRedisLoginThrottle } from "./throttle";

export {
  ABSOLUTE_SESSION_SECONDS,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  IDLE_TIMEOUT_SECONDS,
  LOCKOUT_SECONDS,
  MAX_FAILED_SIGN_INS,
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
  MAX_FAILED_SIGN_INS_PER_NETWORK,
  RECENT_TWO_FACTOR_SECONDS,
  requiresTwoFactor,
  suggestUsernameBase,
  TOUCH_INTERVAL_SECONDS,
} from "./rules";
export {
  userDisplayNames,
  ACCOUNTS_PAGE_SIZE,
  MAX_LOCK_REASON,
  accountFormOptions,
  clearSignInLock,
  createAccount,
  deleteNeverUsedAccount,
  freeUsernameFor,
  hasSignedIn,
  insertPreparedAccount,
  listAccountsForAdmin,
  lockAccount,
  lockedAdminAccounts,
  prepareAccount,
  regenerateRecoveryCodes,
  resetPassword,
  resetTwoFactor,
  resetTwoFactorFromServer,
  bootstrapOwnerFromServer,
  type BootstrapOwnerResult,
  securityOverview,
  suggestUsername,
  unlockAccount,
  unusablePasswordHash,
  type AccountDraft,
  type AccountFormOptions,
  type AccountListResult,
  type AccountRow,
  type AccountStatusView,
  type ClearSignInLockResult,
  type CreateAccountResult,
  type LockAccountResult,
  type LockedAdmin,
  type PrepareAccountFailure,
  type RegenerateRecoveryCodesResult,
  type ResetPasswordResult,
  type ResetTwoFactorResult,
  type SecurityOverview,
  type TargetFailure,
  type UnlockAccountResult,
} from "./admin-service";
export { ENDED_SESSION_RETENTION_DAYS, purgeEndedSessions } from "./maintenance-service";
export {
  MAX_PHOTO_BYTES,
  MAX_REJECT_REASON,
  PHOTO_QUEUE_SIZE,
  applyPhotoScan,
  checkPhoto,
  myPhotoState,
  pendingPhotoCount,
  pendingPhotoQueue,
  photoLink,
  photoScanSource,
  removeMyPhoto,
  reviewPhoto,
  submitPhoto,
  type MyPhotoState,
  type PendingPhotoView,
  type PendingPhotosResult,
  type PhotoCheck,
  type PhotoDeps,
  type PhotoFailure,
  type PhotoFailureReason,
  type PhotoLinkResult,
  type PhotoScanSource,
  type RemovePhotoResult,
  type ReviewPhotoResult,
  type SubmitPhotoResult,
} from "./photo-service";
export {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  checkNewPassword,
  passwordLength,
  type PasswordIssue,
} from "./password-policy";
export type {
  AcceptTermsInput,
  ChangePasswordInput,
  ConfirmTwoFactorInput,
  SignInInput,
  VerifyTwoFactorInput,
} from "./schema";
export { TERMS, TERMS_VERSION, type TermsDocument, type TermsSection } from "./terms";
export {
  acceptTerms,
  accountSummaries,
  activateAfterParentalConsent,
  confirmTwoFactorSetup,
  accountsWithRole,
  activeAccountIds,
  searchActiveAccounts,
  type AccountPick,
  branchOptions,
  type BranchOption,
  deactivateMemberAccount,
  reactivateMemberAccount,
  renameAccount,
  changePassword,
  resolveSession,
  revokeAllSessions,
  signIn,
  signOut,
  startTwoFactorSetup,
  verifyTwoFactor,
  type AcceptTermsResult,
  type AccountSummary,
  type RoleAccountSummary,
  type AccountsDeps,
  type ChangePasswordResult,
  type ConfirmTwoFactorResult,
  type SessionEndReason,
  type SessionLookup,
  type SignInResult,
  type StartTwoFactorSetupResult,
  type VerifyTwoFactorResult,
} from "./service";
export {
  createMemoryLoginThrottle,
  createRedisLoginThrottle,
  type LoginThrottle,
  type Reservation,
  type ThrottleState,
} from "./throttle";
export { toActor, type OnboardingStep, type SessionUserView, type SessionView } from "./views";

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
    twoFactorKey: getTwoFactorKey(),
    now: () => new Date(),
  };
}

/**
 * [VI] Phụ thuộc thật cho phần ảnh đại diện: DB, kho file, đồng hồ hệ thống.
 * [EN] Real dependencies for avatars: the DB, the file store and the system clock.
 * @req 6.1
 */
export function photoRuntime(): PhotoDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), files: getFileStore(), now: () => new Date() };
}
