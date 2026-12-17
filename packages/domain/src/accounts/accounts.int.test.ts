/**
 * [VI] Test tích hợp đăng nhập với Postgres và Redis thật (`pnpm infra:up`, `pnpm db:deploy`, `pnpm test:int`).
 *      Đồng hồ giả để thử khóa 15 phút, hết phiên 30/15 phút, giới hạn 12 giờ mà không phải chờ.
 *      Mỗi lần chạy tạo tài khoản riêng (tên ngẫu nhiên) rồi xóa, không đụng dữ liệu seed.
 * [EN] Sign-in integration tests against a real Postgres and Redis (`pnpm infra:up`, `pnpm db:deploy`, `pnpm test:int`).
 *      A fake clock exercises the 15-minute lock, the 30/15-minute idle limits and the 12-hour cap without waiting.
 *      Each run creates its own accounts (random names) and deletes them, leaving the seed data alone.
 * @req 3A
 */
import { hash } from "@node-rs/argon2";
import { hashPassword, passwordNeedsRehash, totpCode, totpStep } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, getRedis, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  acceptTerms,
  changePassword,
  confirmTwoFactorSetup,
  createMemoryLoginThrottle,
  createRedisLoginThrottle,
  resolveSession,
  revokeAllSessions,
  signIn,
  signOut,
  startTwoFactorSetup,
  TERMS_VERSION,
  toActor,
  verifyTwoFactor,
  type AccountsDeps,
  type SignInResult,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);
const hasRedis = Boolean(process.env.REDIS_URL);

const MIN = 60_000;
const PASSWORD = "Đúng-mật-khẩu-2026";
const run = randomBytes(4).toString("hex");

type Role = "OWNER" | "STAFF" | "TEACHER" | "STUDENT";

