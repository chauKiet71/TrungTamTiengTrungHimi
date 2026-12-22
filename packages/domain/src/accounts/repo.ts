/**
 * [VI] Truy cập DB của module tài khoản qua `ModuleDb<"accounts">`: chỉ chạm User, RoleGrant, AuthSession,
 *      TermsAcceptance, TotpSecret, TotpRecoveryCode, Branch.
 *      Chỉ file service (service.ts, admin-service.ts) được gọi file này (ADR-0002 mục 4).
 * [EN] Database access for the accounts module through `ModuleDb<"accounts">`: touches only User, RoleGrant,
 *      AuthSession, TermsAcceptance, TotpSecret, TotpRecoveryCode and Branch. Only service files (service.ts,
 *      admin-service.ts) may call this file (ADR-0002 section 4).
 * @req 3A
 * @see ADR-0002
 */
import type {
  AccountStatus,
  ModuleDb,
  PhotoStatus,
  Role,
  ScanStatus,
  SessionEndReason,
} from "@ttt/db";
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
  avatarPhotoId: true,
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
  // [VI] Đang bị admin khóa: mở khóa sau này sẽ về "hoạt động" (G1-11). / [EN] Admin-locked: a later unlock restores "active" (G1-11).
  await db.user.updateMany({
    where: { id: userId, status: "LOCKED", statusBeforeLock: "PENDING_CONSENT" },
    data: { statusBeforeLock: "ACTIVE" },
  });
  return result.count === 1;
}

/**
 * [VI] Vô hiệu tài khoản khi HV nghỉ học hoặc hoàn thành (G2-01, bảng vòng đời mục 5). Đang bị admin khóa thì giữ khóa,
 *      mở khóa sau này về "vô hiệu". Trả true nếu có đổi.
 * [EN] Deactivates an account when the student drops out or completes (G2-01, lifecycle table in section 5). An
 *      admin-locked account stays locked and a later unlock restores "deactivated". Returns true if it changed.
 * @req 3B, 5
 */
export async function deactivateAccount(
  db: AccountsDb,
  userId: string,
  now: Date,
): Promise<boolean> {
  const result = await db.user.updateMany({
    where: { id: userId, status: { in: ["ACTIVE", "PENDING_CONSENT"] } },
    data: { status: "DEACTIVATED", deactivatedAt: now },
  });
  const locked = await db.user.updateMany({
    where: { id: userId, status: "LOCKED", statusBeforeLock: { not: "DEACTIVATED" } },
    data: { statusBeforeLock: "DEACTIVATED", deactivatedAt: now },
  });
  return result.count + locked.count > 0;
}

/**
 * [VI] Mở lại tài khoản đã vô hiệu khi HV học lại (G2-01): về `to` ("hoạt động", hoặc "chờ đồng ý" nếu HV dưới 18 chưa
 *      có đồng ý). Đang bị admin khóa thì chỉ đổi trạng thái sẽ về khi mở khóa.
 * [EN] Reopens a deactivated account when the student comes back (G2-01): to `to` ("active", or "awaiting consent" for
 *      a minor without consent). An admin-locked account only changes the status it returns to on unlock.
 * @req 3B, 5
 */
export async function reactivateAccount(
  db: AccountsDb,
  userId: string,
  to: "ACTIVE" | "PENDING_CONSENT",
): Promise<boolean> {
  const result = await db.user.updateMany({
    where: { id: userId, status: "DEACTIVATED" },
    data: { status: to, deactivatedAt: null },
  });
  const locked = await db.user.updateMany({
    where: { id: userId, status: "LOCKED", statusBeforeLock: "DEACTIVATED" },
    data: { statusBeforeLock: to, deactivatedAt: null },
  });
  return result.count + locked.count > 0;
}

/**
 * [VI] Đổi tên hiển thị (khi sửa họ tên HV ở G2-01). / [EN] Changes the display name (when a student's name is edited, G2-01).
 * @req 3B
 */
export async function updateDisplayName(
  db: AccountsDb,
  userId: string,
  displayName: string,
): Promise<void> {
  await db.user.updateMany({ where: { id: userId }, data: { displayName } });
}

/**
 * [VI] Trạng thái của nhiều tài khoản. / [EN] Status of several accounts.
 * @req 3A
 */
export function findAccountStatuses(db: AccountsDb, userIds: readonly string[]) {
  return db.user.findMany({
    where: { id: { in: [...userIds] } },
    select: { id: true, username: true, displayName: true, status: true },
  });
}

