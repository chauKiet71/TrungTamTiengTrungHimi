/**
 * [VI] Truy cập DB của module tài khoản qua `ModuleDb<"accounts">`: chỉ chạm User, RoleGrant, AuthSession,
 *      TermsAcceptance, TotpSecret, TotpRecoveryCode.
 *      Chỉ service.ts được gọi file này (ADR-0002 mục 4).
 * [EN] Database access for the accounts module through `ModuleDb<"accounts">`: touches only User, RoleGrant,
 *      AuthSession, TermsAcceptance, TotpSecret and TotpRecoveryCode. Only service.ts may call this file (ADR-0002
 *      section 4).
 * @req 3A
 * @see ADR-0002
 */
import type { ModuleDb, SessionEndReason } from "@ttt/db";
import { TERMS_VERSION } from "./terms";
import type { SessionRecord } from "./views";

export type { SessionEndReason };

/** [VI] Kiểu DB mà repo nhận: client đầy đủ hoặc transaction. / [EN] DB type the repo takes: full client or a transaction. */
export type AccountsDb = ModuleDb<"accounts">;

const SESSION_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  mustChangePassword: true,
  roleGrants: { select: { role: true, branchId: true } },
  // [VI] Chỉ cần biết đã đồng ý bản hiện hành chưa. / [EN] Only whether the current version was accepted.
  termsAcceptances: { where: { termsVersion: TERMS_VERSION }, select: { id: true }, take: 1 },
  totpSecret: { select: { confirmedAt: true } },
} as const;

/**
 * [VI] Tài khoản để kiểm đăng nhập, theo tên đã chuẩn hóa. / [EN] Account for a sign-in check, by normalised username.
 * @req 3A
 */
export function findUserForSignIn(db: AccountsDb, username: string) {
  return db.user.findUnique({
    where: { username },
    select: { ...SESSION_USER_SELECT, passwordHash: true, status: true },
  });
}

/**
 * [VI] Tạo phiên mới. createdAt lấy từ đồng hồ của service để mọi mốc thời gian cùng một nguồn.
 * [EN] Creates a session. createdAt comes from the service clock so all timestamps share one source.
 * @req 3A
 */
export function insertSession(
  db: AccountsDb,
  data: {
    tokenHash: string;
    userId: string;
    idleTimeoutSeconds: number;
    now: Date;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  },
) {
  return db.authSession.create({
    data: {
      tokenHash: data.tokenHash,
      userId: data.userId,
      idleTimeoutSeconds: data.idleTimeoutSeconds,
      createdAt: data.now,
      lastSeenAt: data.now,
      expiresAt: data.expiresAt,
      ipAddress: data.ipAddress ?? null,
      userAgent: data.userAgent?.slice(0, 512) ?? null,
    },
    select: {
      id: true,
      idleTimeoutSeconds: true,
      lastSeenAt: true,
      expiresAt: true,
      twoFactorVerifiedAt: true,
    },
  });
}

/**
 * [VI] Ghi mốc đăng nhập gần nhất và (nếu cần) hash mật khẩu mới với tham số hiện tại.
 * [EN] Records the last sign-in time and, when needed, a password hash with current parameters.
 * @req 3A
 */
export async function markSignedIn(
  db: AccountsDb,
  userId: string,
  now: Date,
  rehashed?: string,
): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data: { lastLoginAt: now, ...(rehashed ? { passwordHash: rehashed } : {}) },
  });
}

/**
 * [VI] Phiên chưa bị thu hồi theo hash của token, kèm trạng thái tài khoản và vai trò.
 * [EN] A not-yet-revoked session by token hash, with account status and roles.
 * @req 3A
 */
export async function findLiveSession(
  db: AccountsDb,
  tokenHash: string,
): Promise<(SessionRecord & { userStatus: string }) | null> {
  const row = await db.authSession.findFirst({
    where: { tokenHash, revokedAt: null },
    select: {
      id: true,
      idleTimeoutSeconds: true,
      lastSeenAt: true,
      expiresAt: true,
      twoFactorVerifiedAt: true,
      user: { select: { ...SESSION_USER_SELECT, status: true } },
    },
  });
  if (!row) return null;
  const { status, ...user } = row.user;
  return { ...row, user, userStatus: status };
}

