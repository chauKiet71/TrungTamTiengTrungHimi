/**
 * [VI] Admin quản lý tài khoản (3A, G1-11): danh sách, tạo, khóa, mở khóa, reset mật khẩu, mở khóa sớm khi sai mật khẩu
 *      5 lần, Chủ TT đặt lại 2FA; người dùng tự tạo lại mã dự phòng; lệnh CLI đặt lại 2FA khi không còn Chủ TT nào vào
 *      được. Mỗi thao tác gọi policy ở dòng đầu và ghi audit trong cùng transaction.
 *      Chốt 17/12/2026: Giáo vụ chỉ quản lý tài khoản GV và HV; tài khoản Chủ TT/Giáo vụ và việc đặt lại 2FA chỉ Chủ TT
 *      làm. Không ai tự khóa, tự reset chính mình ở đây (đổi mật khẩu của mình đi luồng riêng).
 *      Mật khẩu tạm chỉ trả về một lần cho admin, DB chỉ giữ hash, người dùng phải đổi ngay lần đăng nhập đầu.
 * [EN] Account administration (3A, G1-11): list, create, lock, unlock, reset password, early unlock after 5 wrong
 *      passwords, owner resets 2FA; users regenerate their own recovery codes; a CLI resets 2FA when no owner can sign
 *      in. Every operation calls policy first and audits inside the same transaction.
 *      Decided 17/12/2026: staff only manage teacher and student accounts; owner/staff accounts and 2FA resets are
 *      owner-only. Nobody locks or resets their own account here (own password changes have their own flow).
 *      The temporary password is returned to the admin exactly once; the DB keeps only the hash and the user must
 *      change it on the first sign-in.
 * @req 3A, 7, 9
 * @see ADR-0002
 */
import { recordAudit } from "@ttt/audit";
import {
  generateRecoveryCodes,
  generateTemporaryPassword,
  hashPassword,
  hashRecoveryCode,
  normalizeRecoveryCode,
  openSecret,
  verifyTotp,
} from "@ttt/crypto";
import { can } from "@ttt/policy";
import { toSearchText, type Role } from "@ttt/shared";
import { isUniqueViolation, type DbClient, type TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import {
  firstFreeUsername,
  hasAdminRole,
  isValidUsername,
  normalizeUsername,
  suggestUsernameBase,
} from "./rules";
import {
  primaryRole,
  resolveSession,
  throttled,
  totpAad,
  twoFactorThrottleKey,
  wrongCode,
  type AccountsDeps,
} from "./service";
import { toActor, type SessionView } from "./views";

/** [VI] Trạng thái tài khoản. / [EN] Account status. */
export type AccountStatusView = "ACTIVE" | "PENDING_CONSENT" | "LOCKED" | "DEACTIVATED";

/** [VI] Một dòng trong danh sách tài khoản. / [EN] One row of the account list. */
export interface AccountRow {
  id: string;
  username: string;
  displayName: string;
  roles: Role[];
  status: AccountStatusView;
  lockReason: string | null;
  lockedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  /** [VI] Chưa đổi mật khẩu tạm. / [EN] Still on the temporary password. */
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  /** [VI] Đang bị khóa do sai mật khẩu, còn bao nhiêu giây. / [EN] Seconds left on a wrong-password lock. */
  signInLockedSeconds: number | null;
  isSelf: boolean;
  /** [VI] Người xem được khóa, reset tài khoản này. / [EN] The viewer may lock or reset this account. */
  canManage: boolean;
  /** [VI] Người xem được đặt lại 2FA của tài khoản này. / [EN] The viewer may reset this account's 2FA. */
  canResetTwoFactor: boolean;
}

/** [VI] Số dòng mỗi trang. / [EN] Rows per page. */
export const ACCOUNTS_PAGE_SIZE = 25;

/** [VI] Kết quả danh sách. / [EN] List outcome. */
export type AccountListResult =
  | { ok: true; rows: AccountRow[]; total: number; page: number; pageCount: number }
  | { ok: false; reason: "forbidden" };

/** [VI] Quyền của người đang thao tác. / [EN] What the acting user may do. */
interface AdminScope {
  manage: boolean;
  manageAdmins: boolean;
  resetTwoFactor: boolean;
}

function scopeOf(deps: Pick<AccountsDeps, "now">, session: SessionView): AdminScope {
  const actor = toActor(session, deps.now());
  return {
    manage: can(actor, "account.manage").allowed,
    manageAdmins: can(actor, "account.manageAdmin").allowed,
    resetTwoFactor: can(actor, "account.resetTwoFactor").allowed,
  };
}

/**
 * [VI] Người xem có quản lý được tài khoản có các vai trò này không. / [EN] Whether the viewer may manage these roles.
 */
function mayManage(scope: AdminScope, roles: readonly Role[]): boolean {
  return scope.manage && (!hasAdminRole(roles) || scope.manageAdmins);
}

function userActor(session: SessionView) {
  return { kind: "user", userId: session.user.id, role: primaryRole(session.user.roles) } as const;
}

/**
 * [VI] Danh sách tài khoản có tìm kiếm, lọc theo vai trò và trạng thái, 25 dòng mỗi trang. Mỗi dòng ghi sẵn người xem
 *      được làm gì, để giao diện chỉ hiện nút hợp lệ (server vẫn kiểm lại khi bấm).
 * [EN] Account list with search and role/status filters, 25 rows per page. Each row says what the viewer may do so the
 *      UI only shows valid buttons (the server checks again on every click).
 * @req 3A, 7
 */
export async function listAccountsForAdmin(
  deps: AccountsDeps,
  session: SessionView,
  query: { search?: string; role?: Role; status?: AccountStatusView; page?: number },
): Promise<AccountListResult> {
  const scope = scopeOf(deps, session);
  if (!scope.manage) return { ok: false, reason: "forbidden" };
  const page = Math.max(1, Math.floor(query.page ?? 1));
  // [VI] Tìm không dấu (G2-01). / [EN] Accent-free search (G2-01).
  const search = toSearchText(query.search?.slice(0, 64) ?? "");
  const { rows, total } = await repo.listAccounts(deps.db, {
    search: search || undefined,
    role: query.role,
    status: query.status,
    skip: (page - 1) * ACCOUNTS_PAGE_SIZE,
    take: ACCOUNTS_PAGE_SIZE,
  });
  const locks = await Promise.all(rows.map((row) => deps.throttle.lockedFor(row.username)));
  return {
    ok: true,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / ACCOUNTS_PAGE_SIZE)),
    rows: rows.map((row, index) => {
      const roles = row.roleGrants.map((grant) => grant.role);
      const isSelf = row.id === session.user.id;
      return {
        id: row.id,
        username: row.username,
        displayName: row.displayName,
        roles,
        status: row.status,
        lockReason: row.lockReason,
        lockedAt: row.lockedAt,
        lastLoginAt: row.lastLoginAt,
        createdAt: row.createdAt,
        mustChangePassword: row.mustChangePassword,
        twoFactorEnabled: Boolean(row.totpSecret?.confirmedAt),
        signInLockedSeconds: locks[index] ?? null,
        isSelf,
        canManage: !isSelf && mayManage(scope, roles),
        canResetTwoFactor: !isSelf && scope.resetTwoFactor && Boolean(row.totpSecret?.confirmedAt),
      };
    }),
  };
}