/**
 * [VI] Tài khoản chưa vô hiệu có một vai trò, trừ các id cho trước (G2-02). / [EN] Non-deactivated accounts holding a
 *      role, except the given ids (G2-02).
 * @req 3C
 */
export function findAccountsWithRole(db: AccountsDb, role: Role, exceptIds: readonly string[]) {
  return db.user.findMany({
    where: {
      status: { not: "DEACTIVATED" },
      roleGrants: { some: { role } },
      id: { notIn: [...exceptIds] },
    },
    select: {
      id: true,
      username: true,
      displayName: true,
      status: true,
      roleGrants: { where: { role }, select: { branchId: true }, take: 1 },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
}

/**
 * [VI] Mã mọi tài khoản đang hoạt động, không giới hạn số dòng (G6-05: gửi thông báo toàn trung tâm không được sót ai).
 * [EN] Ids of every active account, with no row limit (G6-05: a centre-wide notice must not miss anyone).
 * @req 3K
 */
export function findActiveAccountIds(db: AccountsDb) {
  return db.user.findMany({ where: { status: "ACTIVE" }, select: { id: true } });
}

// ───────────── G1-11: quản lý tài khoản / account administration ─────────────

const ADMIN_ACCOUNT_SELECT = {
  id: true,
  username: true,
  displayName: true,
  status: true,
  lockReason: true,
  lockedAt: true,
  lastLoginAt: true,
  createdAt: true,
  mustChangePassword: true,
  roleGrants: { select: { role: true } },
  totpSecret: { select: { confirmedAt: true } },
} as const;

/** [VI] Bộ lọc danh sách tài khoản. / [EN] Account list filter. */
export interface AccountListFilter {
  search?: string;
  role?: Role;
  status?: AccountStatus;
  skip: number;
  take: number;
}

/**
 * [VI] Một trang danh sách tài khoản, mới tạo trước, kèm tổng số. / [EN] One page of accounts, newest first, plus the total.
 * @req 3A
 */
export async function listAccounts(db: AccountsDb, filter: AccountListFilter) {
  const where = {
    ...(filter.search
      ? {
          // [VI] `search` đã chuẩn hóa không dấu (G2-01): "chu" ra "Chủ". / [EN] `search` is already accent-free (G2-01).
          OR: [
            { username: { contains: filter.search, mode: "insensitive" as const } },
            { searchName: { contains: filter.search } },
          ],
        }
      : {}),
    ...(filter.role ? { roleGrants: { some: { role: filter.role } } } : {}),
    ...(filter.status ? { status: filter.status } : {}),
  };
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      select: ADMIN_ACCOUNT_SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: filter.skip,
      take: filter.take,
    }),
    db.user.count({ where }),
  ]);
  return { rows, total };
}

/**
 * [VI] Một tài khoản cho thao tác admin. / [EN] One account for an admin operation.
 * @req 3A
 */
export function findAccountForAdmin(db: AccountsDb, userId: string) {
  return db.user.findUnique({
    where: { id: userId },
    select: { ...ADMIN_ACCOUNT_SELECT, statusBeforeLock: true },
  });
}

/**
 * [VI] Các tên đăng nhập đã có bắt đầu bằng `prefix` (để gợi ý tên còn trống). / [EN] Taken usernames starting with `prefix`.
 * @req 3A
 */
export async function takenUsernames(db: AccountsDb, prefix: string): Promise<Set<string>> {
  const rows = await db.user.findMany({
    where: { username: { startsWith: prefix } },
    select: { username: true },
  });
  return new Set(rows.map((row) => row.username));
}

/**
 * [VI] Danh sách cơ sở. / [EN] Branch list.
 * @req 3A
 */
export function listBranches(db: AccountsDb) {
  return db.branch.findMany({
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });
}

/**
 * [VI] Tạo tài khoản mới, bắt đổi mật khẩu ở lần đầu. / [EN] Creates an account that must change its password first.
 * @req 3A
 */
export function insertAccount(
  db: AccountsDb,
  input: {
    username: string;
    displayName: string;
    passwordHash: string;
    status: AccountStatus;
    role: Role;
    branchId: string | null;
    grantedById: string | null;
    now: Date;
  },
) {
  return db.user.create({
    data: {
      username: input.username,
      displayName: input.displayName,
      passwordHash: input.passwordHash,
      mustChangePassword: true,
      status: input.status,
      createdAt: input.now,
      roleGrants: {
        create: [
          {
            role: input.role,
            branchId: input.branchId,
            grantedById: input.grantedById,
            grantedAt: input.now,
          },
        ],
      },
    },
    select: { id: true, username: true },
  });
}