/**
 * [VI] Phiên vừa kết thúc vì lý do gì (để báo người dùng "đã hết phiên do không hoạt động").
 * [EN] Why a session ended (so the user can be told "signed out for inactivity").
 * @req 3A
 */
export async function findEndReason(
  db: AccountsDb,
  tokenHash: string,
): Promise<SessionEndReason | null> {
  const row = await db.authSession.findUnique({
    where: { tokenHash },
    select: { endReason: true },
  });
  return row?.endReason ?? null;
}

/**
 * [VI] Gia hạn lastSeenAt. Điều kiện revokedAt null để không hồi sinh phiên vừa bị thu hồi.
 * [EN] Bumps lastSeenAt. The revokedAt-null condition keeps a just-revoked session from coming back.
 * @req 3A
 */
export async function touchSession(db: AccountsDb, sessionId: string, now: Date): Promise<void> {
  await db.authSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { lastSeenAt: now },
  });
}

/**
 * [VI] Thu hồi một phiên. Trả số phiên đã thu hồi (0 nếu đã bị thu hồi trước đó).
 * [EN] Revokes one session. Returns how many were revoked (0 if it was already revoked).
 * @req 3A
 */
export async function revokeSession(
  db: AccountsDb,
  where: { id: string } | { tokenHash: string },
  reason: SessionEndReason,
  now: Date,
): Promise<number> {
  const result = await db.authSession.updateMany({
    where: { ...where, revokedAt: null },
    data: { revokedAt: now, endReason: reason },
  });
  return result.count;
}

/**
 * [VI] Thu hồi mọi phiên còn sống của một tài khoản (khóa, vô hiệu, đổi mật khẩu).
 * [EN] Revokes every live session of an account (lock, deactivation, password change).
 * @req 3A
 */
export async function revokeUserSessions(
  db: AccountsDb,
  userId: string,
  reason: SessionEndReason,
  now: Date,
  exceptSessionId?: string,
): Promise<number> {
  const result = await db.authSession.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: now, endReason: reason },
  });
  return result.count;
}

/**
 * [VI] Hash mật khẩu hiện tại và tên đăng nhập, để kiểm mật khẩu cũ khi đổi.
 * [EN] Current password hash and username, to check the old password on a change.
 * @req 3A
 */
export function findPasswordHash(db: AccountsDb, userId: string) {
  return db.user.findUnique({
    where: { id: userId },
    select: { username: true, passwordHash: true, mustChangePassword: true },
  });
}

/**
 * [VI] Lưu mật khẩu mới, bỏ cờ "phải đổi mật khẩu", ghi mốc đổi.
 * [EN] Stores the new password, clears the must-change flag and records when it changed.
 * @req 3A
 */
export async function updatePassword(
  db: AccountsDb,
  userId: string,
  passwordHash: string,
  now: Date,
): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data: { passwordHash, mustChangePassword: false, passwordChangedAt: now },
  });
}

/**
 * [VI] Ghi lần đồng ý điều khoản. Đã đồng ý phiên bản này rồi thì bỏ qua, trả false.
 * [EN] Records a terms acceptance. If this version was already accepted it is skipped and false is returned.
 * @req 3A
 */
export async function insertTermsAcceptance(
  db: AccountsDb,
  data: {
    userId: string;
    termsVersion: string;
    acceptedAt: Date;
    ipAddress?: string;
    userAgent?: string;
  },
): Promise<boolean> {
  const result = await db.termsAcceptance.createMany({
    data: [
      {
        userId: data.userId,
        termsVersion: data.termsVersion,
        acceptedAt: data.acceptedAt,
        ipAddress: data.ipAddress ?? null,
        userAgent: data.userAgent?.slice(0, 512) ?? null,
      },
    ],
    skipDuplicates: true,
  });
  return result.count === 1;
}

/**
 * [VI] Bí mật TOTP (đã mã hóa) của một tài khoản. / [EN] An account's (sealed) TOTP secret.
 * @req 3A
 */
export function findTotp(db: AccountsDb, userId: string) {
  return db.totpSecret.findUnique({
    where: { userId },
    select: { secretBox: true, createdAt: true, confirmedAt: true, lastUsedStep: true },
  });
}

/**
 * [VI] Lưu bí mật TOTP mới đang chờ xác nhận. Chỉ ghi khi chưa có bí mật đã xác nhận.
 * [EN] Stores a new TOTP secret awaiting confirmation. Only writes when no confirmed secret exists.
 * @req 3A
 */