/** [VI] Lựa chọn cho form tạo tài khoản. / [EN] Choices for the create-account form. */
export type AccountFormOptions =
  | { ok: true; roles: Role[]; branches: { id: string; code: string; name: string }[] }
  | { ok: false; reason: "forbidden" };

/**
 * [VI] Vai trò người xem được tạo và danh sách cơ sở. / [EN] Roles the viewer may create, and the branches.
 * @req 3A, 7
 */
export async function accountFormOptions(
  deps: AccountsDeps,
  session: SessionView,
): Promise<AccountFormOptions> {
  const scope = scopeOf(deps, session);
  if (!scope.manage) return { ok: false, reason: "forbidden" };
  const roles: Role[] = scope.manageAdmins
    ? ["OWNER", "STAFF", "TEACHER", "STUDENT"]
    : ["TEACHER", "STUDENT"];
  return { ok: true, roles, branches: await repo.listBranches(deps.db) };
}

/** [VI] Tài khoản đã kiểm, sẵn sàng ghi. / [EN] A validated account, ready to insert. */
export interface AccountDraft {
  role: Role;
  displayName: string;
  username: string;
  branchId: string | null;
  passwordHash: string;
  temporaryPassword: string;
  createdBy: SessionView;
}

/** [VI] Lỗi khi chuẩn bị tài khoản. / [EN] Draft failure. */
export type PrepareAccountFailure =
  | { ok: false; reason: "forbidden" }
  | { ok: false; reason: "invalid_name" | "invalid_username" | "invalid_branch" }
  | { ok: false; reason: "username_taken"; suggestion: string };

/** [VI] Độ dài họ tên. / [EN] Display name length limits. */
const NAME_MIN = 2;
const NAME_MAX = 80;

/**
 * [VI] Kiểm quyền và dữ liệu cho tài khoản mới, gợi ý tên khác khi trùng, tạo mật khẩu tạm và băm sẵn (ngoài
 *      transaction, vì argon2 chậm). Module students dùng hàm này khi tạo tài khoản HV.
 * [EN] Checks permission and input for a new account, suggests another name on a clash, creates and pre-hashes the
 *      temporary password (outside the transaction, argon2 is slow). The students module uses this for student accounts.
 * @req 3A, 7
 */
