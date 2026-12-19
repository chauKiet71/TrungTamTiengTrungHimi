/**
 * [VI] Test tích hợp chuyển khoản (G2-15) với Postgres thật: chỉ HV chủ đợt mở được hướng dẫn; mã sinh một lần, giữ
 *      nguyên khi mở lại, đúng dạng và khác nhau giữa các đợt; đợt đã trả hoặc chuyển khoản đang tắt thì không mở;
 *      trạng thái đổi ngay khi tiền được ghi nhận; HV khác và Giáo vụ đều thấy "không có".
 * [EN] Transfer integration tests (G2-15) against a real Postgres: only the owning student opens instructions; the
 *      code is created once, kept on reopen, well-formed and distinct per installment; paid installments or disabled
 *      transfers do not open; status flips once money is recorded; other students and staff see "not found".
 * @req I.5, 9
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
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  CODE_RE,
  installmentOfCode,
  transferInstructions,
  transferStatus,
  type PaymentsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");

describe.skipIf(!hasInfra)("payments (integration)", () => {
  let db: DbClient;
  let deps: PaymentsDeps;
  let accounts: AccountsDeps;
  let courseId: string;
  let classId: string;
  const users: string[] = [];
  const students: string[] = [];
  let settingsBefore: Awaited<ReturnType<typeof db.tuitionSettings.findUnique>> = null;
  let bankBefore: Awaited<ReturnType<typeof db.bankAccount.findUnique>> = null;
  let staff: SessionView;
  /** [VI] HV 0 có khoản 2 đợt (đợt 1 đã trả); HV 1 có khoản riêng. / [EN] Student 0: 2 installments, #1 paid. */
  const learners: { session: SessionView; installments: string[] }[] = [];

  async function account(name: string, role: "STAFF" | "STUDENT", branchId: string) {
    const user = await db.user.create({
      data: {
        username: `ck${run}.${name}`,
        displayName: `Thử CK ${name}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return { userId: user.id, session: result.session };
  }

  async function learner(n: number, branchId: string, paidFirst: boolean) {
    const { userId, session } = await account(`hv${String(n)}`, "STUDENT", branchId);
    const student = await db.student.create({
      data: {
        userId,
        code: `K${run}${String(n)}`,
        fullName: `Trần Thị ${["Lan", "Mai"][n] ?? "Em"}`,
        dateOfBirth: new Date(Date.UTC(2001, 2, 3)),
        status: "STUDYING",
      },
    });
    students.push(student.id);
    const enrollment = await db.enrollment.create({
      data: { classId, studentId: student.id, joinedOn: new Date("2031-01-05") },
    });
    const charge = await db.charge.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: student.id,
        classId,
        listPriceVnd: 3_000_000,
        amountVnd: 3_000_000,
        paidVnd: paidFirst ? 1_500_000 : 0,
        billedFrom: new Date("2031-01-05"),
        installments: {
          create: [1, 2].map((seq) => ({
            seq,
            amountVnd: 1_500_000,
            paidVnd: paidFirst && seq === 1 ? 1_500_000 : 0,
            paidAt: paidFirst && seq === 1 ? new Date() : null,
            dueOn: new Date(`2031-0${String(seq)}-10`),
            originalDueOn: new Date(`2031-0${String(seq)}-10`),
          })),
        },
      },
      include: { installments: { orderBy: { seq: "asc" } } },
    });
    return { session, installments: charge.installments.map((row) => row.id) };
  }

  beforeAll(async () => {
    db = getDb();
    deps = { db, now: () => new Date() };
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    settingsBefore = await db.tuitionSettings.findUnique({ where: { id: 1 } });
    bankBefore = await db.bankAccount.findUnique({ where: { id: 1 } });
    await db.bankAccount.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        bankBin: "970436",
        accountNumber: "0123456789",
        accountName: "TRUNG TAM THU",
      },
      update: { bankBin: "970436", accountNumber: "0123456789", accountName: "TRUNG TAM THU" },
    });
    await db.tuitionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, onlineEnabled: true },
      update: { onlineEnabled: true },
    });
    courseId = (
      await db.course.create({
        data: {
          code: `CK${run.toUpperCase()}`,
          name: "Khóa chuyển khoản",
          sessionCount: 24,
          sessionMinutes: 90,
        },
      })
    ).id;
    classId = (
      await db.class.create({
        data: {
          branchId,
          courseId,
          name: `Lớp CK ${run}`,
          mode: "ONLINE",
          startsOn: new Date("2031-01-05"),
          endsOn: new Date("2031-04-30"),
          minStudents: 1,
          maxStudents: 10,
          tuitionVnd: 3_000_000,
        },
      })
    ).id;
    staff = (await account("gv", "STAFF", branchId)).session;
    learners.push(await learner(0, branchId, true), await learner(1, branchId, false));
  });

  afterAll(async () => {
    await db.charge.deleteMany({ where: { classId } });
    await db.enrollment.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    if (settingsBefore) {
      const { id: _id, updatedAt: _at, ...rest } = settingsBefore;
      await db.tuitionSettings.update({ where: { id: 1 }, data: rest });
    } else {
      await db.tuitionSettings.deleteMany({ where: { id: 1 } });
    }
    await db.bankAccount.deleteMany({ where: { id: 1 } });
    if (bankBefore) {
      const { updatedAt: _at, ...rest } = bankBefore;
      await db.bankAccount.create({ data: rest });
    }
    await db.$disconnect();
  });

  it("gives the owning student one stable, well-formed code per installment", async () => {
    const [a, b] = learners;
    if (!a || !b) throw new Error("no learners");
    const due = a.installments[1] ?? "";
    const first = await transferInstructions(deps, a.session, due);
    if (!first.ok) throw new Error(`instructions failed: ${first.reason}`);
    expect(first.view.code).toMatch(CODE_RE);
    expect(first.view.amountVnd).toBe(1_500_000);
    expect(first.view.bank).toMatchObject({
      bankShort: "Vietcombank",
      accountNumber: "0123456789",
    });
    expect(first.view.installment).toMatchObject({ seq: 2, count: 2, className: `Lớp CK ${run}` });
    expect(first.view.qrPayload).toContain(first.view.code);
    expect(first.view.qrPayload).toContain("0006970436");

    const again = await transferInstructions(deps, a.session, due);
    expect(again.ok && again.view.code).toBe(first.view.code);
    expect(await installmentOfCode(db, first.view.code)).toBe(due);

    const other = await transferInstructions(deps, b.session, b.installments[0] ?? "");
    expect(other.ok && other.view.code).not.toBe(first.view.code);
  });

  it("hides other people's installments and refuses paid ones", async () => {
    const [a, b] = learners;
    if (!a || !b) throw new Error("no learners");
    const due = a.installments[1] ?? "";
    expect(await transferInstructions(deps, b.session, due)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await transferInstructions(deps, staff, due)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await transferStatus(deps, b.session, due)).toEqual({ ok: false, reason: "not_found" });
    expect(await transferInstructions(deps, a.session, "not-a-uuid")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await transferInstructions(deps, a.session, a.installments[0] ?? "")).toEqual({
      ok: false,
      reason: "paid",
    });
  });

  it("reports status changes and respects disabled transfers", async () => {
    const [, b] = learners;
    if (!b) throw new Error("no learner");
    const due = b.installments[1] ?? "";
    expect(await transferStatus(deps, b.session, due)).toEqual({
      ok: true,
      amountVnd: 1_500_000,
      paidVnd: 0,
      remainingVnd: 1_500_000,
      paid: false,
    });
    await db.installment.update({
      where: { id: due },
      data: { paidVnd: 1_500_000, paidAt: new Date() },
    });
    expect(await transferStatus(deps, b.session, due)).toMatchObject({ ok: true, paid: true });

    await db.tuitionSettings.update({ where: { id: 1 }, data: { onlineEnabled: false } });
    expect(await transferInstructions(deps, b.session, b.installments[0] ?? "")).toEqual({
      ok: false,
      reason: "unavailable",
    });
    await db.tuitionSettings.update({ where: { id: 1 }, data: { onlineEnabled: true } });
  });
});