/**
 * [VI] Khóa tài khoản nếu vẫn ở trạng thái `from` (tránh hai admin khóa đè nhau). Lưu trạng thái cũ để mở lại.
 * [EN] Locks the account if it is still in state `from` (so two admins do not overwrite each other). Keeps the old state.
 * @req 3A
 */
export async function lockAccount(
  db: AccountsDb,
  input: { userId: string; from: AccountStatus; byId: string; reason: string | null; now: Date },
): Promise<boolean> {
  const result = await db.user.updateMany({
    where: { id: input.userId, status: input.from },
    data: {
      status: "LOCKED",
      statusBeforeLock: input.from,
      lockedAt: input.now,
      lockedById: input.byId,
      lockReason: input.reason,
    },
  });
  return result.count === 1;
}

/**
 * [VI] Mở khóa: về trạng thái trước khi khóa. / [EN] Unlocks back to the status before the lock.
 * @req 3A
 */
export async function unlockAccount(
  db: AccountsDb,
  userId: string,
  restoreTo: AccountStatus,
): Promise<boolean> {
  const result = await db.user.updateMany({
    where: { id: userId, status: "LOCKED" },
    data: {
      status: restoreTo,
      statusBeforeLock: null,
      lockedAt: null,
      lockedById: null,
      lockReason: null,
    },
  });
  return result.count === 1;
}

/**
 * [VI] Đặt mật khẩu tạm do admin cấp: lần đăng nhập sau phải đổi. / [EN] Sets an admin-issued temporary password.
 * @req 3A
 */
export async function setTemporaryPassword(
  db: AccountsDb,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data: { passwordHash, mustChangePassword: true },
  });
}

/**
 * [VI] Xóa 2FA của tài khoản (bí mật TOTP và mã dự phòng). Trả true nếu có 2FA để xóa.
 * [EN] Removes an account's 2FA (TOTP secret and recovery codes). Returns true if there was 2FA to remove.
 * @req 3A
 */
export async function deleteTwoFactor(db: AccountsDb, userId: string): Promise<boolean> {
  const removed = await db.totpSecret.deleteMany({ where: { userId } });
  await db.totpRecoveryCode.deleteMany({ where: { userId } });
  return removed.count > 0;
}

/**
 * [VI] Số Chủ TT còn đăng nhập được (để không khóa người cuối cùng). / [EN] Owners still able to sign in.
 * @req 3A
 */
export function countActiveOwners(db: AccountsDb): Promise<number> {
  return db.user.count({
    where: { status: "ACTIVE", roleGrants: { some: { role: "OWNER" } } },
  });
}

/**
 * [VI] Tài khoản Chủ TT/Giáo vụ đang hoạt động (để kiểm khóa do sai mật khẩu). / [EN] Active owner/staff accounts.
 * @req 3A
 */
export function listActiveAdmins(db: AccountsDb) {
  return db.user.findMany({
    where: { status: "ACTIVE", roleGrants: { some: { role: { in: ["OWNER", "STAFF"] } } } },
    select: { id: true, username: true, displayName: true, roleGrants: { select: { role: true } } },
  });
}

/**
 * [VI] Đã có tài khoản Chủ TT nào chưa (kể cả đang khóa). / [EN] Whether any owner account exists (locked ones included).
 * @req 3A
 */
export async function ownerExists(db: AccountsDb): Promise<boolean> {
  return (await db.roleGrant.count({ where: { role: "OWNER" } })) > 0;
}

/**
 * [VI] Tạo cơ sở đầu tiên khi máy mới chưa có cơ sở nào. / [EN] Creates the first branch on a fresh install.
 * @req 3A
 */
export function insertBranch(db: AccountsDb, input: { code: string; name: string }) {
  return db.branch.create({ data: input, select: { id: true } });
}

/**
 * [VI] Tài khoản theo tên đăng nhập (lệnh CLI đặt lại 2FA). / [EN] Account by username (the 2FA reset CLI).
 * @req 3A
 */
export function findAccountByUsername(db: AccountsDb, username: string) {
  return db.user.findUnique({ where: { username }, select: { id: true, username: true } });
}

/**
 * [VI] Xóa phiên đã kết thúc trước mốc cắt: bị thu hồi trước `cutoff`, hết hạn tuyệt đối trước `cutoff`, hoặc không
 *      dùng tới từ trước `idleCutoff` (tức đã hết hạn vì nhàn rỗi trước `cutoff`). Trả về số dòng đã xóa.
 * [EN] Deletes sessions that ended before the cutoff: revoked before `cutoff`, absolutely expired before `cutoff`, or
 *      unused since before `idleCutoff` (so they idled out before `cutoff`). Returns the number of rows deleted.
 * @req 3A, 8.1
 */