export async function prepareAccount(
  deps: Pick<AccountsDeps, "db" | "now">,
  session: SessionView,
  input: {
    role: Role;
    displayName: string;
    username: string;
    branchId?: string | null;
    /**
     * [VI] G2-22: nhập Excel truyền sẵn một mã băm dùng chung cho cả lô (mật khẩu ngẫu nhiên không ai biết), không băm
     *      từng dòng và không có mật khẩu tạm; admin cấp mật khẩu lần đầu bằng "Đặt lại mật khẩu" (3A).
     * [EN] G2-22: Excel imports pass one shared hash for the whole batch (a random password nobody knows), skipping
     *      per-row hashing and the temporary password; admins issue the first password with "Reset password" (3A).
     */
    passwordHash?: string;
  },
): Promise<{ ok: true; draft: AccountDraft } | PrepareAccountFailure> {
  const scope = scopeOf(deps, session);
  if (!mayManage(scope, [input.role])) return { ok: false, reason: "forbidden" };
  const displayName = input.displayName.trim().replace(/\s+/g, " ");
  if (displayName.length < NAME_MIN || displayName.length > NAME_MAX) {
    return { ok: false, reason: "invalid_name" };
  }
  const username = normalizeUsername(input.username);
  if (!isValidUsername(username)) return { ok: false, reason: "invalid_username" };
  const taken = await repo.takenUsernames(deps.db, username);
  if (taken.has(username)) {
    return { ok: false, reason: "username_taken", suggestion: firstFreeUsername(username, taken) };
  }

  // [VI] Chủ TT phụ trách mọi cơ sở (branchId rỗng). Vai trò khác cần một cơ sở; chỉ có một thì tự chọn.
  // [EN] Owners cover every branch (null branchId). Other roles need one; with a single branch it is picked automatically.
  let branchId: string | null = null;
  if (input.role !== "OWNER") {
    const branches = await repo.listBranches(deps.db);
    const chosen = input.branchId
      ? branches.find((branch) => branch.id === input.branchId)
      : branches.length === 1
        ? branches[0]
        : undefined;
    if (!chosen) return { ok: false, reason: "invalid_branch" };
    branchId = chosen.id;
  }

  const temporaryPassword = input.passwordHash ? "" : generateTemporaryPassword();
  return {
    ok: true,
    draft: {
      role: input.role,
      displayName,
      username,
      branchId,
      passwordHash: input.passwordHash ?? (await hashPassword(temporaryPassword)),
      temporaryPassword,
      createdBy: session,
    },
  };
}

/**
 * [VI] Mã băm của một mật khẩu ngẫu nhiên không ai giữ: tài khoản dùng mã này không đăng nhập được cho tới khi admin
 *      đặt lại mật khẩu (G2-22, tài khoản nhập từ Excel ở trạng thái chưa kích hoạt).
 * [EN] The hash of a random password nobody keeps: accounts using it cannot sign in until an admin resets the
 *      password (G2-22, accounts imported from Excel start unactivated).
 * @req T, 3A
 */
export async function unusablePasswordHash(): Promise<string> {
  return hashPassword(generateTemporaryPassword() + generateTemporaryPassword());
}

/**
 * [VI] Xóa một tài khoản chưa từng đăng nhập (hủy lô nhập, G2-22), trong transaction của người gọi. Đã đăng nhập thì
 *      không xóa, trả false. Hồ sơ HV/GV phải được xóa trước (khóa ngoại Restrict).
 * [EN] Deletes an account that never signed in (undoing an import batch, G2-22), inside the caller's transaction.
 *      Signed-in accounts are kept and false is returned. Student/teacher profiles must go first (Restrict keys).
 * @req T
 */
export async function deleteNeverUsedAccount(tx: TxClient, userId: string): Promise<boolean> {
  return repo.deleteNeverUsedAccount(tx, userId);
}

/**
 * [VI] Tài khoản đã đăng nhập lần nào chưa (hủy lô nhập chỉ khi chưa). / [EN] Whether an account ever signed in.
 * @req T
 */
export async function hasSignedIn(db: DbClient | TxClient, userId: string): Promise<boolean> {
  return repo.hasSignedIn(db, userId);
}

/**
 * [VI] Ghi tài khoản đã chuẩn bị, trong transaction của người gọi, kèm audit `account.created`.
 * [EN] Inserts a prepared account inside the caller's transaction, with an `account.created` audit entry.
 * @req 3A
 */
export async function insertPreparedAccount(
  tx: TxClient,
  draft: AccountDraft,
  options: { status: "ACTIVE" | "PENDING_CONSENT"; ipAddress?: string; now: Date },
): Promise<{ userId: string; username: string }> {
  const created = await repo.insertAccount(tx, {
    username: draft.username,
    displayName: draft.displayName,
    passwordHash: draft.passwordHash,
    status: options.status,
    role: draft.role,
    branchId: draft.branchId,
    grantedById: draft.createdBy.user.id,
    now: options.now,
  });
  await recordAudit(tx, {
    actor: userActor(draft.createdBy),
    action: "account.created",
    resource: { type: "User", id: created.id },
    ip: options.ipAddress,
    metadata: { role: draft.role, status: options.status },
  });
  return { userId: created.id, username: created.username };
}

