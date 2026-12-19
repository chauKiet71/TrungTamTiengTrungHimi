/**
 * [VI] Test tích hợp thời khóa biểu (G2-05) với Postgres thật: tạo lớp sinh buổi học theo lịch tuần, sửa giờ giữ nguyên
 *      id buổi, trùng GV/phòng chỉ lưu khi chấp nhận, mỗi vai trò chỉ thấy lịch của mình, báo nghỉ/dời buổi ghi sự kiện
 *      và audit, dạy bù một lần cho mỗi buổi nghỉ, GV không được xếp lịch, hủy lớp xóa buổi. Dữ liệu riêng mỗi lần chạy.
 * [EN] Timetable integration tests (G2-05) against a real Postgres: creating a class plans sessions from its weekly
 *      slots, time edits keep session ids, teacher/room clashes save only when accepted, each role sees only its own
 *      timetable, cancels/moves write events and audit, one make-up per cancelled session, teachers cannot manage the
 *      schedule, cancelling a class drops its sessions. Each run uses its own data.
 * @req 3E, 7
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
import { createCourse, type CoursesDeps } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { cancelSession, moveSession, scheduleMakeup } from "../schedule";
import { createTeacherAccount, type TeachersDeps } from "../teachers";
import {
  addStudent,
  assignTeacher,
  cancelClass,
  classScheduleSummary,
  createClass,
  sessionDetail,
  timetable,
  updateClass,
  type ClassInput,
  type ClassesDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const ROOM = `Phòng Lịch ${run}`;
const MONDAY = "2027-03-01";

describe.skipIf(!hasInfra)("schedule (integration)", () => {
  let db: DbClient;
  let deps: ClassesDeps;
  let accounts: AccountsDeps;
  let teacherDeps: TeachersDeps;
  let staff: SessionView;
  let courseId: string;
  let branchId: string;
  const users: string[] = [];
  const students: string[] = [];
  const classes: string[] = [];
  const courses: string[] = [];
  let seq = 0;

  // [VI] Dữ liệu dùng qua nhiều test (chạy tuần tự). / [EN] State shared across tests (they run in order).
  let teacherA: { teacherId: string; session: SessionView };
  let mainClass: string;
  let clashingClass: string;

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newTeacher() {
    seq += 1;
    const created = await createTeacherAccount(teacherDeps, staff, {
      fullName: `Cô Lịch ${String(seq)}`,
      username: `sgv${run}.${String(seq)}`,
      branchId,
    });
    if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
    users.push(created.userId);
    return {
      teacherId: created.teacherId,
      session: await signInAs(created.username, created.temporaryPassword),
    };
  }

  function classInput(overrides: Partial<ClassInput> = {}): ClassInput {
    seq += 1;
    return {
      courseId,
      name: `Lớp Lịch ${run} ${String(seq)}`,
      mode: "OFFLINE",
      room: ROOM,
      startsOn: MONDAY,
      endsOn: "2027-06-30",
      minStudents: "1",
      maxStudents: "10",
      tuition: "3.000.000",
      note: "",
      slots: [
        { weekday: "1", start: "18:30", duration: "90" },
        { weekday: "3", start: "18:30", duration: "90" },
      ],
      ...overrides,
    };
  }

  const sessionsOf = (classId: string) =>
    db.classSession.findMany({
      where: { classId },
      orderBy: [{ startsAt: "asc" }, { lessonNo: "asc" }],
    });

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
    teacherDeps = { ...base, files: createMemoryFileStore() };
    const staffUser = await db.user.create({
      data: {
        username: `s${run}.staff`,
        displayName: "Giáo vụ Lịch",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STAFF", branchId } },
      },
    });
    users.push(staffUser.id);
    staff = await signInAs(staffUser.username, PASSWORD);
    const courseDeps: CoursesDeps = base;
    const course = await createCourse(courseDeps, staff, {
      code: `s${run}`,
      name: "Lịch thử",
      level: "HSK1",
      sessionCount: "6",
      sessionMinutes: "90",
      tuition: "3.000.000",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    courseId = course.courseId;
    courses.push(courseId);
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

  it("plans the course's sessions from the weekly slots and keeps ids when the time changes", async () => {
    teacherA = await newTeacher();
    const input = classInput();
    const created = await createClass(deps, staff, { ...input, teacherId: teacherA.teacherId });
    if (!created.ok) throw new Error(JSON.stringify(created));
    mainClass = created.classId;
    classes.push(mainClass);

    const planned = await sessionsOf(mainClass);
    expect(planned.map((row) => [row.lessonNo, row.startsAt.toISOString()])).toEqual([
      [1, "2027-03-01T11:30:00.000Z"],
      [2, "2027-03-03T11:30:00.000Z"],
      [3, "2027-03-08T11:30:00.000Z"],
      [4, "2027-03-10T11:30:00.000Z"],
      [5, "2027-03-15T11:30:00.000Z"],
      [6, "2027-03-17T11:30:00.000Z"],
    ]);
    expect(planned.every((row) => row.teacherId === teacherA.teacherId && row.room === ROOM)).toBe(
      true,
    );
    expect(planned.every((row) => row.kind === "REGULAR" && row.status === "SCHEDULED")).toBe(true);

    // [VI] Dời giờ học sang 19:00: cùng id, giờ mới. / [EN] Moving the class to 7 pm: same ids, new times.
    const later = { ...input, slots: input.slots.map((slot) => ({ ...slot, start: "19:00" })) };
    expect(await updateClass(deps, staff, mainClass, later)).toMatchObject({ ok: true });
    const moved = await sessionsOf(mainClass);
    expect(moved.map((row) => row.id)).toEqual(planned.map((row) => row.id));
    expect(moved[0]?.startsAt.toISOString()).toBe("2027-03-01T12:00:00.000Z");
    expect(moved[0]?.endsAt.toISOString()).toBe("2027-03-01T13:30:00.000Z");
  });

  it("warns about teacher and room clashes and saves only when accepted", async () => {
    // [VI] Lớp thứ hai: thứ Hai 18:30–20:00, cùng phòng, cùng GV → chồng giờ 19:00–20:30 của lớp chính.
    // [EN] A second class: Monday 18:30–20:00, same room and teacher → overlaps the main class at 19:00–20:30.
    const input = {
      ...classInput({ slots: [{ weekday: "1", start: "18:30", duration: "90" }] }),
      teacherId: teacherA.teacherId,
    };
    const warned = await createClass(deps, staff, input);
    if (warned.ok || warned.reason !== "clashes") throw new Error(JSON.stringify(warned));
    expect(new Set(warned.clashes.map((clash) => clash.kind))).toEqual(
      new Set(["teacher", "room"]),
    );
    expect(warned.clashes[0]).toMatchObject({
      otherClassId: mainClass,
      otherClassName: expect.stringContaining("Lớp Lịch") as string,
      startsAt: new Date("2027-03-01T11:30:00.000Z"),
    });
    expect(await db.class.count({ where: { name: input.name } })).toBe(0);

    const saved = await createClass(deps, staff, { ...input, acceptClashes: true });
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    clashingClass = saved.classId;
    classes.push(clashingClass);

    const week = await timetable(deps, staff, { view: "week", day: MONDAY });
    const mine = week.entries.filter((entry) => [mainClass, clashingClass].includes(entry.classId));
    expect(week.scope).toBe("admin");
    expect(mine.map((entry) => [entry.classId, entry.clash])).toEqual([
      [clashingClass, { teacher: true, room: true }],
      [mainClass, { teacher: true, room: true }],
      [mainClass, null],
    ]);
    expect(week.clashCount).toBeGreaterThanOrEqual(2);
    expect(week.options?.rooms).toContain(ROOM);

    // [VI] Lọc theo phòng so không dấu, không phân biệt hoa thường. / [EN] The room filter ignores accents and case.
    const byRoom = await timetable(deps, staff, {
      view: "week",
      day: MONDAY,
      room: ROOM.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase(),
    });
    expect(byRoom.entries.every((entry) => entry.room === ROOM)).toBe(true);
    expect(byRoom.entries).toHaveLength(3);
  });

  it("asks before giving a teacher a class that clashes with their other classes", async () => {
    const other = await newTeacher();
    const created = await createClass(deps, staff, {
      ...classInput({
        room: `Phòng khác ${run}`,
        slots: [{ weekday: "3", start: "19:30", duration: "60" }],
      }),
      teacherId: other.teacherId,
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    classes.push(created.classId);

    const asked = await assignTeacher(deps, staff, {
      classId: created.classId,
      teacherId: teacherA.teacherId,
    });
    expect(asked).toMatchObject({ ok: false, reason: "clashes" });
    expect(
      (await sessionsOf(created.classId)).every((row) => row.teacherId === other.teacherId),
    ).toBe(true);

    expect(
      await assignTeacher(deps, staff, {
        classId: created.classId,
        teacherId: teacherA.teacherId,
        acceptClashes: true,
      }),
    ).toMatchObject({ ok: true });
    expect(
      (await sessionsOf(created.classId)).every((row) => row.teacherId === teacherA.teacherId),
    ).toBe(true);

    // [VI] Hủy lớp chưa có HV thì xóa hết buổi. / [EN] Cancelling a class with no students drops its sessions.
    expect(await cancelClass(deps, staff, created.classId)).toMatchObject({ ok: true });
    expect(await sessionsOf(created.classId)).toEqual([]);
  });

  it("shows teachers and students only their own sessions", async () => {
    const user = await db.user.create({
      data: {
        username: `shv${run}`,
        displayName: "HV Lịch",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STUDENT", branchId } },
      },
    });
    users.push(user.id);
    const row = await db.student.create({
      data: {
        userId: user.id,
        code: `S${run}`,
        fullName: "HV Lịch Nguyễn",
        dateOfBirth: new Date(Date.UTC(2001, 4, 2)),
        status: "STUDYING",
      },
    });
    students.push(row.id);
    const studentSession = await signInAs(user.username, PASSWORD);
    expect(await addStudent(deps, staff, { classId: mainClass, studentId: row.id })).toMatchObject({
      ok: true,
    });

    // [VI] HV gửi bộ lọc của admin thì bị bỏ qua. / [EN] Admin filters from a student are ignored.
    const studentWeek = await timetable(deps, studentSession, {
      view: "week",
      day: MONDAY,
      classId: clashingClass,
    });
    expect(studentWeek).toMatchObject({
      scope: "student",
      options: null,
      filters: {},
      clashCount: 0,
    });
    expect(studentWeek.entries.map((entry) => entry.classId)).toEqual([mainClass, mainClass]);
    expect(studentWeek.entries.every((entry) => entry.clash === null)).toBe(true);

    const teacherMonth = await timetable(deps, teacherA.session, { view: "month", day: MONDAY });
    expect(teacherMonth.scope).toBe("teacher");
    expect(teacherMonth.entries.length).toBeGreaterThanOrEqual(6);
    expect(teacherMonth.entries.every((entry) => entry.teacherId === teacherA.teacherId)).toBe(
      true,
    );

    const stranger = await newTeacher();
    expect(
      (await timetable(deps, stranger.session, { view: "month", day: MONDAY })).entries,
    ).toEqual([]);

    const [ownSession] = await sessionsOf(mainClass);
    const [otherSession] = await sessionsOf(clashingClass);
    if (!ownSession || !otherSession) throw new Error("missing sessions");
    expect(await sessionDetail(deps, studentSession, ownSession.id)).toMatchObject({
      ok: true,
      detail: { classId: mainClass, canManage: false, suggestion: null },
    });
    expect(await sessionDetail(deps, studentSession, otherSession.id)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await sessionDetail(deps, stranger.session, ownSession.id)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(
      await classScheduleSummary(deps, teacherA.session, { classId: mainClass, courseId }),
    ).toBeNull();
  });

  it("cancels, moves and schedules one make-up with events and audit; teachers are refused", async () => {
    const [first, second] = await sessionsOf(mainClass);
    if (!first || !second) throw new Error("missing sessions");

    expect(
      await cancelSession(deps, teacherA.session, { sessionId: first.id, reason: "GV ốm" }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await cancelSession(deps, staff, { sessionId: first.id, reason: "ố" })).toEqual({
      ok: false,
      reason: "invalid",
      errors: { reason: "too_short" },
    });
    expect(await cancelSession(deps, staff, { sessionId: first.id, reason: "GV ốm nặng" })).toEqual(
      { ok: true, sessionId: first.id },
    );
    expect(await cancelSession(deps, staff, { sessionId: first.id, reason: "GV ốm nặng" })).toEqual(
      { ok: false, reason: "conflict" },
    );

    const detail = await sessionDetail(deps, staff, first.id);
    if (!detail.ok) throw new Error("detail missing");
    expect(detail.detail).toMatchObject({
      status: "CANCELLED",
      cancelReason: "GV ốm nặng",
      canManage: true,
    });
    // [VI] Nối cuối khóa: sau buổi cuối (thứ Tư 17/3) là thứ Hai 22/3 lúc 19:00.
    // [EN] Appended to the end: after the last session (Wed 17 Mar) comes Mon 22 Mar at 7 pm.
    expect(detail.detail.suggestion).toEqual({
      date: "2027-03-22",
      start: 19 * 60,
      duration: 90,
      room: ROOM,
    });

    const time = { date: "2027-03-22", start: "19:00", duration: "90", room: ROOM };
    expect(
      await scheduleMakeup(deps, staff, { sessionId: second.id, time, acceptClashes: false }),
    ).toEqual({ ok: false, reason: "not_cancelled" });
    // [VI] Thứ Hai 22/3 lớp thứ hai học 18:30–20:00 cùng phòng, cùng GV → hỏi lại trước khi lưu.
    // [EN] On Mon 22 Mar the second class meets 18:30–20:00 in the same room with the same teacher → ask first.
    expect(
      await scheduleMakeup(deps, staff, { sessionId: first.id, time, acceptClashes: false }),
    ).toMatchObject({ ok: false, reason: "clashes" });
    const makeup = await scheduleMakeup(deps, staff, {
      sessionId: first.id,
      time,
      acceptClashes: true,
    });
    if (!makeup.ok) throw new Error(JSON.stringify(makeup));
    expect(
      await scheduleMakeup(deps, staff, { sessionId: first.id, time, acceptClashes: true }),
    ).toEqual({ ok: false, reason: "has_makeup" });
    expect(
      await db.classSession.findUniqueOrThrow({ where: { id: makeup.sessionId } }),
    ).toMatchObject({
      kind: "MAKEUP",
      lessonNo: first.lessonNo,
      makeupForId: first.id,
      teacherId: teacherA.teacherId,
      startsAt: new Date("2027-03-22T12:00:00.000Z"),
    });

    // [VI] Dời buổi 2 sang thứ Năm, rồi sửa giờ lớp: buổi đã dời giữ nguyên chỗ mới.
    // [EN] Move lesson 2 to Thursday, then edit the class time: the moved session stays put.
    expect(
      await moveSession(deps, staff, {
        sessionId: second.id,
        time: { date: "2026-01-01", start: "19:00", duration: "90", room: ROOM },
        acceptClashes: false,
      }),
    ).toEqual({ ok: false, reason: "invalid", errors: { date: "past" } });
    expect(
      await moveSession(deps, staff, {
        sessionId: second.id,
        time: { date: "2027-03-04", start: "19:00", duration: "90", room: ROOM },
        acceptClashes: false,
      }),
    ).toEqual({ ok: true, sessionId: second.id });
    const current = await db.class.findUniqueOrThrow({ where: { id: mainClass } });
    expect(
      await updateClass(
        deps,
        staff,
        mainClass,
        { ...classInput(), name: current.name },
        { acceptClashes: true },
      ),
    ).toMatchObject({ ok: true });
    const after = await db.classSession.findUniqueOrThrow({ where: { id: second.id } });
    expect(after.startsAt.toISOString()).toBe("2027-03-04T12:00:00.000Z");
    expect(after.movedFrom?.toISOString()).toBe("2027-03-03T12:00:00.000Z");

    expect(await classScheduleSummary(deps, staff, { classId: mainClass, courseId })).toMatchObject(
      { sessionCount: 6, planned: 6, done: 0, awaitingMakeup: 0 },
    );

    const events = await db.outbox.findMany({
      where: { aggregateId: mainClass, type: { startsWith: "session." } },
      orderBy: { seq: "asc" },
      select: { type: true, payload: true, actorId: true },
    });
    expect(events).toEqual([
      {
        type: "session.cancelled",
        payload: {
          sessionId: first.id,
          classId: mainClass,
          startsAt: "2027-03-01T12:00:00.000Z",
          cause: "manual",
        },
        actorId: staff.user.id,
      },
      {
        type: "session.rescheduled",
        payload: {
          sessionId: second.id,
          classId: mainClass,
          fromStartsAt: "2027-03-03T12:00:00.000Z",
          toStartsAt: "2027-03-04T12:00:00.000Z",
          toEndsAt: "2027-03-04T13:30:00.000Z",
          cause: "manual",
        },
        actorId: staff.user.id,
      },
    ]);
    // [VI] Lý do nghỉ không đi theo sự kiện. / [EN] The cancel reason never travels in events.
    expect(JSON.stringify(events)).not.toContain("ốm");

    const audit = await db.auditLog.findMany({
      where: {
        resourceType: "ClassSession",
        resourceId: { in: [first.id, second.id, makeup.sessionId] },
      },
      orderBy: { occurredAt: "asc" },
      select: { action: true },
    });
    expect(audit.map((row) => row.action)).toEqual([
      "session.cancelled",
      "session.makeupScheduled",
      "session.rescheduled",
    ]);
  });
});