export async function deleteSessionsEndedBefore(
  db: AccountsDb,
  cutoff: Date,
  idleCutoff: Date,
): Promise<number> {
  const result = await db.authSession.deleteMany({
    where: {
      OR: [
        { revokedAt: { lt: cutoff } },
        { expiresAt: { lt: cutoff } },
        { lastSeenAt: { lt: idleCutoff } },
      ],
    },
  });
  return result.count;
}

/**
 * [VI] Tên hiển thị của nhiều tài khoản (G2-07: ai ghi nhận tiền, ai đề xuất). / [EN] Display names of several accounts.
 * @req I.2
 */
export function findDisplayNames(db: AccountsDb, ids: readonly string[]) {
  return db.user.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, displayName: true },
  });
}

// ---------------------------------------------------------------------------
// [VI] Ảnh đại diện (G2-09): ảnh chờ duyệt, ảnh đang dùng, đổi trạng thái.
// [EN] Profile photos (G2-09): pending photos, the photo in use, status changes.
// ---------------------------------------------------------------------------

/** [VI] Một ảnh với chủ ảnh. / [EN] One photo with its owner. */
export interface PhotoRow {
  id: string;
  userId: string;
  fileKey: string;
  contentType: string;
  sizeBytes: number;
  status: PhotoStatus;
  createdAt: Date;
  reviewedAt: Date | null;
  rejectReason: string | null;
  /** [VI] Kết quả quét (G5-04); null với ảnh admin tự duyệt. / [EN] Scan outcome (G5-04); null for admin photos. */
  scanStatus: ScanStatus | null;
}

const PHOTO_SELECT = {
  id: true,
  userId: true,
  fileKey: true,
  contentType: true,
  sizeBytes: true,
  status: true,
  createdAt: true,
  reviewedAt: true,
  rejectReason: true,
  scanStatus: true,
} as const;

/**
 * [VI] Một ảnh theo mã. / [EN] One photo by id.
 * @req 6.1
 */
export function findPhoto(db: AccountsDb, id: string): Promise<PhotoRow | null> {
  return db.profilePhoto.findUnique({ where: { id }, select: PHOTO_SELECT });
}

/**
 * [VI] Ảnh đang chờ duyệt của một người (tối đa 1). / [EN] A user's pending photo (at most one).
 * @req 6.1
 */
export function pendingPhotoOf(db: AccountsDb, userId: string): Promise<PhotoRow | null> {
  return db.profilePhoto.findFirst({
    where: { userId, status: "PENDING" },
    select: PHOTO_SELECT,
  });
}

/**
 * [VI] Lần bị từ chối gần nhất của một người. / [EN] A user's latest rejection.
 * @req 6.1
 */
export function lastRejectedOf(db: AccountsDb, userId: string): Promise<PhotoRow | null> {
  return db.profilePhoto.findFirst({
    where: { userId, status: "REJECTED" },
    orderBy: { reviewedAt: "desc" },
    select: PHOTO_SELECT,
  });
}

/**
 * [VI] Mã ảnh đang dùng của một người. / [EN] A user's current photo id.
 * @req 6.1
 */
export async function avatarPhotoIdOf(db: AccountsDb, userId: string): Promise<string | null> {
  const row = await db.user.findUnique({ where: { id: userId }, select: { avatarPhotoId: true } });
  return row?.avatarPhotoId ?? null;
}

/**
 * [VI] Ghi ảnh mới (chờ duyệt hoặc duyệt luôn). / [EN] Inserts a new photo (pending or approved).
 * @req 6.1
 */
export function insertPhoto(
  db: AccountsDb,
  data: {
    userId: string;
    fileKey: string;
    contentType: string;
    sizeBytes: number;
    status: "PENDING" | "APPROVED";
    reviewedAt?: Date;
    reviewedById?: string;
    scanStatus?: "PENDING";
  },
) {
  return db.profilePhoto.create({ data, select: { id: true } });
}

/**
 * [VI] Ghi kết quả quét vào một ảnh còn chờ và đang quét; trả số dòng đổi (0 khi ảnh đã bị thay, gỡ hoặc đã có kết
 *      quả). G5-04.
 * [EN] Stores the scan outcome on a photo that is still pending and scanning; returns the changed count (0 when the
 *      photo was replaced, removed or already has an outcome). G5-04.
 * @req 6.1, 6.3.6
 */