/** [VI] Kết quả tạo tài khoản. / [EN] Account creation outcome. */
export type CreateAccountResult =
  | { ok: true; userId: string; username: string; temporaryPassword: string }
  | PrepareAccountFailure
  | { ok: false; reason: "student_needs_profile" | "teacher_needs_profile" };

/**
 * [VI] Tạo tài khoản Chủ TT hoặc Giáo vụ. Tài khoản HV cần ngày sinh và phụ huynh nên đi qua module students; tài khoản
 *      GV đi qua module teachers để luôn có hồ sơ GV đi kèm (G2-02).
 * [EN] Creates an owner or staff account. Student accounts need a birth date and guardians, so they go through the
 *      students module; teacher accounts go through the teachers module so a teacher profile always comes with them
 *      (G2-02).
 * @req 3A, 3C, 7
 */
export async function createAccount(
  deps: AccountsDeps,
  session: SessionView,
  input: {
    role: Role;
    displayName: string;
    username: string;
    branchId?: string | null;
    ipAddress?: string;
  },
): Promise<CreateAccountResult> {
  if (input.role === "STUDENT") return { ok: false, reason: "student_needs_profile" };
  if (input.role === "TEACHER") return { ok: false, reason: "teacher_needs_profile" };
  const prepared = await prepareAccount(deps, session, input);
  if (!prepared.ok) return prepared;
  const { draft } = prepared;
  try {
    const created = await deps.transact((tx) =>
      insertPreparedAccount(tx, draft, {
        status: "ACTIVE",
        ipAddress: input.ipAddress,
        now: deps.now(),
      }),
    );
    return { ok: true, ...created, temporaryPassword: draft.temporaryPassword };
  } catch (error) {
    // [VI] Hai admin tạo cùng tên một lúc. / [EN] Two admins created the same name at once.
    if (isUniqueViolation(error)) {
      return { ok: false, reason: "username_taken", suggestion: `${draft.username}2` };
    }
    throw error;
  }
}

/** [VI] Lỗi chung khi thao tác lên một tài khoản. / [EN] Shared failures when acting on an account. */
export type TargetFailure =
  { ok: false; reason: "forbidden" } | { ok: false; reason: "not_found" | "self" };

type LoadedTarget = NonNullable<Awaited<ReturnType<typeof repo.findAccountForAdmin>>>;

/**
 * [VI] Tải tài khoản đích và kiểm người xem được quản lý nó. / [EN] Loads the target and checks the viewer may manage it.
 */
async function loadManageable(
  deps: AccountsDeps,
  session: SessionView,
  userId: string,
): Promise<{ ok: true; target: LoadedTarget; roles: Role[] } | TargetFailure> {
  const scope = scopeOf(deps, session);
  if (!scope.manage) return { ok: false, reason: "forbidden" };
  if (userId === session.user.id) return { ok: false, reason: "self" };
  const target = await repo.findAccountForAdmin(deps.db, userId);
  if (!target) return { ok: false, reason: "not_found" };
  const roles = target.roleGrants.map((grant) => grant.role);
  if (!mayManage(scope, roles)) return { ok: false, reason: "forbidden" };
  return { ok: true, target, roles };
}

/** [VI] Kết quả khóa. / [EN] Lock outcome. */
export type LockAccountResult =
  | { ok: true; sessionsEnded: number }
  | TargetFailure
  | { ok: false; reason: "already_locked" | "deactivated" | "last_owner" | "invalid_reason" };

/** [VI] Lý do khóa dài tối đa. / [EN] Maximum lock reason length. */
export const MAX_LOCK_REASON = 200;

/**
 * [VI] Khóa tài khoản: không đăng nhập được, mọi phiên đang mở kết thúc ngay. Lưu trạng thái cũ để mở lại đúng (HV chưa
 *      có đồng ý phụ huynh mở ra vẫn "chờ đồng ý"). Không khóa được Chủ TT cuối cùng còn hoạt động.
 * [EN] Locks an account: no sign-in, and every open session ends at once. The old status is kept so unlocking restores
 *      it (a minor without consent goes back to "awaiting consent"). The last active owner cannot be locked.
 * @req 3A, 5
 */
