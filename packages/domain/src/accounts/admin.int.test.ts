/**
 * [VI] Test tích hợp quản lý tài khoản (G1-11) với Postgres thật; bộ đếm sai mật khẩu chạy trong bộ nhớ, đồng hồ giả.
 *      Kiểm: Giáo vụ không đụng được tài khoản Chủ TT/Giáo vụ; tạo, khóa, mở khóa (về đúng trạng thái cũ), reset mật
 *      khẩu, mở khóa sớm, Chủ TT đặt lại 2FA (giao diện và CLI), tự tạo lại mã dự phòng, cảnh báo khi admin bị khóa.
 *      Mỗi lần chạy tạo tài khoản riêng (tên ngẫu nhiên) rồi xóa.
 * [EN] Account administration integration tests (G1-11) against a real Postgres; the failure counter runs in memory with
 *      a fake clock. Covers: staff cannot touch owner/staff accounts; create, lock, unlock (back to the old status),
 *      password reset, early unlock, owner 2FA reset (UI and CLI), recovery code regeneration, and the admin lockout
 *      warning. Each run creates its own accounts (random names) and deletes them.
 * @req 3A, 7, 9
 */
import {
  generateTotpSecret,
  hashPassword,
  normalizeRecoveryCode,
  sealSecret,
  totpCode,
  totpStep,
} from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  activateAfterParentalConsent,
  clearSignInLock,
  createAccount,
  createMemoryLoginThrottle,
  listAccountsForAdmin,
  lockAccount,
  lockedAdminAccounts,
  regenerateRecoveryCodes,
  resetPassword,
  resetTwoFactor,
  resetTwoFactorFromServer,
  bootstrapOwnerFromServer,
  resolveSession,
  signIn,
  TERMS_VERSION,
  unlockAccount,
  type AccountsDeps,
  type SessionView,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Đúng-mật-khẩu-2026";
const WRONG = "sai-mat-khau-123";
const run = randomBytes(4).toString("hex");

type Role = "OWNER" | "STAFF" | "TEACHER" | "STUDENT";

