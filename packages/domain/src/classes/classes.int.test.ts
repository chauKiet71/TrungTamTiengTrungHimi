/**
 * [VI] Test tích hợp khóa học và lớp học (G2-03) với Postgres thật: chỉ admin tạo lớp (GV gọi thì bị chặn), sự kiện
 *      outbox ghi cùng transaction và không có tên người, sĩ số không vượt dù hai người thêm cùng lúc, mở lớp cần GV và
 *      đủ sĩ số tối thiểu, lớp đang học khóa học phí, đổi GV giữ lịch sử, rút HV giữ dòng cũ, lịch sử lớp của HV và lớp
 *      của GV qua hai cổng, "lớp của tôi" cho GV và HV. Mỗi lần chạy tạo dữ liệu riêng rồi xóa (audit giữ lại).
 * [EN] Integration tests for courses and classes (G2-03) against a real Postgres: only admins create classes (teachers
 *      are refused), outbox events are written in the same transaction and carry no names, capacity holds even with two
 *      concurrent adds, opening needs a teacher and the minimum size, active classes lock the fee, teacher changes keep
 *      history, removed students keep their row, the student class history and teacher classes through the two ports,
 *      and "my classes" for teachers and students. Each run creates its own data and deletes it (audit rows stay).
 * @req 3D, Q, 5, 7, 3B, 3C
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
import { createCourse, type CourseInput, type CoursesDeps } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createTeacherAccount, type TeachersDeps } from "../teachers";
import {
  addStudent,
  assignTeacher,
  cancelClass,
  classDetail,
  createClass,
  endClass,
  enrollmentCandidates,
  listClasses,
  myClasses,
  openClass,
  removeStudent,
  studentClassDirectory,
  teacherClassDirectory,
  unassignTeacher,
  updateClass,
  type ClassInput,
  type ClassesDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const NAME_IN_PAYLOAD = /Thử|Lớp|HV /;

describe.skipIf(!hasInfra)("classes (integration)", () => {
  let db: DbClient;
  let deps: ClassesDeps;
  let courseDeps: CoursesDeps;
  let teacherDeps: TeachersDeps;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let owner: SessionView;
  let branchId: string;
  let courseId: string;
  const users: string[] = [];
  const students: string[] = [];
  const classes: string[] = [];
  const courses: string[] = [];
  let seq = 0;

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function sessionAs(role: "OWNER" | "STAFF"): Promise<SessionView> {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `c${run}.${String(seq)}`,
        displayName: `Thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    return signInAs(user.username, PASSWORD);
  }

  async function newTeacher() {
    seq += 1;
    const created = await createTeacherAccount(teacherDeps, staff, {
      fullName: `Cô Thử ${String(seq)}`,
      username: `cgv${run}.${String(seq)}`,
      branchId,
    });
    if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
    users.push(created.userId);
    return { ...created, session: await signInAs(created.username, created.temporaryPassword) };
  }

  async function newStudent(status: "STUDYING" | "RESERVED" = "STUDYING") {
    seq += 1;
    const username = `chv${run}.${String(seq)}`;
    const user = await db.user.create({
      data: {
        username,
        displayName: `HV Thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STUDENT", branchId } },
      },
    });
    users.push(user.id);
    const student = await db.student.create({
      data: {
        userId: user.id,
        code: `C${run}${String(seq)}`,
        fullName: `HV Thử Nguyễn ${String(seq)}`,
        dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
        status,
      },
    });
    students.push(student.id);
    return { studentId: student.id, userId: user.id, username };
  }

  function classInput(overrides: Partial<ClassInput> = {}): ClassInput {
    return {
      courseId,
      name: `Lớp Thử Tối ${run}`,
      mode: "OFFLINE",
      room: "P.201",
      startsOn: "2027-01-04",
      endsOn: "2027-04-30",
      minStudents: "2",
      maxStudents: "3",
      tuition: "4.500.000",
      note: "",
      slots: [
        { weekday: "1", start: "18:30", duration: "90" },
        { weekday: "3", start: "18:30", duration: "90" },
      ],
      ...overrides,
    };
  }

  async function newClass(overrides: Partial<ClassInput> = {}, teacherId?: string) {
    const created = await createClass(deps, staff, {
      ...classInput(overrides),
      ...(teacherId ? { teacherId } : {}),
      // [VI] Các lớp thử dùng chung phòng/giờ; trùng lịch có test riêng ở schedule.
      // [EN] Test classes share a room/time; clashes are covered by the schedule tests.
      acceptClashes: true,
    });
    if (!created.ok) throw new Error(`class failed: ${JSON.stringify(created)}`);
    classes.push(created.classId);
    return created.classId;
  }

  async function eventsOf(aggregateIds: string[]) {
    return db.outbox.findMany({
      where: { aggregateId: { in: aggregateIds } },
      orderBy: { seq: "asc" },
      select: { type: true, version: true, payload: true, actorId: true },
    });
  }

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
    deps = base;
    courseDeps = base;
    teacherDeps = { ...base, files: createMemoryFileStore() };
    staff = await sessionAs("STAFF");
    owner = await sessionAs("OWNER");
    const course: CourseInput = {
      code: `t${run}`,
      name: "HSK 3 thử",
      level: "HSK3",
      sessionCount: "30",
      sessionMinutes: "90",
      tuition: "4.500.000",
      description: "",
    };
    const created = await createCourse(courseDeps, staff, course);
    if (!created.ok) throw new Error(`course failed: ${created.reason}`);
    courseId = created.courseId;
    courses.push(courseId);
    expect(await createCourse(courseDeps, owner, course)).toEqual({
      ok: false,
      reason: "code_taken",
    });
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

  it("only admins create classes; teachers and students are refused", async () => {
    const teacher = await newTeacher();
    const student = await newStudent();
    const studentSession = await signInAs(student.username, PASSWORD);
    for (const session of [teacher.session, studentSession]) {
      expect(await createClass(deps, session, classInput())).toEqual({
        ok: false,
        reason: "forbidden",
      });
      expect(await listClasses(deps, session, {})).toEqual({ ok: false, reason: "forbidden" });
    }
    expect(
      await createCourse(courseDeps, teacher.session, {
        code: "X1",
        name: "Không được",
        level: "",
        sessionCount: "10",
        sessionMinutes: "60",
        tuition: "",
        description: "",
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
  });

  it("creates a class with its teacher, writes outbox events without names, and audits", async () => {
    const teacher = await newTeacher();
    const classId = await newClass({}, teacher.teacherId);

    const detail = await classDetail(deps, staff, classId);
    expect(detail.ok && detail.detail).toMatchObject({
      status: "RECRUITING",
      enrolledCount: 0,
      room: "P.201",
      tuitionVnd: 4_500_000,
      teacher: { id: teacher.teacherId, status: "ACTIVE" },
      course: { id: courseId, sessionCount: 30 },
      slots: [
        { weekday: 1, startMinute: 1110, durationMinutes: 90 },
        { weekday: 3, startMinute: 1110, durationMinutes: 90 },
      ],
      openBlockers: ["need_students"],
    });

    const events = await eventsOf([classId]);
    expect(events.map((event) => event.type)).toEqual(["class.created", "class.teacherAssigned"]);
    expect(events[0]?.payload).toEqual({ classId, courseId, branchId });
    expect(events[1]?.payload).toEqual({
      classId,
      teacherId: teacher.teacherId,
      userId: teacher.userId,
    });
    expect(events.every((event) => event.actorId === staff.user.id && event.version === 1)).toBe(
      true,
    );
    expect(JSON.stringify(events)).not.toMatch(NAME_IN_PAYLOAD);

    const audit = await db.auditLog.findMany({
      where: { resourceType: "Class", resourceId: classId },
      select: { action: true },
    });
    expect(audit.map((row) => row.action)).toEqual(["class.created"]);

    // [VI] Tìm không dấu theo tên lớp. / [EN] Accent-free search by class name.
    const found = await listClasses(deps, owner, { search: `lop thu toi ${run}` });
    expect(found.ok && found.rows.map((row) => row.id)).toContain(classId);
  });

  it("adds students up to capacity, refuses duplicates and reserved students", async () => {
    const classId = await newClass({ minStudents: "1", maxStudents: "2" });
    const [a, b, c] = [await newStudent(), await newStudent(), await newStudent()];
    const reserved = await newStudent("RESERVED");

    const first = await addStudent(deps, staff, { classId, studentId: a.studentId });
    expect(first.ok).toBe(true);
    expect(await addStudent(deps, staff, { classId, studentId: a.studentId })).toEqual({
      ok: false,
      reason: "already_enrolled",
    });
    expect(await addStudent(deps, staff, { classId, studentId: reserved.studentId })).toEqual({
      ok: false,
      reason: "student_not_studying",
    });
    expect((await addStudent(deps, staff, { classId, studentId: b.studentId })).ok).toBe(true);
    expect(await addStudent(deps, staff, { classId, studentId: c.studentId })).toEqual({
      ok: false,
      reason: "class_full",
    });

    const row = await db.class.findUniqueOrThrow({ where: { id: classId } });
    expect(row.enrolledCount).toBe(2);
    const enrollments = await db.enrollment.findMany({
      where: { classId },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    const events = await eventsOf(enrollments.map((item) => item.id));
    expect(events.map((event) => event.type)).toEqual(["enrollment.added", "enrollment.added"]);
    expect(events[0]?.payload).toEqual({
      enrollmentId: first.ok ? first.enrollmentId : "",
      classId,
      studentId: a.studentId,
      userId: a.userId,
      origin: "manual",
      billing: "auto",
    });

    const candidates = await enrollmentCandidates(deps, staff, { classId, text: `C${run}` });
    expect(candidates.find((item) => item.id === a.studentId)?.inClass).toBe(true);
    expect(candidates.find((item) => item.id === c.studentId)?.inClass).toBe(false);
  });

  it("never exceeds capacity when two admins add at the same moment", async () => {
    const classId = await newClass({ minStudents: "1", maxStudents: "1" });
    const [a, b] = [await newStudent(), await newStudent()];
    const results = await Promise.all([
      addStudent(deps, staff, { classId, studentId: a.studentId }),
      addStudent(deps, owner, { classId, studentId: b.studentId }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([{ ok: false, reason: "class_full" }]);
    const row = await db.class.findUniqueOrThrow({ where: { id: classId } });
    expect(row.enrolledCount).toBe(1);
    expect(await db.enrollment.count({ where: { classId, status: "ACTIVE" } })).toBe(1);
  });

  it("opens only with a teacher and the minimum size, then locks the fee", async () => {
    const classId = await newClass({ minStudents: "2", maxStudents: "4" });
    const [a, b] = [await newStudent(), await newStudent()];
    await addStudent(deps, staff, { classId, studentId: a.studentId });
    expect(await openClass(deps, staff, classId)).toEqual({
      ok: false,
      reason: "blocked",
      blockers: ["need_teacher", "need_students"],
    });

    const teacher = await newTeacher();
    expect(await assignTeacher(deps, staff, { classId, teacherId: teacher.teacherId })).toEqual({
      ok: true,
      changed: true,
    });
    await addStudent(deps, staff, { classId, studentId: b.studentId });
    expect(await openClass(deps, staff, classId)).toEqual({ ok: true });
    expect(await openClass(deps, staff, classId)).toMatchObject({ ok: false, reason: "blocked" });

    const opened = (await eventsOf([classId])).filter((event) => event.type === "class.opened");
    expect(opened).toHaveLength(1);
    expect(opened[0]?.payload).toMatchObject({ classId });

    // [VI] Lớp đang học: không đổi học phí, sĩ số tối đa không thấp hơn số HV. / [EN] Active: fee locked, size floor.
    expect(
      await updateClass(
        deps,
        staff,
        classId,
        classInput({ minStudents: "2", maxStudents: "4", tuition: "5.000.000" }),
      ),
    ).toEqual({ ok: false, reason: "invalid", errors: { tuition: "locked" } });
    expect(
      await updateClass(deps, staff, classId, classInput({ minStudents: "1", maxStudents: "1" })),
    ).toEqual({
      ok: false,
      reason: "invalid",
      errors: { minStudents: "locked", maxStudents: "below_enrolled" },
    });
    expect(
      await updateClass(
        deps,
        staff,
        classId,
        classInput({ minStudents: "2", maxStudents: "6", room: "P.305" }),
      ),
    ).toEqual({ ok: true, classId });
    const audit = await db.auditLog.findFirst({
      where: { resourceType: "Class", resourceId: classId, action: "class.updated" },
      select: { metadata: true },
    });
    expect(audit?.metadata).toEqual({ fields: ["room", "maxStudents"] });

    // [VI] Lớp đang học phải luôn có GV. / [EN] An active class always keeps a teacher.
    expect(await unassignTeacher(deps, staff, classId)).toEqual({
      ok: false,
      reason: "teacher_required",
    });
  });

  it("changes teacher with history, removes students, and feeds both class ports", async () => {
    const first = await newTeacher();
    const second = await newTeacher();
    const classId = await newClass({ minStudents: "1", maxStudents: "5" }, first.teacherId);
    const [stay, leave] = [await newStudent(), await newStudent()];
    await addStudent(deps, staff, { classId, studentId: stay.studentId });
    const added = await addStudent(deps, staff, { classId, studentId: leave.studentId });
    if (!added.ok) throw new Error("add failed");

    expect(await assignTeacher(deps, owner, { classId, teacherId: second.teacherId })).toEqual({
      ok: true,
      changed: true,
    });
    expect(await assignTeacher(deps, owner, { classId, teacherId: second.teacherId })).toEqual({
      ok: true,
      changed: false,
    });
    const types = (await eventsOf([classId])).map((event) => event.type);
    expect(types).toEqual([
      "class.created",
      "class.teacherAssigned",
      "class.teacherUnassigned",
      "class.teacherAssigned",
    ]);

    expect(
      await removeStudent(deps, staff, {
        classId,
        enrollmentId: added.enrollmentId,
        reason: "REMOVED_BY_ADMIN",
      }),
    ).toEqual({ ok: true });
    const removed = await eventsOf([added.enrollmentId]);
    expect(removed.map((event) => event.type)).toEqual(["enrollment.added", "enrollment.removed"]);
    expect(removed[1]?.payload).toMatchObject({ reason: "removedByAdmin", userId: leave.userId });

    const detail = await classDetail(deps, staff, classId);
    expect(detail.ok && detail.detail.enrolledCount).toBe(1);
    expect(detail.ok && detail.detail.formerStudents.map((item) => item.studentId)).toEqual([
      leave.studentId,
    ]);
    expect(detail.ok && detail.detail.teacherHistory.map((item) => item.teacher?.id)).toEqual([
      second.teacherId,
      first.teacherId,
    ]);

    const studentPort = studentClassDirectory(db);
    expect((await studentPort.historyOf(leave.studentId))[0]).toMatchObject({
      classId,
      courseName: "HSK 3 thử",
      state: "left",
    });
    expect(await studentPort.teacherTeaches(second.userId, stay.studentId)).toBe(true);
    expect(await studentPort.teacherTeaches(second.userId, leave.studentId)).toBe(false);
    expect(await studentPort.teacherTeaches(first.userId, stay.studentId)).toBe(false);

    const teacherPort = teacherClassDirectory(db);
    expect((await teacherPort.classesOf(first.teacherId))[0]).toMatchObject({
      classId,
      classStatus: "RECRUITING",
    });
    expect((await teacherPort.classesOf(first.teacherId))[0]?.unassignedAt).not.toBeNull();
    expect((await teacherPort.classesOf(second.teacherId))[0]?.unassignedAt).toBeNull();

    // [VI] "Lớp của tôi": GV mới và HV còn học thấy lớp; HV đã rời và GV cũ thì không.
    // [EN] "My classes": the new teacher and the remaining student see it; the removed student and old teacher do not.
    expect((await myClasses(deps, second.session)).map((row) => row.id)).toContain(classId);
    expect((await myClasses(deps, first.session)).map((row) => row.id)).not.toContain(classId);
    const staySession = await signInAs(stay.username, PASSWORD);
    const leaveSession = await signInAs(leave.username, PASSWORD);
    expect((await myClasses(deps, staySession)).map((row) => row.id)).toEqual([classId]);
    expect(await myClasses(deps, leaveSession)).toEqual([]);

    // [VI] Kết thúc lớp: không thêm HV được nữa, lịch sử ghi "đã học xong".
    // [EN] Ending the class: no more students, history shows "completed".
    expect(await openClass(deps, staff, classId)).toEqual({ ok: true });
    expect(await endClass(deps, staff, classId)).toEqual({ ok: true });
    const late = await newStudent();
    expect(await addStudent(deps, staff, { classId, studentId: late.studentId })).toEqual({
      ok: false,
      reason: "class_closed",
    });
    expect((await studentPort.historyOf(stay.studentId))[0]?.state).toBe("completed");
    // [VI] Test này tạo nhiều tài khoản (băm mật khẩu chậm). / [EN] Creates many accounts; hashing is slow.
  }, 30_000);

  it("cancels a recruiting class only once it has no students", async () => {
    const teacher = await newTeacher();
    const classId = await newClass({ minStudents: "1", maxStudents: "5" }, teacher.teacherId);
    const student = await newStudent();
    const added = await addStudent(deps, staff, { classId, studentId: student.studentId });
    if (!added.ok) throw new Error("add failed");
    expect(await cancelClass(deps, staff, classId)).toEqual({ ok: false, reason: "has_students" });
    await removeStudent(deps, staff, {
      classId,
      enrollmentId: added.enrollmentId,
      reason: "WITHDRAWN",
    });
    expect(await cancelClass(deps, staff, classId)).toEqual({ ok: true });
    const types = (await eventsOf([classId])).map((event) => event.type);
    expect(types.slice(-2)).toEqual(["class.teacherUnassigned", "class.cancelled"]);
    expect(await assignTeacher(deps, staff, { classId, teacherId: teacher.teacherId })).toEqual({
      ok: false,
      reason: "class_closed",
    });
  });
});