export async function lockAccount(
  deps: AccountsDeps,
  session: SessionView,
  input: { userId: string; reason?: string; ipAddress?: string },
): Promise<LockAccountResult> {
  const loaded = await loadManageable(deps, session, input.userId);
  if (!loaded.ok) return loaded;
  const { target, roles } = loaded;
  if (target.status === "LOCKED") return { ok: false, reason: "already_locked" };
  if (target.status === "DEACTIVATED") return { ok: false, reason: "deactivated" };
  const reason = input.reason?.trim() ?? "";
  if (reason.length > MAX_LOCK_REASON) return { ok: false, reason: "invalid_reason" };
  if (roles.includes("OWNER") && target.status === "ACTIVE") {
    if ((await repo.countActiveOwners(deps.db)) <= 1) return { ok: false, reason: "last_owner" };
  }

  const now = deps.now();
  const sessionsEnded = await deps.transact(async (tx) => {
    const locked = await repo.lockAccount(tx, {
      userId: target.id,
      from: target.status,
      byId: session.user.id,
      reason: reason || null,
      now,
    });
    if (!locked) return null;
    const ended = await repo.revokeUserSessions(tx, target.id, "ACCOUNT_LOCKED", now);
    await recordAudit(tx, {
      actor: userActor(session),
      action: "account.locked",
      resource: { type: "User", id: target.id },
      ip: input.ipAddress,
      metadata: { previousStatus: target.status, sessionsEnded: ended, reason: reason || null },
    });
    return ended;
  });
  return sessionsEnded === null
    ? { ok: false, reason: "already_locked" }
    : { ok: true, sessionsEnded };
}

/** [VI] Kết quả mở khóa. / [EN] Unlock outcome. */
export type UnlockAccountResult =
  | { ok: true; restoredStatus: "ACTIVE" | "PENDING_CONSENT" }
  | TargetFailure
  | { ok: false; reason: "not_locked" };

/**
 * [VI] Mở khóa: về lại trạng thái trước khi khóa. / [EN] Unlocks, restoring the status from before the lock.
 * @req 3A
 */
export async function unlockAccount(
  deps: AccountsDeps,
  session: SessionView,
  input: { userId: string; ipAddress?: string },
): Promise<UnlockAccountResult> {
  const loaded = await loadManageable(deps, session, input.userId);
  if (!loaded.ok) return loaded;
  const { target } = loaded;
  if (target.status !== "LOCKED") return { ok: false, reason: "not_locked" };
  const restoredStatus =
    target.statusBeforeLock === "PENDING_CONSENT" ? "PENDING_CONSENT" : "ACTIVE";

  const done = await deps.transact(async (tx) => {
    if (!(await repo.unlockAccount(tx, target.id, restoredStatus))) return false;
    await recordAudit(tx, {
      actor: userActor(session),
      action: "account.unlocked",
      resource: { type: "User", id: target.id },
      ip: input.ipAddress,
      metadata: { restoredStatus },
    });
    return true;
  });
  return done ? { ok: true, restoredStatus } : { ok: false, reason: "not_locked" };
}

/** [VI] Kết quả reset mật khẩu. / [EN] Password reset outcome. */
export type ResetPasswordResult =
  | { ok: true; username: string; temporaryPassword: string; sessionsEnded: number }
  | TargetFailure
  | { ok: false; reason: "deactivated" };

/**
 * [VI] Reset mật khẩu: tạo mật khẩu tạm mới (hiện cho admin một lần), người dùng phải đổi khi đăng nhập, mọi phiên đang
 *      mở kết thúc, khóa do sai mật khẩu (nếu có) được gỡ để đăng nhập được ngay. 2FA giữ nguyên.
 * [EN] Resets the password: a new temporary password (shown to the admin once), which the user must change at sign-in;
 *      every open session ends and any wrong-password lock is lifted so they can sign in at once. 2FA is unchanged.
 * @req 3A, 9
 */
export async function resetPassword(
  deps: AccountsDeps,
  session: SessionView,
  input: { userId: string; ipAddress?: string },
): Promise<ResetPasswordResult> {
  const loaded = await loadManageable(deps, session, input.userId);
  if (!loaded.ok) return loaded;
  const { target } = loaded;
  if (target.status === "DEACTIVATED") return { ok: false, reason: "deactivated" };

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const now = deps.now();
  const sessionsEnded = await deps.transact(async (tx) => {
    await repo.setTemporaryPassword(tx, target.id, passwordHash);
    const ended = await repo.revokeUserSessions(tx, target.id, "PASSWORD_RESET", now);
    await recordAudit(tx, {
      actor: userActor(session),
      action: "account.passwordReset",
      resource: { type: "User", id: target.id },
      ip: input.ipAddress,
      metadata: { sessionsEnded: ended },
    });
    return ended;
  });
  await deps.throttle.clear(target.username);
  return { ok: true, username: target.username, temporaryPassword, sessionsEnded };
}

/** [VI] Kết quả mở khóa sớm. / [EN] Early unlock outcome. */
export type ClearSignInLockResult =
  { ok: true } | TargetFailure | { ok: false; reason: "not_locked" };

/**
 * [VI] Mở khóa sớm tài khoản đang bị khóa 15 phút do sai mật khẩu 5 lần (người dùng gọi điện nhờ, admin đã xác minh).
 * [EN] Lifts the 15-minute lock after 5 wrong passwords early (the user called in and the admin verified them).
 * @req 3A
 */
