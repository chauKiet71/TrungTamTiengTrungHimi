/**
 * [VI] Test tích hợp tạo tài khoản HV kèm hồ sơ tối thiểu (G1-11) với Postgres và Redis thật. HV dưới 18 tuổi phải có
 *      phụ huynh và ở trạng thái "chờ đồng ý"; từ 18 tuổi hoạt động ngay. Mỗi lần chạy tạo dữ liệu riêng rồi xóa.
 * [EN] Integration tests for creating a student account with a minimal profile (G1-11) against a real Postgres and
 *      Redis. Under 18 needs a guardian and starts as "awaiting consent"; from 18 it is active at once. Each run creates
 *      its own data and deletes it.
 * @req 3A, 3B, 8.2
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, getRedis, transactionRunner, type DbClient } from "../kernel/runtime";
import { createMemorySmsSender } from "../kernel/sms";
import { createRedisConsentOtpStore, createStudentAccount, type StudentsDeps } from "./index";
import { vnToday } from "./rules";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");

describe.skipIf(!hasInfra)("student account creation (integration)", () => {
  let db: DbClient;
  let deps: StudentsDeps;
  let staff: SessionView;
  let teacher: SessionView;
  let branchId: string;
  const users: string[] = [];
  let seq = 0;

  /** [VI] Ngày sinh để tròn `age` tuổi hôm qua, dạng yyyy-mm-dd. / [EN] Birth date making `age` as of yesterday. */
  function bornYearsAgo(age: number): string {
    const today = vnToday(new Date());
    return new Date(
      Date.UTC(today.getUTCFullYear() - age, today.getUTCMonth(), today.getUTCDate() - 1),
    )
      .toISOString()
      .slice(0, 10);
  }

  async function sessionAs(role: "STAFF" | "TEACHER"): Promise<SessionView> {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `s${run}.${String(seq)}`,
        displayName: `Thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role } },
      },
    });
    users.push(user.id);
    const accounts: AccountsDeps = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function create(input: Partial<Parameters<typeof createStudentAccount>[2]>) {
    seq += 1;
    const result = await createStudentAccount(deps, staff, {
      fullName: "Lê Bảo An",
      username: `hv${run}.${String(seq)}`,
      dateOfBirth: bornYearsAgo(15),
      branchId,
      ...input,
    });
    if (result.ok) users.push(result.userId);
    return result;
  }

  beforeAll(async () => {
    db = getDb();
    deps = {
      db,
      transact: transactionRunner(db),
      files: createMemoryFileStore(),
      sms: createMemorySmsSender(),
      otp: createRedisConsentOtpStore(await getRedis()),
      appUrl: "http://localhost:3000",
      now: () => new Date(),
    };
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    staff = await sessionAs("STAFF");
    teacher = await sessionAs("TEACHER");
  });

  afterAll(async () => {
    await db.student.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("requires a guardian under 18 and starts the account awaiting consent", async () => {
    expect(await create({ guardian: null })).toEqual({ ok: false, reason: "guardian_required" });

    const result = await create({
      guardian: { fullName: " Lê  Văn Bình ", relationship: "Bố", phone: "+84 912.345.678" },
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.pendingConsent).toBe(true);
    expect(result.studentCode).toMatch(/^HV\d{4,}$/);

    const student = await db.student.findUniqueOrThrow({
      where: { id: result.studentId },
      include: { guardians: true, statusChanges: true, user: { select: { status: true } } },
    });
    expect(student.user?.status).toBe("PENDING_CONSENT");
    expect(student.fullName).toBe("Lê Bảo An");
    expect(student.guardians).toMatchObject([
      { fullName: "Lê Văn Bình", relationship: "Bố", phone: "0912345678" },
    ]);
    expect(student.statusChanges).toMatchObject([{ fromStatus: null, toStatus: "STUDYING" }]);

    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "student.created", resourceId: result.studentId },
    });
    expect(audit.metadata).toEqual({ code: result.studentCode, minor: true, guardianAdded: true });
  });

  it("activates adults at once and numbers students one after another", async () => {
    const first = await create({ dateOfBirth: bornYearsAgo(20) });
    const second = await create({ dateOfBirth: bornYearsAgo(30) });
    if (!first.ok || !second.ok) throw new Error("create failed");
    expect(first.pendingConsent).toBe(false);
    const user = await db.user.findUniqueOrThrow({ where: { id: first.userId } });
    expect(user.status).toBe("ACTIVE");
    const number = (code: string) => Number(code.slice(2));
    // [VI] Lớn hơn, không đòi đúng +1: file test khác (G2-01) chạy song song cũng tạo HV và chen số vào giữa.
    // [EN] Greater, not exactly +1: another test file (G2-01) runs in parallel and also creates students in between.
    expect(second.studentCode).toMatch(/^HV\d{4,}$/);
    expect(number(second.studentCode)).toBeGreaterThan(number(first.studentCode));
  });

  it("rejects bad input and anyone who may not manage accounts", async () => {
    expect(await create({ dateOfBirth: "2030-01-01" })).toEqual({
      ok: false,
      reason: "invalid_birth_date",
    });
    expect(await create({ dateOfBirth: "15/03/2010" })).toEqual({
      ok: false,
      reason: "invalid_birth_date",
    });
    expect(
      await create({ guardian: { fullName: "Mẹ An", relationship: "Mẹ", phone: "0123" } }),
    ).toEqual({ ok: false, reason: "invalid_guardian_phone" });
    expect(
      await create({ guardian: { fullName: "Mẹ An", relationship: "", phone: "0912345678" } }),
    ).toEqual({ ok: false, reason: "invalid_guardian" });
    expect(
      await createStudentAccount(deps, teacher, {
        fullName: "Lê Bảo An",
        username: `hv${run}.x`,
        dateOfBirth: bornYearsAgo(15),
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
  });
});
