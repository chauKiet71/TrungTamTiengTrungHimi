/**
 * [VI] Test tích hợp chuyển lớp, bảo lưu, nghỉ học kèm hoàn phí (G2-21) với Postgres thật. Lớp A 2.000.000đ/10 buổi,
 *      lớp B 3.000.000đ/10 buổi, lớp C 500.000đ/10 buổi; giờ giả lập 10:00 04/03/2027 nên lớp A đã qua 6 buổi (đã dùng
 *      1.200.000đ), lớp B và C còn 9 buổi. Kiểm: chuyển sang lớp đắt hơn sinh khoản đóng thêm, sang lớp rẻ hơn thì
 *      chênh lệch vào số dư; bảo lưu giữ tiền chưa học trong số dư, HV thành "Bảo lưu", quay lại trừ số dư; nghỉ học đề
 *      xuất hoàn (phí hủy 10%), chỉ Chủ TT duyệt, Giáo vụ chi thì trừ sổ; job nhắc trước 14 ngày và hết hạn thì đề xuất
 *      hoàn một phần. Dữ liệu riêng mỗi lần chạy, dọn sạch; quy định học vụ và cài đặt học phí trả lại như cũ.
 * [EN] Integration tests for transfers, reservations and withdrawals with refunds (G2-21) against a real Postgres.
 *      Class A 2,000,000đ/10 sessions, B 3,000,000đ/10, C 500,000đ/10; the clock is 10:00 4 Mar 2027, so class A has
 *      held 6 sessions (1,200,000đ used) and B and C have 9 left. Checks: moving to a pricier class bills a top-up,
 *      to a cheaper one credits the balance; a reservation keeps unused money in the balance, sets the student
 *      reserved, and resuming uses the balance; a withdrawal proposes a refund (10% fee), only owners approve, staff
 *      payouts debit the ledger; the job reminds 14 days ahead and proposes a partial refund on expiry. Each run uses
 *      and cleans its own data; the academic policy and tuition settings are restored.
 * @req R, 14.1, 3D, 7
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
import { addStudent, createClass, openClass, type ClassInput } from "../classes";
import { createCourse } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createTeacherAccount } from "../teachers";
import {
  balanceLedger,
  billOpenedClass,
  decideRefund,
  payRefund,
  recordCashPayment,
  refundBoard,
  refundSlip,
  type TuitionDeps,
} from "../tuition";
import {
  DEFAULT_ACADEMIC_POLICY,
  enrollmentMovePage,
  reserveEnrollment,
  resumeReservation,
  sweepReservations,
  transferStudent,
  updateAcademicPolicy,
  withdrawEnrollment,
  type AcademicDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
/** [VI] "Bây giờ" giả lập: 10:00 thứ 5, 04/03/2027 (giờ VN). / [EN] Faked now: 10:00 Thu 4 Mar 2027 (VN). */
const NOW = new Date("2027-03-04T03:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

type Key = "s1" | "s2" | "s3" | "s4" | "s5";

describe.skipIf(!hasInfra)("transfers, reservations, refunds (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let fake: AcademicDeps;
  let money: TuitionDeps;
  let staff: SessionView;
  let owner: SessionView;
  let teacher: SessionView;
  let branchId: string;
  const classes: Record<"a" | "b" | "c", string> = { a: "", b: "", c: "" };
  const students: Record<Key, string> = { s1: "", s2: "", s3: "", s4: "", s5: "" };
  const enrollments: Record<Key, string> = { s1: "", s2: "", s3: "", s4: "", s5: "" };
  let originalPolicy: Awaited<ReturnType<DbClient["academicPolicy"]["findUnique"]>> = null;
  let originalSettings: Awaited<ReturnType<DbClient["tuitionSettings"]["findUnique"]>> = null;
  const users: string[] = [];
  let seq = 0;

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newUser(role: "OWNER" | "STAFF" | "STUDENT") {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `cl${run}.${String(seq)}`,
        displayName: `Người thử chuyển ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    return { user, session: await signInAs(user.username, PASSWORD) };
  }

  async function payAll(enrollmentId: string, totalVnd: number) {
    const charge = await db.charge.findUniqueOrThrow({
      where: { enrollmentId },
      include: { installments: { orderBy: { seq: "asc" } } },
    });
    let left = totalVnd;
    for (const item of charge.installments) {
      const amount = Math.min(left, item.amountVnd - item.paidVnd);
      if (amount <= 0) continue;
      const paid = await recordCashPayment(money, staff, {
        installmentId: item.id,
        amount: String(amount),
      });
      if (!paid.ok) throw new Error(`cash failed: ${paid.reason}`);
      left -= amount;
    }
  }

  const balanceOf = async (studentId: string) => {
    const ledger = await balanceLedger(money, staff, { studentId });
    if (!ledger.ok) throw new Error("ledger forbidden");
    return ledger.view;
  };

  beforeAll(async () => {
    db = getDb();
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    originalPolicy = await db.academicPolicy.findUnique({ where: { id: 1 } });
    originalSettings = await db.tuitionSettings.findUnique({ where: { id: 1 } });
    await db.tuitionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, installmentCount: 2, shiftDueOnHolidays: false },
      update: { installmentCount: 2, shiftDueOnHolidays: false },
    });
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const base = { db, transact: transactionRunner(db), now: () => new Date() };
    fake = { db, transact: transactionRunner(db), now: () => NOW };
    money = { db, transact: transactionRunner(db), now: () => NOW };
    staff = (await newUser("STAFF")).session;
    owner = (await newUser("OWNER")).session;

    const created = await createTeacherAccount({ ...base, files: createMemoryFileStore() }, staff, {
      fullName: "Cô Chuyển Lớp",
      username: `clgv${run}`,
      branchId,
    });
    if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
    users.push(created.userId);
    teacher = await signInAs(created.username, created.temporaryPassword);

    const course = await createCourse(base, staff, {
      code: `cl${run}`,
      name: "Chuyển lớp thử",
      level: "HSK2",
      sessionCount: "10",
      sessionMinutes: "90",
      tuition: "2.000.000",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    const input = (
      name: string,
      startsOn: string,
      days: [string, string],
      tuition: string,
      start: string,
    ): ClassInput => ({
      courseId: course.courseId,
      name,
      mode: "OFFLINE",
      room: `Phòng CL ${run} ${name}`,
      startsOn,
      endsOn: "2027-05-30",
      minStudents: "1",
      maxStudents: "10",
      tuition,
      note: "",
      slots: days.map((weekday) => ({ weekday, start, duration: "90" })),
    });
    for (const [key, name, startsOn, days, tuition, start] of [
      ["a", `Lớp A ${run}`, "2027-02-15", ["1", "3"], "2.000.000", "18:30"],
      ["b", `Lớp B ${run}`, "2027-03-02", ["2", "4"], "3.000.000", "18:30"],
      ["c", `Lớp C ${run}`, "2027-03-02", ["2", "4"], "500.000", "20:30"],
    ] as const) {
      const made = await createClass(base, staff, {
        ...input(name, startsOn, [...days], tuition, start),
        teacherId: created.teacherId,
      });
      if (!made.ok) throw new Error(`class failed: ${JSON.stringify(made)}`);
      classes[key] = made.classId;
    }

    for (const key of ["s1", "s2", "s3", "s4", "s5"] as const) {
      const { user } = await newUser("STUDENT");
      const row = await db.student.create({
        data: {
          userId: user.id,
          code: `CL${run}${key}`,
          fullName: `Học Viên Chuyển ${key.toUpperCase()}`,
          dateOfBirth: new Date(Date.UTC(2000, 5, 6)),
          status: "STUDYING",
        },
      });
      students[key] = row.id;
      const added = await addStudent(base, staff, { classId: classes.a, studentId: row.id });
      if (!added.ok) throw new Error(`add failed: ${added.reason}`);
      enrollments[key] = added.enrollmentId;
    }
    // [VI] Lớp B, C còn "Đang tuyển": chuyển vào lớp chưa mở vẫn được. / [EN] B and C stay recruiting: still movable.
    const opened = await openClass(base, staff, classes.a);
    if (!opened.ok) throw new Error(`open failed: ${JSON.stringify(opened)}`);
    await transactionRunner(db)((tx) => billOpenedClass(tx, classes.a));
    await payAll(enrollments.s1, 2_000_000);
    await payAll(enrollments.s2, 2_000_000);
    await payAll(enrollments.s3, 2_000_000);
    await payAll(enrollments.s4, 1_500_000);
    await payAll(enrollments.s5, 2_000_000);
    await updateAcademicPolicy(fake, owner, {
      ...DEFAULT_ACADEMIC_POLICY,
      reservationMaxMonths: 3,
      cancellationFeePercent: 10,
      reservationExpiry: "PARTIAL_REFUND",
    });
  });

  afterAll(async () => {
    const ids = Object.values(students).filter(Boolean);
    const classIds = Object.values(classes).filter(Boolean);
    await db.balanceEntry.deleteMany({ where: { studentId: { in: ids } } });
    const refunds = await db.refund.findMany({
      where: { studentId: { in: ids } },
      select: { id: true },
    });
    await db.refund.deleteMany({ where: { studentId: { in: ids } } });
    const reservations = await db.reservation.findMany({
      where: { studentId: { in: ids } },
      select: { id: true },
    });
    await db.reservation.deleteMany({ where: { studentId: { in: ids } } });
    const transfers = await db.classTransfer.findMany({
      where: { studentId: { in: ids } },
      select: { id: true },
    });
    await db.classTransfer.deleteMany({ where: { studentId: { in: ids } } });
    await db.notification.deleteMany({ where: { userId: { in: users } } });
    const charges = await db.charge.findMany({
      where: { classId: { in: classIds } },
      select: { id: true },
    });
    const chargeIds = charges.map((row) => row.id);
    const payments = await db.tuitionPayment.findMany({
      where: { chargeId: { in: chargeIds } },
      select: { id: true },
    });
    await db.receipt.deleteMany({ where: { paymentId: { in: payments.map((row) => row.id) } } });
    await db.tuitionPayment.deleteMany({ where: { chargeId: { in: chargeIds } } });
    await db.charge.deleteMany({ where: { id: { in: chargeIds } } });
    const rows = await db.enrollment.findMany({
      where: { classId: { in: classIds } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: {
        aggregateId: {
          in: [
            ...classIds,
            ...rows.map((row) => row.id),
            ...payments.map((row) => row.id),
            ...refunds.map((row) => row.id),
            ...reservations.map((row) => row.id),
            ...transfers.map((row) => row.id),
          ],
        },
      },
    });
    await db.enrollment.deleteMany({ where: { classId: { in: classIds } } });
    await db.classSession.deleteMany({ where: { classId: { in: classIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.course.deleteMany({ where: { code: `cl${run}` } });
    await db.studentStatusChange.deleteMany({ where: { studentId: { in: ids } } });
    await db.student.deleteMany({ where: { id: { in: ids } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    if (originalPolicy) {
      const { id: _id, updatedAt: _at, ...rest } = originalPolicy;
      await db.academicPolicy.update({ where: { id: 1 }, data: rest });
    } else {
      await db.academicPolicy.deleteMany({ where: { id: 1 } });
    }
    if (originalSettings) {
      const { id: _id, updatedAt: _at, ...rest } = originalSettings;
      await db.tuitionSettings.update({ where: { id: 1 }, data: rest });
    } else {
      await db.tuitionSettings.deleteMany({ where: { id: 1 } });
    }
    await db.$disconnect();
  });

  it("shows the settlement and per-class quotes; teachers are refused", async () => {
    expect(await enrollmentMovePage(fake, teacher, enrollments.s1)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    const page = await enrollmentMovePage(fake, staff, enrollments.s1);
    if (!page.ok) throw new Error(page.reason);
    expect(page.view.settlement).toMatchObject({
      plannedSessions: 10,
      usedSessions: 6,
      sessionPriceVnd: 200_000,
      creditVnd: 800_000,
    });
    expect(page.view.refund).toEqual({ baseVnd: 800_000, feeVnd: 80_000, suggestedVnd: 720_000 });
    const toB = page.view.targets.find((row) => row.classId === classes.b);
    expect(toB).toMatchObject({
      remainingSessions: 9,
      quote: { newCostVnd: 2_700_000, useVnd: 800_000, topUpVnd: 1_900_000, toBalanceVnd: 0 },
    });
    expect(page.view.targets.some((row) => row.classId === classes.a)).toBe(false);
  });

  it("moves to a pricier class: the unused money pays first and the rest becomes a top-up", async () => {
    const result = await transferStudent(fake, staff, {
      enrollmentId: enrollments.s1,
      toClassId: classes.b,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.quote).toMatchObject({ topUpVnd: 1_900_000, toBalanceVnd: 0 });
    const old = await db.enrollment.findUniqueOrThrow({ where: { id: enrollments.s1 } });
    expect(old).toMatchObject({ status: "REMOVED", leftReason: "TRANSFERRED" });
    const fresh = await db.enrollment.findUniqueOrThrow({ where: { id: result.enrollmentId } });
    expect(fresh).toMatchObject({ classId: classes.b, status: "ACTIVE", billing: "NONE" });
    const charge = await db.charge.findUniqueOrThrow({
      where: { enrollmentId: result.enrollmentId },
      include: { installments: { orderBy: { seq: "asc" } }, payments: true },
    });
    expect(charge).toMatchObject({ listPriceVnd: 2_700_000, paidVnd: 800_000, status: "OPEN" });
    expect(charge.installments[0]).toMatchObject({ amountVnd: 800_000, paidVnd: 800_000 });
    expect(charge.payments).toEqual([
      expect.objectContaining({ method: "BALANCE", amountVnd: 800_000 }),
    ]);
    expect((await balanceOf(students.s1)).balanceVnd).toBe(0);
    expect(
      await db.classTransfer.findUniqueOrThrow({ where: { id: result.transferId } }),
    ).toMatchObject({ creditVnd: 800_000, newCostVnd: 2_700_000, topUpVnd: 1_900_000 });
    expect(
      await db.outbox.count({
        where: { type: "enrollment.transferred", aggregateId: result.enrollmentId },
      }),
    ).toBe(1);
    const again = await transferStudent(fake, staff, {
      enrollmentId: enrollments.s1,
      toClassId: classes.c,
    });
    expect(again).toEqual({ ok: false, reason: "not_active" });
  });

  it("moves to a cheaper class: the difference stays in the balance", async () => {
    const result = await transferStudent(fake, staff, {
      enrollmentId: enrollments.s2,
      toClassId: classes.c,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.quote).toMatchObject({
      newCostVnd: 450_000,
      useVnd: 450_000,
      topUpVnd: 0,
      toBalanceVnd: 350_000,
    });
    const view = await balanceOf(students.s2);
    expect(view.balanceVnd).toBe(350_000);
    expect(view.entries.map((row) => [row.kind, row.amountVnd]).sort()).toEqual([
      ["TRANSFER_CREDIT", 800_000],
      ["TRANSFER_USE", -450_000],
    ]);
  });

  it("reserves within the policy, holds the money, and resumes into a class using the balance", async () => {
    expect(
      await reserveEnrollment(fake, staff, { enrollmentId: enrollments.s3, months: "4" }),
    ).toEqual({ ok: false, reason: "too_long" });
    const reserved = await reserveEnrollment(fake, staff, {
      enrollmentId: enrollments.s3,
      months: "3",
    });
    if (!reserved.ok) throw new Error(reserved.reason);
    expect(reserved.creditVnd).toBe(800_000);
    expect(reserved.expiresOn.toISOString().slice(0, 10)).toBe("2027-06-04");
    expect(await db.student.findUniqueOrThrow({ where: { id: students.s3 } })).toMatchObject({
      status: "RESERVED",
    });
    expect((await balanceOf(students.s3)).balanceVnd).toBe(800_000);

    const resumed = await resumeReservation(fake, staff, {
      reservationId: reserved.reservationId,
      classId: classes.b,
    });
    if (!resumed.ok) throw new Error(resumed.reason);
    expect(resumed.quote).toMatchObject({
      newCostVnd: 2_700_000,
      useVnd: 800_000,
      topUpVnd: 1_900_000,
    });
    expect(
      await db.reservation.findUniqueOrThrow({ where: { id: reserved.reservationId } }),
    ).toMatchObject({ status: "RESUMED", resumedEnrollmentId: resumed.enrollmentId });
    expect(await db.student.findUniqueOrThrow({ where: { id: students.s3 } })).toMatchObject({
      status: "STUDYING",
    });
    expect((await balanceOf(students.s3)).balanceVnd).toBe(0);
  });

  it("withdraws with a refund: caps the amount, owners approve, staff pay out and the ledger follows", async () => {
    expect(
      await withdrawEnrollment(fake, staff, { enrollmentId: enrollments.s4, amount: "999.999" }),
    ).toEqual({ ok: false, reason: "too_much" });
    expect(await db.enrollment.findUniqueOrThrow({ where: { id: enrollments.s4 } })).toMatchObject({
      status: "ACTIVE",
    });

    const done = await withdrawEnrollment(fake, staff, { enrollmentId: enrollments.s4 });
    expect(done).toEqual({
      ok: true,
      refundProposed: true,
      creditVnd: 300_000,
      amountVnd: 270_000,
    });
    const board = await refundBoard(money, staff);
    if (!board.ok) throw new Error("board");
    const refund = board.board.proposed.find((row) => row.studentId === students.s4);
    if (!refund) throw new Error("no refund");
    expect(refund).toMatchObject({ amountVnd: 270_000, feeVnd: 30_000, suggestedVnd: 270_000 });
    expect(board.board.canDecide).toBe(false);

    expect(await decideRefund(money, staff, { refundId: refund.id, approve: true })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await payRefund(money, staff, { refundId: refund.id })).toEqual({
      ok: false,
      reason: "conflict",
    });
    expect(await decideRefund(money, owner, { refundId: refund.id, approve: true })).toEqual({
      ok: true,
    });
    const paid = await payRefund(money, staff, { refundId: refund.id });
    expect(paid).toEqual({ ok: true, code: refund.code });
    const view = await balanceOf(students.s4);
    expect(view.balanceVnd).toBe(0);
    expect(view.entries.map((row) => [row.kind, row.amountVnd]).sort()).toEqual([
      ["CANCELLATION_FEE", -30_000],
      ["REFUND_PAID", -270_000],
      ["WITHDRAWAL_CREDIT", 300_000],
    ]);
    expect(await db.outbox.count({ where: { type: "refund.paid", aggregateId: refund.id } })).toBe(
      1,
    );
    const slip = await refundSlip(money, staff, refund.id);
    expect(slip).toMatchObject({ ok: true, view: { status: "PAID", amountVnd: 270_000 } });
  });

  it("reminds 14 days before expiry once, then proposes a partial refund when it expires", async () => {
    const reserved = await reserveEnrollment(fake, staff, {
      enrollmentId: enrollments.s5,
      months: "1",
    });
    if (!reserved.ok) throw new Error(reserved.reason);
    const expires = reserved.expiresOn.getTime();
    const at = (ms: number) => ({ ...fake, now: () => new Date(ms) });

    const early = await sweepReservations(at(expires - 10 * DAY_MS));
    expect(early.reminded).toBeGreaterThanOrEqual(1);
    const row = await db.reservation.findUniqueOrThrow({ where: { id: reserved.reservationId } });
    expect(row.remindedAt).not.toBeNull();
    const twice = await sweepReservations(at(expires - 9 * DAY_MS));
    expect(
      await db.reservation.findUniqueOrThrow({ where: { id: reserved.reservationId } }),
    ).toMatchObject({ remindedAt: row.remindedAt });
    expect(twice.expired).toBe(0);

    await sweepReservations(at(expires + 2 * DAY_MS));
    expect(
      await db.reservation.findUniqueOrThrow({ where: { id: reserved.reservationId } }),
    ).toMatchObject({ status: "EXPIRED", outcome: "PARTIAL_REFUND" });
    const refund = await db.refund.findFirstOrThrow({ where: { studentId: students.s5 } });
    expect(refund).toMatchObject({
      source: "RESERVATION_EXPIRY",
      status: "PROPOSED",
      amountVnd: 720_000,
      feeVnd: 80_000,
    });
    expect(
      await db.outbox.count({
        where: { type: "reservation.expired", aggregateId: reserved.reservationId },
      }),
    ).toBe(1);
  });
});