export async function clearSignInLock(
  deps: AccountsDeps,
  session: SessionView,
  input: { userId: string; ipAddress?: string },
): Promise<ClearSignInLockResult> {
  const loaded = await loadManageable(deps, session, input.userId);
  if (!loaded.ok) return loaded;
  const { target } = loaded;
  if ((await deps.throttle.lockedFor(target.username)) === null) {
    return { ok: false, reason: "not_locked" };
  }
  await deps.throttle.clear(target.username);
  await deps.transact((tx) =>
    recordAudit(tx, {
      actor: userActor(session),
      action: "account.signInLockCleared",
      resource: { type: "User", id: target.id },
      ip: input.ipAddress,
    }),
  );
  return { ok: true };
}

/** [VI] Kết quả đặt lại 2FA. / [EN] 2FA reset outcome. */
export type ResetTwoFactorResult =
  | { ok: true; sessionsEnded: number }
  | { ok: false; reason: "forbidden" }
  | { ok: false; reason: "not_found" | "self" | "not_enabled" };

/** [VI] Người thực hiện ghi vào audit. / [EN] Actor recorded in audit. */
type AuditActor = { kind: "user"; userId: string; role: Role } | { kind: "system"; job: string };

/**
 * [VI] Chủ TT đặt lại 2FA cho người mất điện thoại và mã dự phòng: xóa bí mật TOTP và mã dự phòng, kết thúc mọi phiên.
 *      Lần đăng nhập sau người đó phải bật 2FA lại từ đầu (quét QR mới).
 * [EN] An owner resets 2FA for someone who lost both phone and recovery codes: deletes the TOTP secret and recovery
 *      codes and ends every session. On their next sign-in they must set 2FA up again (scan a new QR code).
 * @req 3A, 9
 */
export async function resetTwoFactor(
  deps: AccountsDeps,
  session: SessionView,
  input: { userId: string; ipAddress?: string },
): Promise<ResetTwoFactorResult> {
  if (!scopeOf(deps, session).resetTwoFactor) return { ok: false, reason: "forbidden" };
  if (input.userId === session.user.id) return { ok: false, reason: "self" };
  const target = await repo.findAccountForAdmin(deps.db, input.userId);
  if (!target) return { ok: false, reason: "not_found" };
  return removeTwoFactor(deps, target, { actor: userActor(session), ipAddress: input.ipAddress });
}

/**
 * [VI] Phần chung của đặt lại 2FA (giao diện và CLI). / [EN] Shared 2FA reset body (UI and CLI).
 */
async function removeTwoFactor(
  deps: AccountsDeps,
  target: { id: string; username: string },
  options: { actor: AuditActor; ipAddress?: string },
): Promise<{ ok: true; sessionsEnded: number } | { ok: false; reason: "not_enabled" }> {
  const now = deps.now();
  const sessionsEnded = await deps.transact(async (tx) => {
    if (!(await repo.deleteTwoFactor(tx, target.id))) return null;
    const ended = await repo.revokeUserSessions(tx, target.id, "TWO_FACTOR_RESET", now);
    await recordAudit(tx, {
      actor: options.actor,
      action: "account.twoFactorReset",
      resource: { type: "User", id: target.id },
      ip: options.ipAddress,
      metadata: { sessionsEnded: ended },
    });
    return ended;
  });
  if (sessionsEnded === null) return { ok: false, reason: "not_enabled" };
  await deps.throttle.clear(twoFactorThrottleKey(target.username));
  return { ok: true, sessionsEnded };
}

/**
 * [VI] Lệnh CLI trên máy chủ: đặt lại 2FA theo tên đăng nhập khi không còn Chủ TT nào vào được. Ghi audit là tác vụ
 *      hệ thống. Không có đường gọi từ web.
 * [EN] Server CLI: resets 2FA by username when no owner can sign in. Audited as a system job. Not reachable from the web.
 * @req 3A, 9
 */
export async function resetTwoFactorFromServer(
  deps: AccountsDeps,
  rawUsername: string,
): Promise<
  { ok: true; sessionsEnded: number } | { ok: false; reason: "not_found" | "not_enabled" }
> {
  const target = await repo.findAccountByUsername(deps.db, normalizeUsername(rawUsername));
  if (!target) return { ok: false, reason: "not_found" };
  return removeTwoFactor(deps, target, { actor: { kind: "system", job: "cli.resetTwoFactor" } });
}

/** [VI] Kết quả tạo Chủ TT đầu tiên. / [EN] First-owner bootstrap outcome. */
export type BootstrapOwnerResult =
  | { ok: true; username: string; temporaryPassword: string; branchCreated: boolean }
  | { ok: false; reason: "owner_exists" | "invalid_name" | "invalid_username" };

/**
 * [VI] Lệnh CLI trên máy chủ mới (G1-13): tạo tài khoản Chủ TT ĐẦU TIÊN, và cơ sở đầu tiên nếu chưa có. Chỉ chạy được khi
 *      chưa có Chủ TT nào, nên không thể dùng để chiếm quyền một hệ thống đang chạy. Mật khẩu tạm hiện một lần; lần đầu
 *      đăng nhập bắt đổi mật khẩu và cài 2FA (G1-08, G1-09). Ghi audit là tác vụ hệ thống. Không có đường gọi từ web.
 * [EN] Server CLI on a fresh install (G1-13): creates the FIRST owner account, plus the first branch if none exists. It
 *      only works while no owner exists, so it cannot take over a running system. The temporary password is shown
 *      once; the first sign-in forces a password change and 2FA setup (G1-08, G1-09). Audited as a system job. Not
 *      reachable from the web.
 * @req 3A, 9
 */