export async function setPhotoScan(
  db: AccountsDb,
  id: string,
  data: { scanStatus: Exclude<ScanStatus, "PENDING">; scanFindings: string[] },
): Promise<number> {
  const { count } = await db.profilePhoto.updateMany({
    where: { id, status: "PENDING", scanStatus: "PENDING" },
    data,
  });
  return count;
}

/**
 * [VI] Đổi trạng thái ảnh nếu đang ở trạng thái mong đợi; trả số dòng đổi được (0 khi người khác đã xử lý trước).
 * [EN] Changes a photo's status when it is in the expected state; returns the changed count (0 when someone else won).
 * @req 6.1
 */
export async function setPhotoStatus(
  db: AccountsDb,
  input: {
    id: string;
    from: PhotoStatus;
    to: PhotoStatus;
    reviewedAt?: Date;
    reviewedById?: string;
    rejectReason?: string;
  },
): Promise<number> {
  const { count } = await db.profilePhoto.updateMany({
    where: { id: input.id, status: input.from },
    data: {
      status: input.to,
      ...(input.reviewedAt ? { reviewedAt: input.reviewedAt } : {}),
      ...(input.reviewedById ? { reviewedById: input.reviewedById } : {}),
      ...(input.rejectReason ? { rejectReason: input.rejectReason } : {}),
    },
  });
  return count;
}

/**
 * [VI] Đặt ảnh đang dùng của một người (null là gỡ ảnh). / [EN] Sets a user's current photo (null removes it).
 * @req 6.1
 */
export async function setAvatarPhoto(
  db: AccountsDb,
  userId: string,
  photoId: string | null,
): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { avatarPhotoId: photoId } });
}

/** [VI] Một ảnh trong hàng chờ duyệt. / [EN] One photo in the review queue. */
export interface PendingPhotoRow {
  id: string;
  createdAt: Date;
  sizeBytes: number;
  scanStatus: ScanStatus | null;
  scanFindings: string[];
  user: {
    id: string;
    displayName: string;
    username: string;
    avatarPhotoId: string | null;
    roleGrants: { role: "OWNER" | "STAFF" | "TEACHER" | "STUDENT" }[];
  };
}

/**
 * [VI] Ảnh chờ người duyệt (G5-04): còn PENDING và bộ quét đã phát hiện liên lạc, quét lỗi, hoặc chưa từng quét. Ảnh
 *      đang quét không vào hàng duyệt.
 * [EN] Photos awaiting a human (G5-04): still PENDING and the scanner found a contact, failed, or never ran. Photos being
 *      scanned stay out of the queue.
 */
function awaitingReview() {
  const flagged: ScanStatus[] = ["HIT", "FAILED"];
  return {
    status: "PENDING" as const,
    OR: [{ scanStatus: null }, { scanStatus: { in: flagged } }],
  };
}

/**
 * [VI] Hàng chờ duyệt, cũ trước. / [EN] The review queue, oldest first.
 * @req 6.1
 */
export function pendingPhotos(db: AccountsDb, take: number): Promise<PendingPhotoRow[]> {
  return db.profilePhoto.findMany({
    where: awaitingReview(),
    orderBy: { createdAt: "asc" },
    take,
    select: {
      id: true,
      createdAt: true,
      sizeBytes: true,
      scanStatus: true,
      scanFindings: true,
      user: {
        select: {
          id: true,
          displayName: true,
          username: true,
          avatarPhotoId: true,
          roleGrants: { select: { role: true } },
        },
      },
    },
  });
}

/**
 * [VI] Số ảnh đang chờ duyệt. / [EN] How many photos await review.
 * @req 6.1
 */
export function countPendingPhotos(db: AccountsDb): Promise<number> {
  return db.profilePhoto.count({ where: awaitingReview() });
}

/**
 * [VI] Xóa tài khoản nếu chưa từng đăng nhập (vai trò, phiên… xóa theo). / [EN] Deletes an account that never signed in.
 * @req T
 */
export async function deleteNeverUsedAccount(db: AccountsDb, userId: string): Promise<boolean> {
  const { count } = await db.user.deleteMany({ where: { id: userId, lastLoginAt: null } });
  return count === 1;
}

/** [VI] Đã đăng nhập lần nào chưa. / [EN] Whether the account ever signed in. */
export async function hasSignedIn(db: AccountsDb, userId: string): Promise<boolean> {
  const row = await db.user.findUnique({ where: { id: userId }, select: { lastLoginAt: true } });
  return row?.lastLoginAt != null;
}