describe.skipIf(!hasInfra)("account administration (integration)", () => {
  let db: DbClient;
  let clock: Date;
  let deps: AccountsDeps;
  let branchId: string;
  const key = randomBytes(32);
  const created: string[] = [];
  let seq = 0;

  async function makeUser(
    roles: Role[],
    options: { status?: "ACTIVE" | "PENDING_CONSENT"; totpSecret?: string } = {},
  ) {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `a${run}.${String(seq)}`,
        displayName: `Thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        status: options.status ?? "ACTIVE",
        mustChangePassword: false,
        roleGrants: { create: roles.map((role) => ({ role })) },
        termsAcceptances: { create: { termsVersion: TERMS_VERSION, acceptedAt: new Date() } },
      },
    });
    created.push(user.id);
    if (options.totpSecret) {
      await db.totpSecret.create({
        data: {
          userId: user.id,
          secretBox: sealSecret(options.totpSecret, key, `totp:${user.id}`),
          createdAt: clock,
          confirmedAt: clock,
        },
      });
    }
    return user;
  }

  async function signInAs(username: string, password = PASSWORD) {
    const result = await signIn(deps, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result;
  }

  async function sessionFor(roles: Role[]): Promise<SessionView> {
    return (await signInAs((await makeUser(roles)).username)).session;
  }

  const actionsFor = async (userId: string) =>
    (await db.auditLog.findMany({ where: { resourceId: userId }, select: { action: true } })).map(
      (row) => row.action,
    );

  beforeAll(async () => {
    db = getDb();
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
  });

  beforeEach(() => {
    clock = new Date("2026-12-17T08:00:00Z");
    deps = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => clock),
      twoFactorKey: key,
      now: () => clock,
    };
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { id: { in: created } } });
  });

  it("lets staff manage teachers and students but never owner or staff accounts", async () => {
    const staff = await sessionFor(["STAFF"]);
    const owner = await makeUser(["OWNER"]);
    const otherStaff = await makeUser(["STAFF"]);
    const teacher = await makeUser(["TEACHER"]);

    for (const role of ["OWNER", "STAFF"] as const) {
      expect(
        await createAccount(deps, staff, { role, displayName: "Người Mới", username: `x${run}` }),
      ).toEqual({ ok: false, reason: "forbidden" });
    }
    expect(await lockAccount(deps, staff, { userId: owner.id })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await resetPassword(deps, staff, { userId: otherStaff.id })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await lockAccount(deps, staff, { userId: staff.user.id })).toEqual({
      ok: false,
      reason: "self",
    });
    expect((await lockAccount(deps, staff, { userId: teacher.id })).ok).toBe(true);

    const teacherSession = await sessionFor(["TEACHER"]);
    expect(await listAccountsForAdmin(deps, teacherSession, {})).toEqual({
      ok: false,
      reason: "forbidden",
    });
    const list = await listAccountsForAdmin(deps, staff, { search: `a${run}.` });
    if (!list.ok) throw new Error("list failed");
    const rowFor = (id: string) => list.rows.find((row) => row.id === id);
    expect(rowFor(owner.id)?.canManage).toBe(false);
    expect(rowFor(teacher.id)?.canManage).toBe(true);
    expect(rowFor(teacher.id)?.status).toBe("LOCKED");
  });

  it("creates an account with a one-time temporary password the user must change", async () => {
    const owner = await sessionFor(["OWNER"]);
    const username = `n${run}.gvu`;
    const result = await createAccount(deps, owner, {
      role: "STAFF",
      displayName: "  Cô   Mai  ",
      username: username.toUpperCase(),
      branchId,
    });
    if (!result.ok) throw new Error(result.reason);
    created.push(result.userId);
    expect(result.username).toBe(username);
    expect(result.temporaryPassword).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);

    const signedIn = await signInAs(username, result.temporaryPassword);
    expect(signedIn.session.user.displayName).toBe("Cô Mai");
    expect(signedIn.session.user.pendingSteps[0]).toBe("change_password");
    expect(await actionsFor(result.userId)).toContain("account.created");

    expect(
      await createAccount(deps, owner, {
        role: "STAFF",
        displayName: "Cô Mai",
        username,
        branchId,
      }),
    ).toEqual({ ok: false, reason: "username_taken", suggestion: `${username}2` });
    expect(
      await createAccount(deps, owner, { role: "STAFF", displayName: "Cô Mai", username: "a b" }),
    ).toEqual({ ok: false, reason: "invalid_username" });
    expect(
      await createAccount(deps, owner, { role: "STUDENT", displayName: "Em Na", username: "x1" }),
    ).toEqual({ ok: false, reason: "student_needs_profile" });
    // [VI] G2-02: tài khoản GV đi qua module teachers. / [EN] G2-02: teacher accounts go through the teachers module.
    expect(
      await createAccount(deps, owner, { role: "TEACHER", displayName: "Cô Mai", username: "x2" }),
    ).toEqual({ ok: false, reason: "teacher_needs_profile" });
  });

  it("locks out at once and unlocks back to the previous status", async () => {
    const staff = await sessionFor(["STAFF"]);
    const teacher = await makeUser(["TEACHER"]);
    const { token } = await signInAs(teacher.username);

    expect(await lockAccount(deps, staff, { userId: teacher.id, reason: "Nghỉ phép dài" })).toEqual(
      { ok: true, sessionsEnded: 1 },
    );
    expect(await resolveSession(deps, token, { touch: true })).toEqual({
      status: "ended",
      reason: "ACCOUNT_LOCKED",
    });
    expect(await signIn(deps, { username: teacher.username, password: PASSWORD })).toEqual({
      ok: false,
      reason: "account_locked",
    });
    expect(await lockAccount(deps, staff, { userId: teacher.id })).toEqual({
      ok: false,
      reason: "already_locked",
    });
    expect(await unlockAccount(deps, staff, { userId: teacher.id })).toEqual({
      ok: true,
      restoredStatus: "ACTIVE",
    });
    expect((await signIn(deps, { username: teacher.username, password: PASSWORD })).ok).toBe(true);
    expect(await actionsFor(teacher.id)).toEqual(
      expect.arrayContaining(["account.locked", "account.unlocked"]),
    );

    // [VI] HV chờ đồng ý bị khóa: mở ra vẫn chờ; có đồng ý trong lúc khóa thì mở ra là hoạt động.
    // [EN] A minor awaiting consent: unlocking keeps them waiting; consent given while locked makes unlock restore active.
    const minor = await makeUser(["STUDENT"], { status: "PENDING_CONSENT" });
    await lockAccount(deps, staff, { userId: minor.id });
    expect(await unlockAccount(deps, staff, { userId: minor.id })).toEqual({
      ok: true,
      restoredStatus: "PENDING_CONSENT",
    });
    await lockAccount(deps, staff, { userId: minor.id });
    expect(await activateAfterParentalConsent(db, minor.id)).toBe(false);
    expect(await unlockAccount(deps, staff, { userId: minor.id })).toEqual({
      ok: true,
      restoredStatus: "ACTIVE",
    });
  });

  it("resets a password: old one stops working, sessions end, the failure lock is lifted", async () => {
    const owner = await sessionFor(["OWNER"]);
    const target = await makeUser(["STAFF"]);
    const { token } = await signInAs(target.username);
    for (let index = 0; index < 5; index += 1) {
      await signIn(deps, { username: target.username, password: WRONG });
    }
    expect(await deps.throttle.lockedFor(target.username)).toBeGreaterThan(0);

    const reset = await resetPassword(deps, owner, { userId: target.id });
    if (!reset.ok) throw new Error(reset.reason);
    expect(reset.sessionsEnded).toBe(1);
    expect(await resolveSession(deps, token, { touch: true })).toEqual({
      status: "ended",
      reason: "PASSWORD_RESET",
    });
    expect(await deps.throttle.lockedFor(target.username)).toBeNull();
    expect((await signIn(deps, { username: target.username, password: PASSWORD })).ok).toBe(false);
    const fresh = await signInAs(target.username, reset.temporaryPassword);
    expect(fresh.session.user.pendingSteps).toContain("change_password");
    expect(await actionsFor(target.id)).toContain("account.passwordReset");
  });

  it("lifts a wrong-password lock early, and warns owners when an admin gets locked", async () => {
    const owner = await sessionFor(["OWNER"]);
    const staff = await sessionFor(["STAFF"]);
    const staffUser = await makeUser(["STAFF"]);
    const teacher = await makeUser(["TEACHER"]);
    expect(await clearSignInLock(deps, staff, { userId: teacher.id })).toEqual({
      ok: false,
      reason: "not_locked",
    });
    for (let index = 0; index < 5; index += 1) {
      await signIn(deps, { username: teacher.username, password: WRONG });
      await signIn(deps, { username: staffUser.username, password: WRONG });
    }

    const flagged = (await lockedAdminAccounts(deps, owner)).map((row) => row.userId);
    expect(flagged).toContain(staffUser.id);
    expect(flagged).not.toContain(teacher.id);
    expect(await lockedAdminAccounts(deps, staff)).toEqual([]);
    expect(await actionsFor(staffUser.id)).toContain("account.signInLockedOut");
    expect(await actionsFor(teacher.id)).not.toContain("account.signInLockedOut");

    expect(await clearSignInLock(deps, staff, { userId: staffUser.id })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await clearSignInLock(deps, staff, { userId: teacher.id })).toEqual({ ok: true });
    expect((await signIn(deps, { username: teacher.username, password: PASSWORD })).ok).toBe(true);
    expect(await actionsFor(teacher.id)).toContain("account.signInLockCleared");
  });

  it("lets only owners reset someone's 2FA, and the server CLI do it by username", async () => {
    const owner = await sessionFor(["OWNER"]);
    const staff = await sessionFor(["STAFF"]);
    const target = await makeUser(["STAFF"], { totpSecret: generateTotpSecret() });
    const { token } = await signInAs(target.username);

    expect(await resetTwoFactor(deps, staff, { userId: target.id })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await resetTwoFactor(deps, owner, { userId: owner.user.id })).toEqual({
      ok: false,
      reason: "self",
    });
    expect(await resetTwoFactor(deps, owner, { userId: target.id })).toEqual({
      ok: true,
      sessionsEnded: 1,
    });
    expect(await resolveSession(deps, token, { touch: true })).toEqual({
      status: "ended",
      reason: "TWO_FACTOR_RESET",
    });
    expect(await db.totpSecret.count({ where: { userId: target.id } })).toBe(0);
    const next = await signInAs(target.username);
    expect(next.session.user.pendingSteps).toContain("setup_two_factor");
    expect(await resetTwoFactor(deps, owner, { userId: target.id })).toEqual({
      ok: false,
      reason: "not_enabled",
    });

    const lostOwner = await makeUser(["OWNER"], { totpSecret: generateTotpSecret() });
    expect(await resetTwoFactorFromServer(deps, lostOwner.username.toUpperCase())).toEqual({
      ok: true,
      sessionsEnded: 0,
    });
    expect(await actionsFor(lostOwner.id)).toContain("account.twoFactorReset");
    expect(await resetTwoFactorFromServer(deps, `khong-co-${run}`)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("regenerates recovery codes only with a fresh app code", async () => {
    const secret = generateTotpSecret();
    const user = await makeUser(["STAFF"], { totpSecret: secret });
    const oldHash = randomBytes(32).toString("hex");
    await db.totpRecoveryCode.create({
      data: { userId: user.id, codeHash: oldHash, createdAt: clock },
    });
    const { token } = await signInAs(user.username);
    const step = totpStep(clock);
    const nearby = [-1, 0, 1].map((offset) => totpCode(secret, step + offset));
    const wrong = ["000000", "111111", "222222", "333333"].find((code) => !nearby.includes(code));

    expect(await regenerateRecoveryCodes(deps, token, { code: "abc" })).toEqual({
      ok: false,
      reason: "invalid_code",
    });
    expect(await regenerateRecoveryCodes(deps, token, { code: wrong ?? "" })).toMatchObject({
      ok: false,
      reason: "wrong_code",
    });
    const result = await regenerateRecoveryCodes(deps, token, { code: totpCode(secret, step) });
    if (!result.ok) throw new Error(result.reason);
    expect(result.recoveryCodes).toHaveLength(10);
    expect(result.recoveryCodes.every((code) => normalizeRecoveryCode(code) !== null)).toBe(true);
    expect(await db.totpRecoveryCode.count({ where: { userId: user.id } })).toBe(10);
    expect(await db.totpRecoveryCode.count({ where: { codeHash: oldHash } })).toBe(0);
    // [VI] Mã 6 số vừa dùng không dùng lại được. / [EN] The code just used cannot be reused.
    expect((await regenerateRecoveryCodes(deps, token, { code: totpCode(secret, step) })).ok).toBe(
      false,
    );
    expect(await actionsFor(user.id)).toContain("account.recoveryCodesRegenerated");
  });

  it("lệnh tạo Chủ TT đầu tiên từ chối khi đã có Chủ TT / first-owner CLI refuses once an owner exists", async () => {
    await makeUser(["OWNER"]);
    expect(
      await bootstrapOwnerFromServer(deps, { username: `chu${run}`, displayName: "Chủ Mới" }),
    ).toEqual({ ok: false, reason: "owner_exists" });
    expect(await bootstrapOwnerFromServer(deps, { username: "x", displayName: "Chủ Mới" })).toEqual(
      { ok: false, reason: "invalid_username" },
    );
    expect(
      await bootstrapOwnerFromServer(deps, { username: `chu${run}`, displayName: " " }),
    ).toEqual({ ok: false, reason: "invalid_name" });
    // [VI] Không tạo tài khoản nào; đếm theo tên thay vì cả bảng vì file test khác chạy song song.
    // [EN] No account was created; count by name, not the whole table, because other test files run in parallel.
    expect(await db.user.count({ where: { username: { in: [`chu${run}`, "x"] } } })).toBe(0);
  });
});