describe.skipIf(!hasInfra)("accounts sign-in (integration)", () => {
  let db: DbClient;
  let clock: Date;
  let deps: AccountsDeps;
  const created: string[] = [];

  const advance = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };

  async function makeUser(
    name: string,
    roles: Role[],
    options: {
      status?: "ACTIVE" | "PENDING_CONSENT" | "LOCKED";
      passwordHash?: string;
      /** [VI] Đã đổi mật khẩu và đồng ý điều khoản. / [EN] Password changed and terms accepted. */
      onboarded?: boolean;
    } = {},
  ): Promise<string> {
    const username = `t${run}.${name}`;
    const user = await db.user.create({
      data: {
        username,
        displayName: `Test ${name}`,
        passwordHash: options.passwordHash ?? (await hashPassword(PASSWORD)),
        status: options.status ?? "ACTIVE",
        roleGrants: { create: roles.map((role) => ({ role })) },
        ...(options.onboarded && {
          mustChangePassword: false,
          termsAcceptances: { create: { termsVersion: TERMS_VERSION, acceptedAt: new Date() } },
        }),
      },
    });
    created.push(user.id);
    return username;
  }

  function token(result: SignInResult): string {
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.token;
  }

  beforeAll(() => {
    db = getDb();
  });

  beforeEach(() => {
    clock = new Date("2026-12-17T08:00:00Z");
    deps = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => clock),
      twoFactorKey: randomBytes(32),
      now: () => clock,
    };
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { id: { in: created } } });
    await db.$disconnect();
  });

  it("signs in with the right password and resolves the cookie token", async () => {
    const username = await makeUser("teacher", ["TEACHER"]);
    const result = await signIn(deps, {
      username: `  ${username.toUpperCase()} `,
      password: PASSWORD,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.session.user.roles).toEqual(["TEACHER"]);
    expect(result.session.idleTimeoutSeconds).toBe(30 * 60);
    expect(result.session.user).not.toHaveProperty("passwordHash");

    const lookup = await resolveSession(deps, result.token, { touch: true });
    expect(lookup).toMatchObject({ status: "active", session: { user: { username } } });

    const row = await db.authSession.findFirstOrThrow({ where: { id: result.session.sessionId } });
    expect(row.tokenHash).not.toBe(result.token);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    const user = await db.user.findUniqueOrThrow({ where: { username } });
    expect(user.lastLoginAt?.getTime()).toBe(clock.getTime());
  });

  it("locks after 5 wrong passwords for 15 minutes, even against the right password", async () => {
    const username = await makeUser("locker", ["STUDENT"]);
    const failures: SignInResult[] = [];
    for (let i = 0; i < 5; i++) failures.push(await signIn(deps, { username, password: "sai" }));
    expect(failures.slice(0, 4)).toEqual(
      [4, 3, 2, 1].map((left) => ({
        ok: false,
        reason: "invalid_credentials",
        failuresLeft: left,
      })),
    );
    expect(failures[4]).toEqual({ ok: false, reason: "locked_out", retryAfterSeconds: 900 });

    advance(14 * MIN);
    expect(await signIn(deps, { username, password: PASSWORD })).toMatchObject({
      ok: false,
      reason: "locked_out",
    });
    advance(MIN);
    expect((await signIn(deps, { username, password: PASSWORD })).ok).toBe(true);
  });

  it("lets only five of twenty simultaneous wrong passwords be checked", async () => {
    const username = await makeUser("burst", ["STUDENT"]);
    const results = await Promise.all(
      Array.from({ length: 20 }, () => signIn(deps, { username, password: "sai" })),
    );
    expect(results.filter((r) => !r.ok && r.reason === "invalid_credentials")).toHaveLength(4);
    expect(results.filter((r) => !r.ok && r.reason === "locked_out")).toHaveLength(16);
    expect(await signIn(deps, { username, password: PASSWORD })).toMatchObject({
      reason: "locked_out",
    });
  });

  it("refuses a network that keeps failing, without blocking other networks", async () => {
    const username = await makeUser("spray", ["STUDENT"]);
    const ipAddress = "203.0.113.9";
    for (let i = 0; i < 30; i++) {
      await signIn(deps, { username: `t${run}.nobody${String(i)}`, password: "sai", ipAddress });
    }
    expect(await signIn(deps, { username, password: PASSWORD, ipAddress })).toMatchObject({
      ok: false,
      reason: "too_many_attempts",
    });
    const elsewhere = await signIn(deps, {
      username,
      password: PASSWORD,
      ipAddress: "198.51.100.4",
    });
    expect(elsewhere.ok).toBe(true);
  });

  it("treats an unknown username exactly like a wrong password", async () => {
    const ghost = `t${run}.ghost`;
    const first = await signIn(deps, { username: ghost, password: PASSWORD });
    expect(first).toEqual({ ok: false, reason: "invalid_credentials", failuresLeft: 4 });
    for (let i = 0; i < 4; i++) await signIn(deps, { username: ghost, password: PASSWORD });
    expect(await signIn(deps, { username: ghost, password: PASSWORD })).toMatchObject({
      reason: "locked_out",
    });
  });

  it("resets the failure count after a successful sign-in", async () => {
    const username = await makeUser("reset", ["STUDENT"]);
    for (let i = 0; i < 4; i++) await signIn(deps, { username, password: "sai" });
    expect((await signIn(deps, { username, password: PASSWORD })).ok).toBe(true);
    expect(await signIn(deps, { username, password: "sai" })).toMatchObject({ failuresLeft: 4 });
  });

  it("ends a teacher session after 30 idle minutes, and activity keeps it alive", async () => {
    const username = await makeUser("idle30", ["TEACHER"]);
    const cookie = token(await signIn(deps, { username, password: PASSWORD }));

    advance(29 * MIN);
    expect((await resolveSession(deps, cookie, { touch: true })).status).toBe("active");
    advance(29 * MIN);
    expect((await resolveSession(deps, cookie, { touch: true })).status).toBe("active");
    advance(30 * MIN);
    expect(await resolveSession(deps, cookie, { touch: true })).toEqual({
      status: "ended",
      reason: "IDLE",
    });
    // [VI] Lần sau vẫn nói rõ lý do, không hồi sinh. / [EN] Later lookups still give the reason and never revive it.
    advance(-60 * MIN);
    expect(await resolveSession(deps, cookie, { touch: true })).toEqual({
      status: "ended",
      reason: "IDLE",
    });
  });

  it("ends owner and staff sessions after 15 idle minutes", async () => {
    for (const role of ["OWNER", "STAFF"] as const) {
      const username = await makeUser(`idle15${role.toLowerCase()}`, [role]);
      const cookie = token(await signIn(deps, { username, password: PASSWORD }));
      advance(14 * MIN);
      expect((await resolveSession(deps, cookie, { touch: false })).status).toBe("active");
      advance(MIN);
      expect(await resolveSession(deps, cookie, { touch: true })).toEqual({
        status: "ended",
        reason: "IDLE",
      });
    }
  });

  it("does not let background lookups (touch: false) keep a session alive", async () => {
    const username = await makeUser("background", ["STUDENT"]);
    const cookie = token(await signIn(deps, { username, password: PASSWORD }));
    for (let i = 0; i < 5; i++) {
      advance(5 * MIN);
      expect((await resolveSession(deps, cookie, { touch: false })).status).toBe("active");
    }
    advance(5 * MIN);
    expect(await resolveSession(deps, cookie, { touch: false })).toMatchObject({ reason: "IDLE" });
  });

  it("expires after 12 hours even with constant activity", async () => {
    const username = await makeUser("absolute", ["TEACHER"]);
    const cookie = token(await signIn(deps, { username, password: PASSWORD }));
    for (let i = 0; i < 47; i++) {
      advance(15 * MIN);
      expect((await resolveSession(deps, cookie, { touch: true })).status).toBe("active");
    }
    advance(15 * MIN);
    expect(await resolveSession(deps, cookie, { touch: true })).toEqual({
      status: "ended",
      reason: "EXPIRED",
    });
  });

  it("ends live sessions when the account gets locked", async () => {
    const username = await makeUser("tobelocked", ["STUDENT"]);
    const cookie = token(await signIn(deps, { username, password: PASSWORD }));
    await db.user.update({ where: { username }, data: { status: "LOCKED" } });
    expect(await resolveSession(deps, cookie, { touch: true })).toEqual({
      status: "ended",
      reason: "ACCOUNT_LOCKED",
    });
  });

  it("refuses inactive accounts only after a correct password, and creates no session", async () => {
    const pending = await makeUser("minor", ["STUDENT"], { status: "PENDING_CONSENT" });
    const locked = await makeUser("adminlocked", ["STUDENT"], { status: "LOCKED" });
    const noRole = await makeUser("norole", []);
    expect(await signIn(deps, { username: pending, password: "sai" })).toMatchObject({
      reason: "invalid_credentials",
    });
    expect(await signIn(deps, { username: pending, password: PASSWORD })).toEqual({
      ok: false,
      reason: "pending_consent",
    });
    expect(await signIn(deps, { username: locked, password: PASSWORD })).toEqual({
      ok: false,
      reason: "account_locked",
    });
    expect(await signIn(deps, { username: noRole, password: PASSWORD })).toEqual({
      ok: false,
      reason: "no_role",
    });
    const sessions = await db.authSession.count({
      where: { user: { username: { in: [pending, locked, noRole] } } },
    });
    expect(sessions).toBe(0);
  });

  it("signs out, and revokeAllSessions keeps only the excepted session", async () => {
    const username = await makeUser("multi", ["STAFF"]);
    const a = await signIn(deps, { username, password: PASSWORD });
    const b = await signIn(deps, { username, password: PASSWORD });
    const c = await signIn(deps, { username, password: PASSWORD });
    if (!a.ok || !b.ok || !c.ok) throw new Error("sign-in failed");

    await signOut(deps, a.token);
    expect(await resolveSession(deps, a.token, { touch: true })).toEqual({
      status: "ended",
      reason: "SIGNED_OUT",
    });

    const userId = a.session.user.id;
    expect(await revokeAllSessions(deps, userId, "PASSWORD_CHANGED", c.session.sessionId)).toBe(1);
    expect(await resolveSession(deps, b.token, { touch: true })).toMatchObject({
      reason: "PASSWORD_CHANGED",
    });
    expect((await resolveSession(deps, c.token, { touch: true })).status).toBe("active");
  });

  it("ignores junk and unknown cookies", async () => {
    expect(await resolveSession(deps, undefined, { touch: true })).toEqual({ status: "none" });
    expect(await resolveSession(deps, "junk", { touch: true })).toEqual({ status: "none" });
    expect(await resolveSession(deps, "a".repeat(43), { touch: true })).toEqual({ status: "none" });
    await expect(signOut(deps, "junk")).resolves.toBeUndefined();
  });

  describe("first sign-in steps (G1-08)", () => {
    const NEW_PASSWORD = "học tiếng Trung mỗi ngày";

    it("asks a new account to change its password, then accept the terms", async () => {
      const username = await makeUser("onboard", ["STUDENT"]);
      const result = await signIn(deps, { username, password: PASSWORD });
      expect(result.ok && result.session.user.pendingSteps).toEqual([
        "change_password",
        "accept_terms",
      ]);
      const tok = token(result);

      expect(await acceptTerms(deps, tok, { termsVersion: TERMS_VERSION })).toEqual({
        ok: false,
        reason: "change_password_first",
      });

      const other = token(await signIn(deps, { username, password: PASSWORD }));
      expect(
        await changePassword(deps, tok, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }),
      ).toEqual({ ok: true, otherSessionsEnded: 1 });
      expect(await resolveSession(deps, other, { touch: false })).toEqual({
        status: "ended",
        reason: "PASSWORD_CHANGED",
      });
      const afterChange = await resolveSession(deps, tok, { touch: false });
      expect(afterChange.status === "active" && afterChange.session.user.pendingSteps).toEqual([
        "accept_terms",
      ]);

      expect(await acceptTerms(deps, tok, { termsVersion: "2020-01-01" })).toEqual({
        ok: false,
        reason: "outdated_version",
      });
      expect(await acceptTerms(deps, tok, { termsVersion: TERMS_VERSION })).toEqual({ ok: true });
      expect(await acceptTerms(deps, tok, { termsVersion: TERMS_VERSION })).toEqual({ ok: true });
      const done = await resolveSession(deps, tok, { touch: false });
      expect(done.status === "active" && done.session.user.pendingSteps).toEqual([]);

      const user = await db.user.findUniqueOrThrow({
        where: { username },
        include: { termsAcceptances: true },
      });
      expect(user.mustChangePassword).toBe(false);
      expect(user.passwordChangedAt?.getTime()).toBe(clock.getTime());
      expect(user.termsAcceptances).toHaveLength(1);

      const audit = await db.auditLog.findMany({
        where: { resourceId: user.id },
        select: { action: true, metadata: true },
        orderBy: { occurredAt: "asc" },
      });
      expect(audit.map((row) => row.action)).toEqual([
        "account.passwordChanged",
        "account.termsAccepted",
      ]);
      expect(JSON.stringify(audit)).not.toContain(NEW_PASSWORD);

      expect((await signIn(deps, { username, password: PASSWORD })).ok).toBe(false);
      expect((await signIn(deps, { username, password: NEW_PASSWORD })).ok).toBe(true);
    });

    it("rejects weak, unchanged or unauthenticated password changes", async () => {
      const username = await makeUser("weakpw", ["TEACHER"]);
      const tok = token(await signIn(deps, { username, password: PASSWORD }));
      expect(
        await changePassword(deps, tok, { currentPassword: PASSWORD, newPassword: "matkhau123" }),
      ).toEqual({ ok: false, reason: "weak_password", issues: ["too_common"] });
      expect(
        await changePassword(deps, tok, { currentPassword: PASSWORD, newPassword: PASSWORD }),
      ).toEqual({ ok: false, reason: "same_as_current" });
      expect(
        await changePassword(deps, undefined, {
          currentPassword: PASSWORD,
          newPassword: NEW_PASSWORD,
        }),
      ).toEqual({ ok: false, reason: "no_session" });
    });

    it("counts wrong current passwords on the sign-in lock", async () => {
      const username = await makeUser("guess", ["STUDENT"]);
      const tok = token(await signIn(deps, { username, password: PASSWORD }));
      const attempt = () =>
        changePassword(deps, tok, { currentPassword: "đoán bừa", newPassword: NEW_PASSWORD });
      expect(await attempt()).toEqual({
        ok: false,
        reason: "wrong_current_password",
        failuresLeft: 4,
      });
      for (let i = 0; i < 3; i++) await attempt();
      expect(await attempt()).toMatchObject({ reason: "locked_out" });
      expect(await signIn(deps, { username, password: PASSWORD })).toMatchObject({
        reason: "locked_out",
      });
    });

    it("never lets an acceptance row be edited", async () => {
      const username = await makeUser("evidence", ["STUDENT"]);
      const tok = token(await signIn(deps, { username, password: PASSWORD }));
      await changePassword(deps, tok, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
      await acceptTerms(deps, tok, { termsVersion: TERMS_VERSION });
      const user = await db.user.findUniqueOrThrow({ where: { username } });
      await expect(
        db.termsAcceptance.updateMany({
          where: { userId: user.id },
          data: { acceptedAt: new Date("2020-01-01T00:00:00Z") },
        }),
      ).rejects.toThrow();
    });
  });

  describe("two-factor sign-in for owner and staff (G1-09)", () => {
    async function readyAdmin(name: string, role: Role = "OWNER") {
      const username = await makeUser(name, [role], { onboarded: true });
      const tok = token(await signIn(deps, { username, password: PASSWORD }));
      return { username, tok };
    }

    async function enable(tok: string) {
      const setup = await startTwoFactorSetup(deps, tok);
      if (!setup.ok) throw new Error(`setup failed: ${setup.reason}`);
      const confirmed = await confirmTwoFactorSetup(deps, tok, {
        code: totpCode(setup.secret, totpStep(clock)),
      });
      if (!confirmed.ok) throw new Error(`confirm failed: ${confirmed.reason}`);
      return { secret: setup.secret, recoveryCodes: confirmed.recoveryCodes };
    }

    async function stepsOf(tok: string) {
      const lookup = await resolveSession(deps, tok, { touch: false });
      return lookup.status === "active" ? lookup.session.user.pendingSteps : lookup.status;
    }

    it("keeps an admin out until 2FA is set up, after the password and terms", async () => {
      const fresh = await makeUser("newowner", ["OWNER"]);
      const freshTok = token(await signIn(deps, { username: fresh, password: PASSWORD }));
      expect(await stepsOf(freshTok)).toEqual([
        "change_password",
        "accept_terms",
        "setup_two_factor",
      ]);
      expect(await startTwoFactorSetup(deps, freshTok)).toEqual({
        ok: false,
        reason: "finish_previous_steps",
      });

      const { username, tok } = await readyAdmin("owner2fa");
      expect(await stepsOf(tok)).toEqual(["setup_two_factor"]);
      const first = await startTwoFactorSetup(deps, tok);
      const again = await startTwoFactorSetup(deps, tok);
      expect(first.ok && again.ok && first.secret === again.secret).toBe(true);
      if (!first.ok) return;
      expect(first.uri).toContain(`secret=${first.secret}`);
      const user = await db.user.findUniqueOrThrow({
        where: { username },
        include: { totpSecret: true },
      });
      expect(user.totpSecret?.secretBox).not.toContain(first.secret);

      expect(await confirmTwoFactorSetup(deps, tok, { code: "000000" })).toEqual({
        ok: false,
        reason: "wrong_code",
        failuresLeft: 4,
      });
      const code = totpCode(first.secret, totpStep(clock));
      const confirmed = await confirmTwoFactorSetup(deps, tok, {
        code: `${code.slice(0, 3)} ${code.slice(3)}`,
      });
      expect(confirmed.ok && confirmed.recoveryCodes).toHaveLength(10);
      expect(await stepsOf(tok)).toEqual([]);
      expect(await confirmTwoFactorSetup(deps, tok, { code })).toEqual({
        ok: false,
        reason: "already_enabled",
      });

      const codes = await db.totpRecoveryCode.findMany({ where: { userId: user.id } });
      expect(codes).toHaveLength(10);
      if (confirmed.ok)
        expect(codes.map((row) => row.codeHash)).not.toContain(confirmed.recoveryCodes[0]);
      const audit = await db.auditLog.findMany({
        where: { resourceId: user.id },
        select: { action: true, metadata: true },
      });
      expect(audit.map((row) => row.action)).toContain("account.twoFactorEnabled");
      expect(JSON.stringify(audit)).not.toContain(first.secret);
    });

    it("asks every new session for a code, and never accepts the same code twice", async () => {
      const { username, tok } = await readyAdmin("staff2fa", "STAFF");
      const { secret } = await enable(tok);
      const used = totpCode(secret, totpStep(clock));

      const second = token(await signIn(deps, { username, password: PASSWORD }));
      expect(await stepsOf(second)).toEqual(["verify_two_factor"]);
      expect(await verifyTwoFactor(deps, second, { code: used })).toMatchObject({
        reason: "wrong_code",
      });

      advance(30_000);
      const next = totpCode(secret, totpStep(clock));
      const third = token(await signIn(deps, { username, password: PASSWORD }));
      const raced = await Promise.all([
        verifyTwoFactor(deps, second, { code: next }),
        verifyTwoFactor(deps, third, { code: next }),
      ]);
      expect(raced.filter((result) => result.ok)).toHaveLength(1);
      expect(raced.filter((result) => !result.ok)).toMatchObject([{ reason: "wrong_code" }]);
    });

    it("spends each recovery code once and audits its use", async () => {
      const { username, tok } = await readyAdmin("recover");
      const { recoveryCodes } = await enable(tok);
      const spare = recoveryCodes[0] ?? "";

      const lost = token(await signIn(deps, { username, password: PASSWORD }));
      expect(await verifyTwoFactor(deps, lost, { code: ` ${spare.toUpperCase()} ` })).toEqual({
        ok: true,
        method: "recovery_code",
        recoveryCodesLeft: 9,
      });
      expect(await stepsOf(lost)).toEqual([]);

      const again = token(await signIn(deps, { username, password: PASSWORD }));
      expect(await verifyTwoFactor(deps, again, { code: spare })).toMatchObject({
        reason: "wrong_code",
      });

      const user = await db.user.findUniqueOrThrow({ where: { username } });
      const audit = await db.auditLog.findMany({
        where: { resourceId: user.id },
        select: { action: true, metadata: true },
      });
      expect(audit.filter((row) => row.action === "account.recoveryCodeUsed")).toHaveLength(1);
      expect(JSON.stringify(audit)).not.toContain(spare);
    });

    it("locks the code after 5 wrong tries without locking the password", async () => {
      const { username, tok } = await readyAdmin("codelock");
      const { secret } = await enable(tok);
      const second = token(await signIn(deps, { username, password: PASSWORD }));
      for (let i = 0; i < 4; i++) await verifyTwoFactor(deps, second, { code: "000000" });
      expect(await verifyTwoFactor(deps, second, { code: "000000" })).toEqual({
        ok: false,
        reason: "locked_out",
        retryAfterSeconds: 900,
      });
      advance(30_000);
      expect(
        await verifyTwoFactor(deps, second, { code: totpCode(secret, totpStep(clock)) }),
      ).toMatchObject({ reason: "locked_out" });
      expect((await signIn(deps, { username, password: PASSWORD })).ok).toBe(true);
    });

    it("does not ask teachers or students for 2FA, and marks 2FA as recent for 10 minutes", async () => {
      const teacher = await makeUser("no2fa", ["TEACHER"], { onboarded: true });
      const teacherTok = token(await signIn(deps, { username: teacher, password: PASSWORD }));
      expect(await stepsOf(teacherTok)).toEqual([]);
      expect(await startTwoFactorSetup(deps, teacherTok)).toEqual({
        ok: false,
        reason: "not_required",
      });

      const { tok } = await readyAdmin("stepup");
      await enable(tok);
      const lookup = await resolveSession(deps, tok, { touch: false });
      if (lookup.status !== "active") throw new Error("session ended");
      expect(toActor(lookup.session, clock).recentTwoFactor).toBe(true);
      expect(toActor(lookup.session, new Date(clock.getTime() + 11 * MIN)).recentTwoFactor).toBe(
        false,
      );
    });
  });

  it("re-hashes a password stored with weaker parameters", async () => {
    const weak = await hash(PASSWORD, { memoryCost: 4096, timeCost: 1, parallelism: 1 });
    const username = await makeUser("rehash", ["STUDENT"], { passwordHash: weak });
    expect((await signIn(deps, { username, password: PASSWORD })).ok).toBe(true);
    const user = await db.user.findUniqueOrThrow({ where: { username } });
    expect(user.passwordHash).not.toBe(weak);
    expect(passwordNeedsRehash(user.passwordHash)).toBe(false);
  });

  it("seeded hashes already use the current parameters (seed and crypto agree)", async () => {
    const seeded = await db.user.findUnique({ where: { username: "chutt" } });
    if (!seeded) return;
    expect(passwordNeedsRehash(seeded.passwordHash)).toBe(false);
  });
});

