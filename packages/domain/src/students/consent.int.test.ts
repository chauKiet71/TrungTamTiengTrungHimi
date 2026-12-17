/**
 * [VI] Test tích hợp đồng ý phụ huynh (G1-10) với Postgres và Redis thật; kho file và SMS chạy trong bộ nhớ.
 *      Mỗi lần chạy tạo HV, phụ huynh, tài khoản riêng rồi xóa.
 * [EN] Parental consent integration tests (G1-10) against a real Postgres and Redis; the file store and SMS run in
 *      memory. Each run creates its own students, guardians and accounts, then deletes them.
 * @req 3A, 8.2
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { createMemoryFileStore, type MemoryFileStore } from "../kernel/file-store";
import { getDb, getRedis, transactionRunner, type DbClient } from "../kernel/runtime";
import { createMemorySmsSender, type MemorySmsSender } from "../kernel/sms";
import {
  confirmConsentCode,
  consentQueue,
  consentScanLink,
  createRedisConsentOtpStore,
  recordPaperConsent,
  sendConsentCode,
  type StudentsDeps,
} from "./index";
import { vnToday } from "./rules";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const PDF = new TextEncoder().encode("%PDF-1.7\n% phiếu đồng ý\n");

describe.skipIf(!hasInfra)("parental consent (integration)", () => {
  let db: DbClient;
  let deps: StudentsDeps;
  let accounts: AccountsDeps;
  let files: MemoryFileStore;
  let sms: MemorySmsSender;
  let staff: SessionView;
  let teacher: SessionView;
  const users: string[] = [];
  const students: string[] = [];
  let seq = 0;

  async function makeUser(roles: ("STAFF" | "TEACHER" | "STUDENT")[], pending = false) {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `c${run}.${String(seq)}`,
        displayName: `Thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        status: pending ? "PENDING_CONSENT" : "ACTIVE",
        roleGrants: { create: roles.map((role) => ({ role })) },
      },
    });
    users.push(user.id);
    return user;
  }

  async function sessionFor(username: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function makeMinor(age = 15) {
    const user = await makeUser(["STUDENT"], true);
    const today = vnToday(new Date());
    const student = await db.student.create({
      data: {
        code: `T${run}${String(seq)}`,
        userId: user.id,
        fullName: `Học Viên ${String(seq)}`,
        dateOfBirth: new Date(
          Date.UTC(today.getUTCFullYear() - age, today.getUTCMonth(), today.getUTCDate() - 1),
        ),
        guardians: {
          create: {
            fullName: "Phụ Huynh",
            phone: `09${String(randomInt(10_000_000, 99_999_999))}`,
            relationship: "Mẹ",
          },
        },
      },
      include: { guardians: true },
    });
    students.push(student.id);
    const guardian = student.guardians[0];
    if (!guardian) throw new Error("no guardian");
    return { user, student, guardian };
  }

  beforeAll(async () => {
    db = getDb();
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    staff = await sessionFor((await makeUser(["STAFF"])).username);
    teacher = await sessionFor((await makeUser(["TEACHER"])).username);
  });

  beforeEach(async () => {
    files = createMemoryFileStore();
    sms = createMemorySmsSender();
    deps = {
      db,
      transact: transactionRunner(db),
      files,
      sms,
      otp: createRedisConsentOtpStore(await getRedis()),
      appUrl: "http://localhost:3000",
      now: () => new Date(),
    };
  });

  afterAll(async () => {
    await db.parentalConsent.deleteMany({ where: { studentId: { in: students } } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("lists minors awaiting consent for staff only, with masked phones", async () => {
    const { student, user } = await makeMinor();
    const queue = await consentQueue(deps, staff);
    if (!queue.ok) throw new Error(queue.reason);
    const item = queue.awaiting.find((row) => row.studentId === student.id);
    expect(item).toMatchObject({
      age: 15,
      account: { username: user.username, status: "PENDING_CONSENT" },
    });
    expect(item?.guardians[0]?.phoneMasked).toMatch(/^09\d•••\d{3}$/);
    expect(await consentQueue(deps, teacher)).toEqual({ ok: false, reason: "forbidden" });
  });

  it("records a paper form, activates the account and audits it", async () => {
    const { student, guardian, user } = await makeMinor();
    const base = { studentId: student.id, guardianId: guardian.id };
    const today = vnToday(new Date()).toISOString().slice(0, 10);
    const html = new TextEncoder().encode("<html>");

    expect(await recordPaperConsent(deps, staff, { ...base, signedOn: today, file: html })).toEqual(
      { ok: false, reason: "file_type" },
    );
    expect(
      await recordPaperConsent(deps, staff, { ...base, signedOn: "2999-01-01", file: PDF }),
    ).toEqual({ ok: false, reason: "invalid_date" });
    expect(
      await recordPaperConsent(deps, teacher, { ...base, signedOn: today, file: PDF }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await signIn(accounts, { username: user.username, password: PASSWORD })).toMatchObject({
      reason: "pending_consent",
    });

    expect(await recordPaperConsent(deps, staff, { ...base, signedOn: today, file: PDF })).toEqual({
      ok: true,
      accountActivated: true,
    });
    expect([...files.objects.keys()]).toEqual([
      expect.stringMatching(new RegExp(`^consents/${student.id}/[0-9a-f-]+\\.pdf$`)),
    ]);
    expect((await signIn(accounts, { username: user.username, password: PASSWORD })).ok).toBe(true);
    expect(await recordPaperConsent(deps, staff, { ...base, signedOn: today, file: PDF })).toEqual({
      ok: false,
      reason: "already_consented",
    });

    const queue = await consentQueue(deps, staff);
    if (!queue.ok) throw new Error(queue.reason);
    expect(queue.awaiting.some((row) => row.studentId === student.id)).toBe(false);
    const recent = queue.recent.find((row) => row.studentCode === student.code);
    expect(recent).toMatchObject({ method: "PAPER_SCAN", hasScan: true });

    expect(await consentScanLink(deps, staff, recent?.id ?? "")).toEqual({
      ok: true,
      url: expect.stringMatching(/^memory:\/\/consents\//) as unknown,
    });
    const audit = await db.auditLog.findMany({
      where: { resourceId: student.id },
      select: { action: true },
    });
    expect(audit.map((row) => row.action).sort()).toEqual([
      "student.consentScanViewed",
      "student.parentalConsentRecorded",
    ]);
  });

  it("deletes the uploaded file when the database write fails", async () => {
    const { student, guardian } = await makeMinor();
    const failing = { ...deps, transact: () => Promise.reject(new Error("db down")) };
    await expect(
      recordPaperConsent(failing, staff, {
        studentId: student.id,
        guardianId: guardian.id,
        signedOn: vnToday(new Date()).toISOString().slice(0, 10),
        file: PDF,
      }),
    ).rejects.toThrow("db down");
    expect(files.objects.size).toBe(0);
  });

  it("sends an SMS code, limits resends, and records consent from the right code", async () => {
    const { student, guardian, user } = await makeMinor(12);
    const base = { studentId: student.id, guardianId: guardian.id };

    expect(await sendConsentCode(deps, staff, base)).toMatchObject({
      ok: true,
      expiresInSeconds: 600,
      resendAfterSeconds: 60,
    });
    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0]?.to).toBe(guardian.phone);
    const code = /Ma (\d{6})/.exec(sms.sent[0]?.text ?? "")?.[1] ?? "";
    expect(code).toMatch(/^\d{6}$/);
    expect(await sendConsentCode(deps, staff, base)).toMatchObject({ reason: "resend_too_soon" });

    const wrong = code === "000000" ? "111111" : "000000";
    expect(await confirmConsentCode(deps, staff, { ...base, code: wrong })).toEqual({
      ok: false,
      reason: "wrong_code",
      attemptsLeft: 4,
    });
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    expect(await confirmConsentCode(deps, staff, { ...base, code: spaced })).toEqual({
      ok: true,
      accountActivated: true,
    });
    const consent = await db.parentalConsent.findFirstOrThrow({
      where: { studentId: student.id },
    });
    expect(consent.method).toBe("GUARDIAN_OTP");
    expect(consent.otpVerifiedAt).not.toBeNull();
    expect(consent.recordedById).toBe(staff.user.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).status).toBe("ACTIVE");
    expect(await confirmConsentCode(deps, staff, { ...base, code })).toMatchObject({
      reason: "already_consented",
    });
  });

  it("voids the code after 5 wrong tries", async () => {
    const { student, guardian } = await makeMinor();
    const base = { studentId: student.id, guardianId: guardian.id };
    await sendConsentCode(deps, staff, base);
    const code = /Ma (\d{6})/.exec(sms.sent[0]?.text ?? "")?.[1] ?? "";
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) await confirmConsentCode(deps, staff, { ...base, code: wrong });
    expect(await confirmConsentCode(deps, staff, { ...base, code: wrong })).toEqual({
      ok: false,
      reason: "too_many_wrong",
    });
    expect(await confirmConsentCode(deps, staff, { ...base, code })).toEqual({
      ok: false,
      reason: "no_code",
    });
  });

  it("refuses another student's guardian and adults; a failed SMS leaves no code behind", async () => {
    const first = await makeMinor();
    const second = await makeMinor();
    expect(
      await sendConsentCode(deps, staff, {
        studentId: first.student.id,
        guardianId: second.guardian.id,
      }),
    ).toEqual({ ok: false, reason: "not_found" });

    const adult = await makeMinor(18);
    expect(
      await sendConsentCode(deps, staff, {
        studentId: adult.student.id,
        guardianId: adult.guardian.id,
      }),
    ).toEqual({ ok: false, reason: "not_minor" });

    const broken = { ...deps, sms: { send: () => Promise.reject(new Error("no provider")) } };
    const base = { studentId: first.student.id, guardianId: first.guardian.id };
    expect(await sendConsentCode(broken, staff, base)).toEqual({
      ok: false,
      reason: "sms_unavailable",
    });
    expect(await sendConsentCode(deps, staff, base)).toMatchObject({ ok: true });
  });
});
