/**
 * [VI] Test tích hợp điểm số (G6-01) với Postgres thật: lớp đang tuyển chưa nhập điểm; chỉ GV đang dạy lớp (và Chủ TT)
 *      tạo bài, nhập điểm; Giáo vụ xem được nhưng không nhập; GV lớp khác và HV không thấy bảng điểm; tên bài, nhận xét
 *      GV viết bị che số điện thoại; điểm vượt thang hoặc HV ngoài lớp bị từ chối; chỉ báo HV vừa có điểm lần đầu; HV
 *      chỉ thấy điểm của mình; xóa bài xóa luôn điểm; mọi thao tác ghi audit.
 * [EN] Grade integration tests (G6-01) against a real Postgres: recruiting classes refuse grades; only the class's
 *      current teachers (and owners) create tests and enter scores; staff view but cannot enter; other teachers and
 *      students never see the gradebook; teacher-written titles and comments get phone numbers masked; scores above
 *      the scale or outsiders are refused; only freshly scored students are notified; students see only their own;
 *      deleting a test deletes its grades; everything is audited.
 * @req 3G, 6.1, 7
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
import { addStudent, createClass, type ClassesDeps } from "../classes";
import { createCourse } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createTeacherAccount, type TeachersDeps } from "../teachers";
import {
  classGradebook,
  createAssessment,
  deleteAssessment,
  myGrades,
  saveGrades,
  scoreSheet,
  teacherGradingClasses,
  type GradesDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const today = () => new Date().toISOString().slice(0, 10);

describe.skipIf(!hasInfra)("grades (integration)", () => {
  let db: DbClient;
  let deps: GradesDeps;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let branchId: string;
  const users: string[] = [];
  const students: string[] = [];
  const classes: string[] = [];
  const courses: string[] = [];

  let teacherA: SessionView;
  let teacherB: SessionView;
  let learner: { studentId: string; userId: string; session: SessionView };
  let others: string[];
  let classId: string;
  let quizId: string;

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newStudent(n: number) {
    const user = await db.user.create({
      data: {
        username: `gd${run}.hv${String(n)}`,
        displayName: `HV Điểm ${String(n)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STUDENT", branchId } },
      },
    });
    users.push(user.id);
    const row = await db.student.create({
      data: {
        userId: user.id,
        code: `G${run}${String(n)}`,
        fullName: `Lê Văn ${["An", "Bình", "Chi", "Dũng"][n] ?? "Em"}`,
        dateOfBirth: new Date(Date.UTC(2000, 1, 1)),
        status: "STUDYING",
      },
    });
    students.push(row.id);
    return { studentId: row.id, userId: user.id, username: user.username };
  }

  beforeAll(async () => {
    db = getDb();
    deps = { db, transact: transactionRunner(db), now: () => new Date() };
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
        username: `gd${run}.staff`,
        displayName: "Giáo vụ Điểm",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STAFF", branchId } },
      },
    });
    users.push(staffUser.id);
    staff = await signInAs(staffUser.username, PASSWORD);

    const teachers: { teacherId: string; session: SessionView }[] = [];
    for (const n of [1, 2]) {
      const created = await createTeacherAccount(teacherDeps, staff, {
        fullName: `Thầy Điểm ${String(n)}`,
        username: `gd${run}.gv${String(n)}`,
        branchId,
      });
      if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
      users.push(created.userId);
      teachers.push({
        teacherId: created.teacherId,
        session: await signInAs(created.username, created.temporaryPassword),
      });
    }
    teacherA = teachers[0]?.session as SessionView;
    teacherB = teachers[1]?.session as SessionView;

    const course = await createCourse(base, staff, {
      code: `gd${run}`,
      name: "Điểm số thử",
      level: "HSK3",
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
      name: `Lớp Điểm ${run}`,
      mode: "ONLINE",
      room: "",
      startsOn: "2027-03-01",
      endsOn: "2027-06-30",
      minStudents: "1",
      maxStudents: "10",
      tuition: "3.000.000",
      note: "",
      slots: [{ weekday: "1", start: "18:30", duration: "90" }],
      teacherId: teachers[0]?.teacherId ?? "",
      acceptClashes: true,
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    classId = created.classId;
    classes.push(classId);

    const own = await newStudent(0);
    learner = {
      studentId: own.studentId,
      userId: own.userId,
      session: await signInAs(own.username, PASSWORD),
    };
    others = [(await newStudent(1)).studentId, (await newStudent(2)).studentId];
    for (const studentId of [learner.studentId, ...others]) {
      expect(await addStudent(classDeps, staff, { classId, studentId })).toMatchObject({
        ok: true,
      });
    }
  });

  afterAll(async () => {
    const enrollments = await db.enrollment.findMany({
      where: { classId: { in: classes } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [...classes, ...enrollments.map((item) => item.id)] } },
    });
    await db.assessment.deleteMany({ where: { classId: { in: classes } } });
    await db.enrollment.deleteMany({ where: { classId: { in: classes } } });
    await db.class.deleteMany({ where: { id: { in: classes } } });
    await db.course.deleteMany({ where: { id: { in: courses } } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  const quiz = {
    kind: "QUIZ",
    title: "Bài 1 — gọi 0912 345 678",
    takenOn: today(),
    maxScore: "10",
  };

  it("refuses grades while the class is still recruiting", async () => {
    expect(await createAssessment(deps, teacherA, { classId, ...quiz })).toEqual({
      ok: false,
      reason: "closed",
    });
    await db.class.update({ where: { id: classId }, data: { status: "ACTIVE" } });
  });

  it("lets only the class's teacher create tests, masking contacts in the title", async () => {
    expect(await createAssessment(deps, teacherB, { classId, ...quiz })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await createAssessment(deps, staff, { classId, ...quiz })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await createAssessment(deps, learner.session, { classId, ...quiz })).toEqual({
      ok: false,
      reason: "not_found",
    });
    const bad = await createAssessment(deps, teacherA, { classId, ...quiz, maxScore: "0" });
    expect(bad).toMatchObject({ ok: false, reason: "invalid" });

    const created = await createAssessment(deps, teacherA, { classId, ...quiz });
    if (!created.ok) throw new Error(JSON.stringify(created));
    quizId = created.id;
    const row = await db.assessment.findUniqueOrThrow({ where: { id: quizId } });
    expect(row.title).not.toContain("0912 345 678");
    expect(row.title.startsWith("Bài 1")).toBe(true);
    const audit = await db.auditLog.findFirst({
      where: { action: "assessment.created", resourceId: quizId },
    });
    expect(audit?.metadata).toMatchObject({ classId, kind: "QUIZ", masked: true });
  });

  it("checks scores against the scale and the class roster", async () => {
    expect(
      await saveGrades(deps, teacherA, {
        assessmentId: quizId,
        entries: [{ studentId: learner.studentId, score: "10,5", comment: "" }],
      }),
    ).toMatchObject({ ok: false, reason: "bad_entries", issue: { kind: "score" } });
    const outsider = (await newStudent(3)).studentId;
    expect(
      await saveGrades(deps, teacherA, {
        assessmentId: quizId,
        entries: [{ studentId: outsider, score: "5", comment: "" }],
      }),
    ).toMatchObject({ ok: false, reason: "bad_entries", issue: { kind: "unknown_student" } });
    expect(
      await saveGrades(deps, staff, {
        assessmentId: quizId,
        entries: [{ studentId: learner.studentId, score: "5", comment: "" }],
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
  });

  it("saves scores, masks comments and notifies only freshly scored students", async () => {
    const first = await saveGrades(deps, teacherA, {
      assessmentId: quizId,
      entries: [
        { studentId: learner.studentId, score: "8,5", comment: "Zalo 0987654321 nhé" },
        { studentId: others[0] ?? "", score: "6", comment: "" },
        { studentId: others[1] ?? "", score: "", comment: "" },
      ],
    });
    expect(first).toMatchObject({ ok: true, saved: 2, cleared: 0, classId });
    if (!first.ok) return;
    expect(first.notifyUserIds).toHaveLength(2);
    expect(first.notifyUserIds).toContain(learner.userId);

    const own = await db.grade.findFirstOrThrow({
      where: { assessmentId: quizId, studentId: learner.studentId },
    });
    expect(own.comment).not.toContain("0987654321");

    const again = await saveGrades(deps, teacherA, {
      assessmentId: quizId,
      entries: [
        { studentId: learner.studentId, score: "9", comment: "Tốt" },
        { studentId: others[0] ?? "", score: "", comment: "" },
      ],
    });
    expect(again).toMatchObject({ ok: true, saved: 1, cleared: 1, notifyUserIds: [] });
    const audit = await db.auditLog.findFirst({
      where: { action: "grade.recorded", resourceId: quizId },
      orderBy: { occurredAt: "desc" },
    });
    expect(audit?.metadata).toMatchObject({ classId, saved: 1, cleared: 1 });
  });

  it("shows the gradebook to the class's teacher and staff only", async () => {
    const book = await classGradebook(deps, teacherA, classId);
    expect(book?.canRecord).toBe(true);
    expect(book?.assessments).toEqual([
      expect.objectContaining({ id: quizId, scored: 1, average: 9, maxScore: 10 }),
    ]);
    expect(book?.students).toHaveLength(3);
    const mine = book?.students.find((s) => s.studentId === learner.studentId);
    expect(mine?.averagePercent).toBe(90);

    const staffBook = await classGradebook(deps, staff, classId);
    expect(staffBook?.canRecord).toBe(false);
    expect(await classGradebook(deps, teacherB, classId)).toBeNull();
    expect(await classGradebook(deps, learner.session, classId)).toBeNull();

    const sheet = await scoreSheet(deps, teacherA, quizId);
    expect(sheet?.rows).toHaveLength(3);
    expect(await scoreSheet(deps, teacherB, quizId)).toBeNull();

    const list = await teacherGradingClasses(deps, teacherA);
    expect(list.find((c) => c.classId === classId)?.assessments).toBe(1);
    expect(await teacherGradingClasses(deps, teacherB)).toEqual([]);
  });

  it("lets students see only their own grades", async () => {
    const mine = await myGrades(deps, learner.session);
    const forClass = mine?.find((c) => c.classId === classId);
    expect(forClass?.grades).toEqual([
      expect.objectContaining({ assessmentId: quizId, score: 9, comment: "Tốt", percent: 90 }),
    ]);
    expect(forClass?.averagePercent).toBe(90);
    expect(await myGrades(deps, teacherA)).toBeNull();
  });

  it("deletes a test with its grades, audited", async () => {
    expect(await deleteAssessment(deps, teacherB, quizId)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await deleteAssessment(deps, teacherA, quizId)).toEqual({ ok: true, classId });
    expect(await db.grade.count({ where: { assessmentId: quizId } })).toBe(0);
    const audit = await db.auditLog.findFirst({
      where: { action: "assessment.deleted", resourceId: quizId },
    });
    expect(audit?.metadata).toMatchObject({ classId, grades: 1 });
  });
});
