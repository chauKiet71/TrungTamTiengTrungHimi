/**
 * [VI] Test tích hợp điểm danh (G2-06) với Postgres thật: GV chỉ điểm danh buổi mình dạy khi buổi đã bắt đầu và phải đủ
 *      HV; Giáo vụ không điểm danh được nhưng xác nhận được buổi đã kết thúc và đã điểm danh; đã xác nhận thì khóa; chỉ
 *      buổi đã xác nhận vào lương; bỏ xác nhận mở lại; HV chỉ thấy của mình. Giờ "bây giờ" được giả lập.
 * [EN] Attendance integration tests (G2-06) against a real Postgres: teachers mark only their own sessions once started
 *      and for every student; staff cannot mark but confirm ended sessions with attendance; confirmation locks; only
 *      confirmed sessions reach payroll; unconfirming reopens; students see only their own. "Now" is simulated.
 * @req 3F, 3J, 7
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
import { addStudent, createClass, upcomingSessions, type ClassesDeps } from "../classes";
import { createCourse } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createTeacherAccount, type TeachersDeps } from "../teachers";
import {
  attendanceSheet,
  classAttendanceRates,
  classOverview,
  confirmationQueue,
  confirmSessions,
  confirmedSessionsBetween,
  myAttendance,
  saveAttendance,
  sessionAttendanceSummary,
  teachingToday,
  unconfirmSession,
  type AttendanceDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");

describe.skipIf(!hasInfra)("attendance (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let branchId: string;
  const users: string[] = [];
  const students: string[] = [];
  const classes: string[] = [];
  const courses: string[] = [];

  let teacherA: { teacherId: string; session: SessionView };
  let teacherB: { teacherId: string; session: SessionView };
  let learner: { studentId: string; session: SessionView };
  let classId: string;
  let first: string;
  let second: string;
  let others: string[];

  /** [VI] Phụ thuộc với giờ giả lập. / [EN] Dependencies at a simulated time. */
  const at = (iso: string): AttendanceDeps => ({
    db,
    transact: transactionRunner(db),
    now: () => new Date(iso),
  });

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newStudent(n: number) {
    const user = await db.user.create({
      data: {
        username: `dd${run}.hv${String(n)}`,
        displayName: `HV Điểm danh ${String(n)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STUDENT", branchId } },
      },
    });
    users.push(user.id);
    const row = await db.student.create({
      data: {
        userId: user.id,
        code: `D${run}${String(n)}`,
        fullName: `Trần Thị ${["An", "Bình", "Chi"][n] ?? "Dung"}`,
        dateOfBirth: new Date(Date.UTC(2000, 1, 1)),
        status: "STUDYING",
      },
    });
    students.push(row.id);
    return { studentId: row.id, username: user.username };
  }

  const marksFor = (status: Record<string, string>, fallback = "PRESENT") =>
    [learner.studentId, ...others].map((studentId) => ({
      studentId,
      status: status[studentId] ?? fallback,
    }));

  beforeAll(async () => {
    db = getDb();
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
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
        username: `dd${run}.staff`,
        displayName: "Giáo vụ Điểm danh",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STAFF", branchId } },
      },
    });
    users.push(staffUser.id);
    staff = await signInAs(staffUser.username, PASSWORD);

    const teachers = [];
    for (const n of [1, 2]) {
      const created = await createTeacherAccount(teacherDeps, staff, {
        fullName: `Cô Điểm danh ${String(n)}`,
        username: `dd${run}.gv${String(n)}`,
        branchId,
      });
      if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
      users.push(created.userId);
      teachers.push({
        teacherId: created.teacherId,
        session: await signInAs(created.username, created.temporaryPassword),
      });
    }
    [teacherA, teacherB] = teachers as [typeof teacherA, typeof teacherB];

    const course = await createCourse(base, staff, {
      code: `dd${run}`,
      name: "Điểm danh thử",
      level: "HSK1",
      sessionCount: "4",
      sessionMinutes: "90",
      tuition: "3.000.000",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    courses.push(course.courseId);

    const classDeps: ClassesDeps = base;
    const created = await createClass(classDeps, staff, {
      courseId: course.courseId,
      name: `Lớp Điểm danh ${run}`,
      mode: "ONLINE",
      room: "",
      startsOn: "2027-03-01",
      endsOn: "2027-06-30",
      minStudents: "1",
      maxStudents: "10",
      tuition: "3.000.000",
      note: "",
      slots: [{ weekday: "1", start: "18:30", duration: "90" }],
      teacherId: teacherA.teacherId,
      acceptClashes: true,
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    classId = created.classId;
    classes.push(classId);

    const own = await newStudent(0);
    learner = { studentId: own.studentId, session: await signInAs(own.username, PASSWORD) };
    others = [(await newStudent(1)).studentId, (await newStudent(2)).studentId];
    for (const studentId of [learner.studentId, ...others]) {
      expect(await addStudent(classDeps, staff, { classId, studentId })).toMatchObject({
        ok: true,
      });
    }
    const sessions = await db.classSession.findMany({
      where: { classId },
      orderBy: { startsAt: "asc" },
      select: { id: true, startsAt: true },
    });
    // [VI] Thứ Hai 18:30–20:00 giờ VN = 11:30–13:00 UTC. / [EN] Monday 18:30–20:00 VN = 11:30–13:00 UTC.
    expect(sessions[0]?.startsAt.toISOString()).toBe("2027-03-01T11:30:00.000Z");
    first = sessions[0]?.id ?? "";
    second = sessions[1]?.id ?? "";
  });

  afterAll(async () => {
    const enrollments = await db.enrollment.findMany({
      where: { classId: { in: classes } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [...classes, ...enrollments.map((item) => item.id)] } },
    });
    await db.enrollment.deleteMany({ where: { classId: { in: classes } } });
    await db.class.deleteMany({ where: { id: { in: classes } } });
    await db.course.deleteMany({ where: { id: { in: courses } } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("lets only the session's teacher mark the whole roster once the session started", async () => {
    const during = at("2027-03-01T11:40:00Z");
    expect(
      await saveAttendance(at("2027-03-01T11:00:00Z"), teacherA.session, {
        sessionId: first,
        marks: marksFor({}),
      }),
    ).toEqual({ ok: false, reason: "not_started" });
    expect(
      await saveAttendance(during, teacherB.session, { sessionId: first, marks: marksFor({}) }),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(await saveAttendance(during, staff, { sessionId: first, marks: marksFor({}) })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(
      await saveAttendance(during, teacherA.session, {
        sessionId: first,
        marks: marksFor({}).slice(1),
      }),
    ).toEqual({ ok: false, reason: "invalid", issue: "missing" });

    const [absent, late] = others as [string, string];
    const saved = await saveAttendance(during, teacherA.session, {
      sessionId: first,
      marks: marksFor({ [absent]: "ABSENT", [late]: "LATE" }),
    });
    expect(saved).toMatchObject({
      ok: true,
      first: true,
      counts: { present: 1, late: 1, absent: 1, total: 3 },
    });
    expect(
      await saveAttendance(at("2027-03-01T12:10:00Z"), teacherA.session, {
        sessionId: first,
        marks: marksFor({ [absent]: "EXCUSED", [late]: "LATE" }),
      }),
    ).toMatchObject({ ok: true, first: false, counts: { excused: 1, absent: 0 } });
    expect(
      await db.auditLog.count({
        where: { action: "attendance.recorded", resourceId: first },
      }),
    ).toBe(2);

    const sheet = await attendanceSheet(during, teacherA.session, first);
    if (!sheet.ok) throw new Error("sheet hidden");
    expect(sheet.sheet.students.map((s) => s.fullName)).toEqual([
      "Trần Thị An",
      "Trần Thị Bình",
      "Trần Thị Chi",
    ]);
    expect(sheet.sheet).toMatchObject({ state: "open", canRecord: true, canConfirm: false });
    expect(await attendanceSheet(during, teacherB.session, first)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("confirms only ended sessions with attendance, locks them and feeds payroll", async () => {
    expect(
      await confirmSessions(at("2027-03-01T12:30:00Z"), staff, { sessionIds: [first] }),
    ).toEqual({ ok: false, reason: "not_ended" });
    const nextWeek = at("2027-03-09T00:00:00Z");
    expect(await confirmSessions(nextWeek, staff, { sessionIds: [second] })).toEqual({
      ok: false,
      reason: "not_taken",
    });
    expect(await confirmSessions(nextWeek, teacherA.session, { sessionIds: [first] })).toEqual({
      ok: false,
      reason: "forbidden",
    });

    const queue = await confirmationQueue(nextWeek, staff, "pending");
    const mine = queue?.rows.filter((row) => row.classId === classId) ?? [];
    expect(mine.map((row) => [row.sessionId, row.taken, row.attended, row.total])).toEqual([
      [second, false, 0, 0],
      [first, true, 2, 3],
    ]);
    expect(await confirmationQueue(nextWeek, teacherA.session, "pending")).toBeNull();

    // [VI] Chưa xác nhận thì chưa vào lương. / [EN] Not confirmed yet: not in payroll.
    const march = { from: new Date("2027-03-01T00:00:00Z"), to: new Date("2027-04-01T00:00:00Z") };
    expect(
      (await confirmedSessionsBetween(db, march)).filter((s) => s.classId === classId),
    ).toEqual([]);

    expect(await confirmSessions(nextWeek, staff, { sessionIds: [first] })).toEqual({
      ok: true,
      confirmed: 1,
      skipped: 0,
    });
    expect(
      await saveAttendance(nextWeek, teacherA.session, { sessionId: first, marks: marksFor({}) }),
    ).toEqual({ ok: false, reason: "confirmed" });
    const paid = await confirmedSessionsBetween(db, { ...march, teacherId: teacherA.teacherId });
    expect(paid.map((s) => [s.sessionId, s.teacherId])).toEqual([[first, teacherA.teacherId]]);
    expect(await confirmedSessionsBetween(db, { ...march, teacherId: teacherB.teacherId })).toEqual(
      [],
    );
    const confirmedTab = await confirmationQueue(nextWeek, staff, "confirmed");
    expect(confirmedTab?.rows.some((row) => row.sessionId === first)).toBe(true);

    // [VI] Bỏ xác nhận: ra khỏi lương, GV sửa lại được. / [EN] Unconfirm: out of payroll, editable again.
    expect(await unconfirmSession(nextWeek, teacherA.session, { sessionId: first })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await unconfirmSession(nextWeek, staff, { sessionId: first })).toEqual({ ok: true });
    expect(
      (await confirmedSessionsBetween(db, march)).filter((s) => s.classId === classId),
    ).toEqual([]);
    expect(
      await saveAttendance(nextWeek, teacherA.session, { sessionId: first, marks: marksFor({}) }),
    ).toMatchObject({ ok: true, first: false });

    // [VI] Xác nhận nhiều buổi: buổi chưa điểm danh bị bỏ qua. / [EN] Bulk: sessions without attendance are skipped.
    expect(await confirmSessions(nextWeek, staff, { sessionIds: [first, second] })).toEqual({
      ok: true,
      confirmed: 1,
      skipped: 1,
    });
    expect(
      await db.auditLog.count({ where: { action: "attendance.confirmed", resourceId: first } }),
    ).toBe(2);
  });

  it("shows students only their own marks and rate", async () => {
    const later = at("2027-03-09T00:00:00Z");
    expect(await attendanceSheet(later, learner.session, first)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await sessionAttendanceSummary(later, learner.session, first)).toEqual({
      view: "own",
      state: "confirmed",
      status: "PRESENT",
    });
    const mine = await myAttendance(later, learner.session);
    expect(mine?.find((row) => row.classId === classId)).toMatchObject({
      rate: 100,
      counts: { present: 1, total: 1 },
    });
    expect(await myAttendance(later, staff)).toBeNull();

    const rates = await classAttendanceRates(later, staff, classId);
    expect(rates?.get(learner.studentId)?.rate).toBe(100);
    expect(await classAttendanceRates(later, teacherB.session, classId)).toBeNull();
    expect(await classAttendanceRates(later, teacherA.session, classId)).not.toBeNull();

    const summary = await sessionAttendanceSummary(later, teacherA.session, first);
    expect(summary).toMatchObject({ view: "sheet", rosterSize: 3, taken: true, canRecord: false });

    const today = await teachingToday(at("2027-03-08T10:00:00Z"), teacherA.session);
    expect(today?.map((row) => [row.sessionId, row.state, row.taken])).toEqual([
      [second, "not_started", false],
    ]);
    expect(await teachingToday(later, staff)).toBeNull();
  });
  it("tóm tắt lớp đang học cho admin, buổi sắp tới cho HV / class overview for admins, upcoming for students", async () => {
    const later = at("2027-03-09T00:00:00Z");
    await db.class.update({
      where: { id: classId },
      data: { status: "ACTIVE", openedOn: new Date("2027-03-01T00:00:00Z") },
    });
    const overview = await classOverview(later, staff);
    expect(overview?.total).toBeGreaterThanOrEqual(1);
    expect(overview?.rows.length).toBeLessThanOrEqual(8);
    const rates = (overview?.rows ?? []).map((row) => row.rate ?? 101);
    expect(rates).toEqual([...rates].sort((x, y) => x - y));
    const mine = overview?.rows.find((row) => row.classId === classId);
    if (mine) expect(mine).toMatchObject({ enrolled: 3, maxStudents: 10 });
    expect(await classOverview(later, teacherA.session)).toBeNull();
    expect(await classOverview(later, learner.session)).toBeNull();

    // [VI] 10:00 UTC ngày 8/3: buổi 18:30 VN hôm đó là buổi tới. / [EN] 10:00 UTC on 8 Mar: that evening's lesson is next.
    const monday = at("2027-03-08T10:00:00Z");
    const next = await upcomingSessions(monday, learner.session, 2);
    expect(next.map((row) => row.id)).toEqual([second, expect.any(String)]);
    expect(next[0]).toMatchObject({ classId, online: true });
    expect((await upcomingSessions(monday, teacherA.session, 1))[0]?.id).toBe(second);
    expect(await upcomingSessions(monday, staff)).toEqual([]);
  });
});