export async function savePendingTotp(
  db: AccountsDb,
  userId: string,
  secretBox: string,
  now: Date,
): Promise<void> {
  await db.totpSecret.upsert({
    where: { userId },
    create: { userId, secretBox, createdAt: now },
    update: { secretBox, createdAt: now, lastUsedStep: null },
  });
}

/**
 * [VI] Xác nhận bí mật đang chờ, ghi chu kỳ mã vừa dùng. Trả false nếu đã bị xác nhận trước (bấm hai lần).
 * [EN] Confirms the pending secret and records the step just used. Returns false if it was already confirmed.
 * @req 3A
 */
export async function confirmTotp(
  db: AccountsDb,
  userId: string,
  step: number,
  now: Date,
): Promise<boolean> {
  const result = await db.totpSecret.updateMany({
    where: { userId, confirmedAt: null },
    data: { confirmedAt: now, lastUsedStep: step },
  });
  return result.count === 1;
}

/**
 * [VI] Ghi chu kỳ mã vừa dùng, chỉ khi lớn hơn chu kỳ đã ghi: hai yêu cầu cùng một mã thì chỉ một cái thắng.
 * [EN] Records the step just used, only if newer than the stored one: two requests with the same code, one wins.
 * @req 3A, 9
 */
export async function recordTotpUse(
  db: AccountsDb,
  userId: string,
  step: number,
): Promise<boolean> {
  const result = await db.totpSecret.updateMany({
    where: {
      userId,
      confirmedAt: { not: null },
      OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
    },
    data: { lastUsedStep: step },
  });
  return result.count === 1;
}

/**
 * [VI] Thay toàn bộ mã dự phòng bằng bộ mới (chỉ lưu hash). / [EN] Replaces all recovery codes with a new set (hashes only).
 * @req 3A
 */
export async function replaceRecoveryCodes(
  db: AccountsDb,
  userId: string,
  codeHashes: readonly string[],
  now: Date,
): Promise<void> {
  await db.totpRecoveryCode.deleteMany({ where: { userId } });
  await db.totpRecoveryCode.createMany({
    data: codeHashes.map((codeHash) => ({ userId, codeHash, createdAt: now })),
  });
}

/**
 * [VI] Dùng một mã dự phòng: đánh dấu đã dùng nếu còn hiệu lực. Trả true khi thành công.
 * [EN] Spends a recovery code: marks it used if still valid. Returns true on success.
 * @req 3A
 */
export async function spendRecoveryCode(
  db: AccountsDb,
  userId: string,
  codeHash: string,
  now: Date,
): Promise<boolean> {
  const result = await db.totpRecoveryCode.updateMany({
    where: { userId, codeHash, usedAt: null },
    data: { usedAt: now },
  });
  return result.count === 1;
}

/**
 * [VI] Số mã dự phòng chưa dùng. / [EN] Number of unused recovery codes.
 * @req 3A
 */
export function countUnusedRecoveryCodes(db: AccountsDb, userId: string): Promise<number> {
  return db.totpRecoveryCode.count({ where: { userId, usedAt: null } });
}

/**
 * [VI] Đánh dấu phiên vừa xác minh 2FA. / [EN] Marks a session as just 2FA-verified.
 * @req 3A
 */
export async function markSessionTwoFactor(
  db: AccountsDb,
  sessionId: string,
  now: Date,
): Promise<void> {
  await db.authSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { twoFactorVerifiedAt: now },
  });
}

/**
 * [VI] Kích hoạt tài khoản đang chờ phụ huynh đồng ý. Tài khoản ở trạng thái khác giữ nguyên (khóa vẫn khóa).
 * [EN] Activates an account awaiting parental consent. Accounts in any other state stay as they are (locked stays locked).
 * @req 3A
 */
export async function activatePendingConsent(db: AccountsDb, userId: string): Promise<boolean> {
  const result = await db.user.updateMany({
    where: { id: userId, status: "PENDING_CONSENT" },
    data: { status: "ACTIVE" },
  });
  return result.count === 1;
}

/**
 * [VI] Trạng thái của nhiều tài khoản. / [EN] Status of several accounts.
 * @req 3A
 */
export function findAccountStatuses(db: AccountsDb, userIds: readonly string[]) {
  return db.user.findMany({
    where: { id: { in: [...userIds] } },
    select: { id: true, username: true, status: true },
  });
}