describe.skipIf(!hasRedis)("redis login throttle (integration)", () => {
  const prefix = `test:${run}`;

  afterAll(async () => {
    const redis = await getRedis();
    const keys = await redis.keys(`${prefix}:*`);
    if (keys.length > 0) await redis.del(keys);
    await redis.quit();
  });

  it("locks on the fifth failure with a 15-minute TTL, and success clears failures", async () => {
    const redis = await getRedis();
    const throttle = createRedisLoginThrottle(redis, prefix);
    for (const left of [4, 3, 2, 1]) {
      const gate = await throttle.reserve("u");
      if (!gate.allowed) throw new Error("reserve refused too early");
      expect(await throttle.recordFailure("u", gate.attempt)).toEqual({
        locked: false,
        failuresLeft: left,
      });
    }
    const fifth = await throttle.reserve("u");
    expect(fifth).toEqual({ allowed: true, attempt: 5 });
    expect(await throttle.recordFailure("u", 5)).toEqual({ locked: true, retryAfterSeconds: 900 });
    expect(await throttle.reserve("u")).toMatchObject({ allowed: false, scope: "username" });
    expect(await redis.ttl(`${prefix}:lock:u`)).toBeGreaterThan(890);

    await throttle.reserve("v");
    await throttle.succeeded("v");
    expect(await throttle.reserve("v")).toEqual({ allowed: true, attempt: 1 });
  });

  it("admits exactly five of fifty simultaneous attempts on one username", async () => {
    const throttle = createRedisLoginThrottle(await getRedis(), prefix);
    const gates = await Promise.all(Array.from({ length: 50 }, () => throttle.reserve("burst")));
    expect(gates.filter((gate) => gate.allowed)).toHaveLength(5);
  });

  it("limits one IP to 30 open attempts and gives a slot back on success", async () => {
    const redis = await getRedis();
    const throttle = createRedisLoginThrottle(redis, prefix);
    const ip = "203.0.113.50";
    for (let i = 0; i < 29; i++) await throttle.reserve(`n${String(i)}`, ip);
    expect((await throttle.reserve("ok", ip)).allowed).toBe(true);
    expect(await throttle.reserve("n99", ip)).toMatchObject({ allowed: false, scope: "network" });
    await throttle.succeeded("ok", ip);
    expect((await throttle.reserve("n98", ip)).allowed).toBe(true);
    expect(await redis.ttl(`${prefix}:ip:${ip}`)).toBeGreaterThan(890);
  });
});
