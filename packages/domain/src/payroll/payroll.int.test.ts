/**
 * [VI] Test tích hợp lương GV (G6-02) với Postgres thật: chỉ Chủ TT xem bảng lương và chốt; chỉ buổi đã xác nhận vào
 *      lương; mức lương đổi giữa tháng được áp đúng ngày; GV chưa có đơn giá bị đánh dấu; chưa hết tháng thì chưa chốt;
 *      chốt rồi thì đóng băng, bỏ xác nhận sau đó chỉ báo lệch; GV xem lương của mình; mở lại có audit. Dùng tháng
 *      3/2031 để không đụng dữ liệu thật hay test khác.
 * [EN] Teacher payroll integration tests (G6-02) against a real Postgres: only owners see and close payroll; only
 *      confirmed sessions count; a mid-month rate change applies by day; teachers without a rate are flagged; a month
 *      cannot close early; closing freezes numbers and a later unconfirmation only shows drift; teachers see their own
 *      pay; reopening is audited. Uses March 2031 to stay clear of real data and other tests.
 * @req 3J, 7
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
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createTeacherAccount, type TeachersDeps } from "../teachers";
import { closePayroll, monthPayroll, myPayroll, reopenPayroll, type PayrollDeps } from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const MONTH = new Date(Date.UTC(2031, 2, 1));

describe.skipIf(!hasInfra)("payroll (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let owner: SessionView;
  let teacherA: { teacherId: string; session: SessionView };
  let teacherB: { teacherId: string; session: SessionView };
  let lateSession: string;
  let lessonNo = 0;
  const users: string[] = [];
  const classes: string[] = [];
  const courses: string[] = [];

  /** [VI] Phụ thuộc ở một thời điểm giả lập. / [EN] Dependencies at a simulated time. */
  const at = (iso: string): PayrollDeps => ({
    db,
    transact: transactionRunner(db),
    now: () => new Date(iso),
  });
  let after: PayrollDeps;

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  /** [VI] Tạo một buổi 18:30 giờ VN, có phiếu điểm danh (xác nhận hoặc chưa). / [EN] A 18:30 VN session with a sheet. */
  async function addSession(
    classId: string,
    teacherId: string,
    vnDay: string,
    minutes: number,
    confirmed: boolean,
  ): Promise<string> {
    const startsAt = new Date(`${vnDay}T11:30:00Z`);
    const row = await db.classSession.create({
      data: {
        classId,
        lessonNo: (lessonNo += 1),
        startsAt,
        endsAt: new Date(startsAt.getTime() + minutes * 60_000),
        teacherId,
        online: true,
      },
    });
    const userId = staff.user.id;
    await db.attendanceSheet.create({
      data: {
        sessionId: row.id,
        takenById: userId,
        takenAt: startsAt,
        savedById: userId,
        savedAt: startsAt,
        teacherId,
        confirmedAt: confirmed ? new Date(startsAt.getTime() + 86_400_000) : null,
        confirmedById: confirmed ? userId : null,
      },
    });
    return row.id;
  }

  beforeAll(async () => {
    db = getDb();
    after = at("2031-04-02T03:00:00Z");
    await db.payrollRun.deleteMany({ where: { month: MONTH } });
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const base = { db, transact: transactionRunner(db), now: () => new Date() };
    const teacherDeps: TeachersDeps = { ...base, files: createMemoryFileStore() };
    const staffUser = await db.user.create({
      data: {
        username: `lg${run}.staff`,
        displayName: "Giáo vụ Lương",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STAFF", branchId } },
      },
    });
    users.push(staffUser.id);
    staff = await signInAs(staffUser.username, PASSWORD);
    const ownerUser = await db.user.create({
      data: {
        username: `lg${run}.owner`,
        displayName: "Chủ Lương",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "OWNER", branchId: null } },
      },
    });
    users.push(ownerUser.id);
    owner = {
      ...staff,
      user: {
        ...staff.user,
        id: ownerUser.id,
        roles: ["OWNER"],
        grants: [{ role: "OWNER", branchId: null }],
      },
    };

    const made: { teacherId: string; session: SessionView }[] = [];
    for (const n of [1, 2]) {
      const created = await createTeacherAccount(teacherDeps, staff, {
        fullName: `Cô Lương ${String(n)}`,
        username: `lg${run}.gv${String(n)}`,
        branchId,
      });
      if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
      users.push(created.userId);
      made.push({
        teacherId: created.teacherId,
        session: await signInAs(created.username, created.temporaryPassword),
      });
    }
    [teacherA, teacherB] = made as [typeof teacherA, typeof teacherB];
    await db.teacherPayRate.createMany({
      data: [
        {
          teacherId: teacherA.teacherId,
          unit: "HOUR",
          amountVnd: 200_000,
          effectiveFrom: new Date(Date.UTC(2031, 0, 1)),
        },
        {
          teacherId: teacherA.teacherId,
          unit: "HOUR",
          amountVnd: 240_000,
          effectiveFrom: new Date(Date.UTC(2031, 2, 15)),
        },
      ],
    });

    const course = await db.course.create({
      data: {
        code: `LG-${run.toUpperCase()}`,
        name: "Khóa lương thử",
        sessionCount: 10,
        sessionMinutes: 90,
        createdById: ownerUser.id,
      },
    });
    courses.push(course.id);
    const cls = await db.class.create({
      data: {
        branchId,
        courseId: course.id,
        name: `Lớp lương ${run}`,
        mode: "ONLINE",
        startsOn: new Date(Date.UTC(2031, 1, 1)),
        endsOn: new Date(Date.UTC(2031, 5, 30)),
        minStudents: 1,
        maxStudents: 10,
        tuitionVnd: 3_000_000,
        status: "ACTIVE",
        createdById: ownerUser.id,
      },
    });
    classes.push(cls.id);
    await addSession(cls.id, teacherA.teacherId, "2031-03-03", 90, true);
    lateSession = await addSession(cls.id, teacherA.teacherId, "2031-03-17", 90, true);
    await addSession(cls.id, teacherA.teacherId, "2031-03-20", 90, false);
    await addSession(cls.id, teacherB.teacherId, "2031-03-05", 60, true);
  });

  afterAll(async () => {
    await db.payrollRun.deleteMany({ where: { month: MONTH } });
    await db.classSession.deleteMany({ where: { classId: { in: classes } } });
    await db.class.deleteMany({ where: { id: { in: classes } } });
    await db.course.deleteMany({ where: { id: { in: courses } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("shows the centre payroll to owners only, from confirmed sessions", async () => {
    expect(await monthPayroll(after, staff, MONTH)).toBeNull();
    expect(await monthPayroll(after, teacherA.session, MONTH)).toBeNull();
    const book = await monthPayroll(after, owner, MONTH);
    const a = book?.lines.find((line) => line.teacherId === teacherA.teacherId);
    expect(a).toMatchObject({ sessions: 2, minutes: 180, unpriced: 0, amountVnd: 660_000 });
    expect(a?.items.map((item) => item.rateVnd)).toEqual([200_000, 240_000]);
    const b = book?.lines.find((line) => line.teacherId === teacherB.teacherId);
    expect(b).toMatchObject({ sessions: 1, unpriced: 1, amountVnd: 0 });
    expect(book?.canClose).toBe(true);
    expect(book?.closed).toBeNull();
  });

  it("closes a finished month once, audited", async () => {
    expect(await closePayroll(at("2031-03-25T03:00:00Z"), owner, MONTH)).toEqual({
      ok: false,
      reason: "not_over",
    });
    expect(await closePayroll(after, staff, MONTH)).toEqual({ ok: false, reason: "forbidden" });
    const closed = await closePayroll(after, owner, MONTH);
    expect(closed.ok).toBe(true);
    expect(await closePayroll(after, owner, MONTH)).toEqual({
      ok: false,
      reason: "already_closed",
    });
    const runRow = await db.payrollRun.findUniqueOrThrow({ where: { month: MONTH } });
    const audit = await db.auditLog.findFirst({
      where: { action: "payroll.closed", resourceId: runRow.id },
    });
    expect(audit?.metadata).toMatchObject({ month: "2031-03" });
  });

  it("keeps frozen numbers and flags drift after an unconfirmation", async () => {
    await db.attendanceSheet.update({
      where: { sessionId: lateSession },
      data: { confirmedAt: null, confirmedById: null },
    });
    const book = await monthPayroll(after, owner, MONTH);
    const a = book?.lines.find((line) => line.teacherId === teacherA.teacherId);
    expect(a).toMatchObject({ amountVnd: 300_000, frozenVnd: 660_000 });
    expect(book?.drift).toBe(true);
    expect(book?.canClose).toBe(false);
  });

  it("lets teachers see only their own pay", async () => {
    const mine = await myPayroll(after, teacherA.session, MONTH);
    expect(mine?.line?.amountVnd).toBe(300_000);
    expect(mine?.closedVnd).toBe(660_000);
    expect(mine?.history.map((row) => row.amountVnd)).toContain(660_000);
    const other = await myPayroll(after, teacherB.session, MONTH);
    expect(other?.line).toMatchObject({ sessions: 1, unpriced: 1 });
    expect(await myPayroll(after, staff, MONTH)).toBeNull();
  });

  it("reopens a closed month, audited", async () => {
    expect(await reopenPayroll(after, staff, MONTH)).toEqual({ ok: false, reason: "forbidden" });
    expect(await reopenPayroll(after, owner, MONTH)).toEqual({ ok: true });
    expect(await reopenPayroll(after, owner, MONTH)).toEqual({
      ok: false,
      reason: "not_closed",
    });
    const book = await monthPayroll(after, owner, MONTH);
    expect(book?.closed).toBeNull();
    expect(book?.canClose).toBe(true);
    expect(
      await db.auditLog.count({
        where: { action: "payroll.reopened", actorId: owner.user.id },
      }),
    ).toBe(1);
  });
});