export async function bootstrapOwnerFromServer(
  deps: AccountsDeps,
  input: { username: string; displayName: string; branchName?: string },
): Promise<BootstrapOwnerResult> {
  const displayName = input.displayName.trim().replace(/\s+/g, " ");
  if (displayName.length < NAME_MIN || displayName.length > NAME_MAX) {
    return { ok: false, reason: "invalid_name" };
  }
  const username = normalizeUsername(input.username);
  if (!isValidUsername(username)) return { ok: false, reason: "invalid_username" };
  if (await repo.ownerExists(deps.db)) return { ok: false, reason: "owner_exists" };

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const now = deps.now();
  const actor = { kind: "system", job: "cli.bootstrapOwner" } as const;
  const outcome = await deps.transact(async (tx) => {
    // [VI] Kiểm lại trong transaction để hai lần chạy cùng lúc không tạo hai Chủ TT. / [EN] Re-check inside the transaction.
    if (await repo.ownerExists(tx)) return null;
    let branchCreated = false;
    if ((await repo.listBranches(tx)).length === 0) {
      const branch = await repo.insertBranch(tx, {
        code: "CS1",
        name: input.branchName?.trim() || "Cơ sở chính",
      });
      branchCreated = true;
      await recordAudit(tx, {
        actor,
        action: "branch.created",
        resource: { type: "Branch", id: branch.id },
      });
    }
    const created = await repo.insertAccount(tx, {
      username,
      displayName,
      passwordHash,
      status: "ACTIVE",
      role: "OWNER",
      branchId: null,
      grantedById: null,
      now,
    });
    await recordAudit(tx, {
      actor,
      action: "account.created",
      resource: { type: "User", id: created.id },
      metadata: { role: "OWNER", status: "ACTIVE" },
    });
    return { username: created.username, branchCreated };
  });
  if (!outcome) return { ok: false, reason: "owner_exists" };
  return { ok: true, ...outcome, temporaryPassword };
}

/** [VI] Một tài khoản admin đang bị khóa do sai mật khẩu. / [EN] An admin account under a wrong-password lock. */
export interface LockedAdmin {
  userId: string;
  username: string;
  displayName: string;
  roles: Role[];
  secondsLeft: number;
}

/**
 * [VI] Tài khoản Chủ TT/Giáo vụ đang bị khóa 15 phút do sai mật khẩu, để báo cho Chủ TT ở trang chủ (có thể có người
 *      đang dò mật khẩu). Chỉ Chủ TT xem; người khác nhận danh sách rỗng.
 * [EN] Owner/staff accounts under a 15-minute wrong-password lock, flagged to owners on the home page (someone may be
 *      guessing passwords). Owners only; anyone else gets an empty list.
 * @req 3A, 9
 */
export async function lockedAdminAccounts(
  deps: AccountsDeps,
  session: SessionView,
): Promise<LockedAdmin[]> {
  if (!scopeOf(deps, session).manageAdmins) return [];
  const admins = await repo.listActiveAdmins(deps.db);
  const locks = await Promise.all(admins.map((admin) => deps.throttle.lockedFor(admin.username)));
  return admins.flatMap((admin, index) => {
    const secondsLeft = locks[index];
    return secondsLeft
      ? [
          {
            userId: admin.id,
            username: admin.username,
            displayName: admin.displayName,
            roles: admin.roleGrants.map((grant) => grant.role),
            secondsLeft,
          },
        ]
      : [];
  });
}

/** [VI] Tình trạng bảo mật của chính mình. / [EN] One's own security status. */
export interface SecurityOverview {
  twoFactorRequired: boolean;
  twoFactorEnabled: boolean;
  recoveryCodesLeft: number;
}

/**
 * [VI] Trang "Bảo mật tài khoản": 2FA đã bật chưa, còn bao nhiêu mã dự phòng.
 * [EN] The "Account security" page: whether 2FA is on and how many recovery codes are left.
 * @req 3A
 */
export async function securityOverview(
  deps: AccountsDeps,
  session: SessionView,
): Promise<SecurityOverview> {
  const totp = await repo.findTotp(deps.db, session.user.id);
  const enabled = Boolean(totp?.confirmedAt);
  return {
    twoFactorRequired: hasAdminRole(session.user.roles),
    twoFactorEnabled: enabled,
    recoveryCodesLeft: enabled ? await repo.countUnusedRecoveryCodes(deps.db, session.user.id) : 0,
  };
}

/** [VI] Kết quả tạo lại mã dự phòng. / [EN] Recovery code regeneration outcome. */
export type RegenerateRecoveryCodesResult =
  | { ok: true; recoveryCodes: string[] }
  | { ok: false; reason: "no_session" }
  | { ok: false; reason: "not_enabled" | "invalid_code" }
  | { ok: false; reason: "wrong_code"; failuresLeft: number }
  | { ok: false; reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number };

/**
 * [VI] Tự tạo bộ 10 mã dự phòng mới (bộ cũ hết hiệu lực). Phải nhập mã 6 số đang hiện trong ứng dụng để chứng minh
 *      còn giữ điện thoại; sai thì đếm chung bộ đếm 2FA (5 lần khóa 15 phút).
 * [EN] Creates a fresh set of 10 recovery codes (the old set stops working). Requires the 6-digit code currently in the
 *      app to prove the phone is still at hand; wrong codes share the 2FA counter (5 locks for 15 minutes).
 * @req 3A, 9
 */
export async function regenerateRecoveryCodes(
  deps: AccountsDeps,
  token: string | undefined,
  input: { code: string; ipAddress?: string },
): Promise<RegenerateRecoveryCodesResult> {
  const lookup = await resolveSession(deps, token, { touch: true });
  if (lookup.status !== "active") return { ok: false, reason: "no_session" };
  const { user } = lookup.session;
  const totp = await repo.findTotp(deps.db, user.id);
  if (!totp?.confirmedAt) return { ok: false, reason: "not_enabled" };
  const digits = input.code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return { ok: false, reason: "invalid_code" };

  const throttleKey = twoFactorThrottleKey(user.username);
  const gate = await deps.throttle.reserve(throttleKey, input.ipAddress);
  if (!gate.allowed) return throttled(gate);
  const now = deps.now();
  const secret = openSecret(totp.secretBox, deps.twoFactorKey, totpAad(user.id));
  const step = verifyTotp(secret, digits, now, { afterStep: totp.lastUsedStep });
  if (step === null) return wrongCode(deps, throttleKey, gate.attempt);

  const recoveryCodes = generateRecoveryCodes();
  const hashes = recoveryCodes.map((code) => hashRecoveryCode(normalizeRecoveryCode(code) ?? code));
  const saved = await deps.transact(async (tx) => {
    // [VI] Mã 6 số chỉ dùng một lần. / [EN] A 6-digit code works once.
    if (!(await repo.recordTotpUse(tx, user.id, step))) return false;
    await repo.replaceRecoveryCodes(tx, user.id, hashes, now);
    await recordAudit(tx, {
      actor: { kind: "user", userId: user.id, role: primaryRole(user.roles) },
      action: "account.recoveryCodesRegenerated",
      resource: { type: "User", id: user.id },
      ip: input.ipAddress,
      metadata: { recoveryCodesIssued: recoveryCodes.length },
    });
    return true;
  });
  if (!saved) return wrongCode(deps, throttleKey, gate.attempt);
  await deps.throttle.succeeded(throttleKey, input.ipAddress);
  return { ok: true, recoveryCodes };
}

/**
 * [VI] Gợi ý tên đăng nhập còn trống từ họ tên (form tạo tài khoản gọi khi gõ xong họ tên).
 * [EN] Suggests a free username from a full name (the create form calls it once the name is typed).
 * @req 3A
 */
export async function suggestUsername(
  deps: Pick<AccountsDeps, "db" | "now">,
  session: SessionView,
  input: { fullName: string; role: Role },
): Promise<string | null> {
  if (!scopeOf(deps, session).manage) return null;
  const base = suggestUsernameBase(input.fullName, input.role);
  return firstFreeUsername(base, await repo.takenUsernames(deps.db, base));
}

/**
 * [VI] Tên đăng nhập còn trống cho một họ tên, đọc trong transaction của người gọi nên thấy cả tài khoản vừa tạo trong
 *      cùng lô nhập (G2-22). Người gọi tự kiểm quyền.
 * [EN] A free username for a full name, read inside the caller's transaction so accounts created earlier in the same
 *      import batch count (G2-22). Callers check permissions.
 * @req T, 3A
 */
export async function freeUsernameFor(
  db: DbClient | TxClient,
  fullName: string,
  role: Role,
): Promise<string> {
  const base = suggestUsernameBase(fullName, role);
  return firstFreeUsername(base, await repo.takenUsernames(db, base));
}

/**
 * [VI] Tên hiển thị của nhiều tài khoản cho module tầng trên (G2-07: người ghi nhận tiền, người đề xuất, người duyệt).
 *      Hàm nhận DB, không nhận phiên: module gọi tự kiểm quyền trước.
 * [EN] Display names of several accounts for higher-tier modules (G2-07: who recorded, proposed, approved). Takes the
 *      DB, not a session: callers check permissions first.
 * @req I.2
 */
export async function userDisplayNames(
  db: DbClient | TxClient,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await repo.findDisplayNames(db, wanted);
  return new Map(rows.map((row) => [row.id, row.displayName]));
}
