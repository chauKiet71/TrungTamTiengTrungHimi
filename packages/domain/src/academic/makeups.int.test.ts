/**
 * [VI] Test tích hợp học bù (G2-20) với Postgres thật: hai lớp cùng khóa (A: thứ 2/4, B: thứ 3/5), HV lớp A vắng có
 *      phép được xếp vào buổi cùng bài của lớp B; HV học bù hiện trong lịch của mình và trên phiếu điểm danh lớp B; vượt
 *      N buổi bù thì bị từ chối; buổi hết chỗ, cùng lớp, khác bài, xếp trùng đều bị chặn; hủy trả lại quyền bù; buổi đích
 *      bị dời thì "cần xem lại", bị nghỉ thì lượt bù tự hủy. Giờ hệ thống giả lập 04/03/2027; quy định học vụ được trả
 *      lại như cũ; dữ liệu riêng mỗi lần chạy và được dọn sạch.
 * [EN] Make-up integration tests (G2-20) against a real Postgres: two classes of one course (A: Mon/Wed, B: Tue/Thu); an
 *      excused class-A student is booked into class B's same lesson; the guest shows in their timetable and on class
 *      B's sheet; beyond N make-ups is refused; full, same-class, other-lesson and duplicate bookings are blocked;
 *      cancelling returns the right; a moved target needs review, a cancelled target cancels the booking. The clock is
 *      faked to 4 Mar 2027; the academic policy is restored; each run uses and cleans up its own data.
 * @req R, 3E, 3F, 7
 */
import { hashPassword } from "@ttt/crypto";
import type { EventEnvelope, EventType } from "@ttt/shared/events";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { attendanceSheet } from "../attendance";
import { addStudent, createClass, timetable, type ClassInput } from "../classes";
import { createCourse } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createTeacherAccount } from "../teachers";
import {
  academicPolicyView,
  bookMakeup,
  cancelMakeup,
  keepMakeup,
  makeupQueue,
  recheckMakeupsConsumer,
  reviewMovedMakeupsConsumer,
  updateAcademicPolicy,
  DEFAULT_ACADEMIC_POLICY,
  type AcademicDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
/** [VI] "Bây giờ" giả lập: 10:00 thứ 5, 04/03/2027 (giờ VN). / [EN] Faked now: 10:00 Thu 4 Mar 2027 (VN). */
const NOW = new Date("2027-03-04T03:00:00.000Z");

describe.skipIf(!hasInfra)("make-ups (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let fake: AcademicDeps;
  let staff: SessionView;
  let owner: SessionView;
  let teacher: SessionView;
  let learner: SessionView;
  let branchId: string;
  let classA: string;
  let classB: string;
  const students: Record<"s1" | "s2" | "s3", string> = { s1: "", s2: "", s3: "" };
  let sessionsA: { id: string; lessonNo: number }[] = [];
  let sessionsB: { id: string; lessonNo: number; startsAt: Date; endsAt: Date }[] = [];
  let originalPolicy: Awaited<ReturnType<DbClient["academicPolicy"]["findUnique"]>> = null;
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
        username: `bu${run}.${String(seq)}`,
        displayName: `Người thử bù ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    return { user, session: await signInAs(user.username, PASSWORD) };
  }

  async function newStudent(key: "s1" | "s2" | "s3", userId: string) {
    const row = await db.student.create({
      data: {
        userId,
        code: `B${run}${key}`,
        fullName: `Học Viên Bù ${key.toUpperCase()}`,
        dateOfBirth: new Date(Date.UTC(2001, 2, 3)),
        status: "STUDYING",
      },
    });
    students[key] = row.id;
    return row.id;
  }

  function envelope<T extends EventType>(
    type: T,
    payload: EventEnvelope<T>["payload"],
  ): EventEnvelope<T> {
    return {
      eventId: randomUUID(),
      type,
      version: 1,
      aggregateId: randomUUID(),
      occurredAt: NOW.toISOString(),
      actor: { kind: "user", id: staff.user.id },
      correlationId: "test",
      payload,
    };
  }

  const absent = (studentId: string, sessionId: string) =>
    db.attendanceRecord.create({
      data: {
        sessionId,
        studentId,
        status: "EXCUSED",
        recordedById: staff.user.id,
        recordedAt: NOW,
      },
    });
  const lesson = (rows: { id: string; lessonNo: number }[], no: number) => {
    const row = rows.find((item) => item.lessonNo === no);
    if (!row) throw new Error(`no lesson ${String(no)}`);
    return row.id;
  };
  const guestsOf = (sessionId: string) => db.sessionGuest.findMany({ where: { sessionId } });

  beforeAll(async () => {
    db = getDb();
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    originalPolicy = await db.academicPolicy.findUnique({ where: { id: 1 } });
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const base = { db, transact: transactionRunner(db), now: () => new Date() };
    fake = { db, transact: transactionRunner(db), now: () => NOW };
    staff = (await newUser("STAFF")).session;
    owner = (await newUser("OWNER")).session;
    const learnerUser = await newUser("STUDENT");
    learner = learnerUser.session;

    const created = await createTeacherAccount({ ...base, files: createMemoryFileStore() }, staff, {
      fullName: "Thầy Học Bù",
      username: `bugv${run}`,
      branchId,
    });
    if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
    users.push(created.userId);
    teacher = await signInAs(created.username, created.temporaryPassword);

    const course = await createCourse(base, staff, {
      code: `bu${run}`,
      name: "Học bù thử",
      level: "HSK1",
      sessionCount: "4",
      sessionMinutes: "90",
      tuition: "2.000.000",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    const input = (
      name: string,
      startsOn: string,
      days: [string, string],
      max: string,
    ): ClassInput => ({
      courseId: course.courseId,
      name,
      mode: "OFFLINE",
      room: `Phòng Bù ${run} ${name}`,
      startsOn,
      endsOn: "2027-04-30",
      minStudents: "1",
      maxStudents: max,
      tuition: "2.000.000",
      note: "",
      slots: days.map((weekday) => ({ weekday, start: "18:30", duration: "90" })),
    });
    const a = await createClass(base, staff, {
      ...input(`Lớp A ${run}`, "2027-03-01", ["1", "3"], "10"),
      teacherId: created.teacherId,
    });
    const b = await createClass(base, staff, {
      ...input(`Lớp B ${run}`, "2027-03-04", ["2", "4"], "2"),
      teacherId: created.teacherId,
    });
    if (!a.ok || !b.ok) throw new Error(JSON.stringify({ a, b }));
    classA = a.classId;
    classB = b.classId;
    sessionsA = await db.classSession.findMany({
      where: { classId: classA },
      orderBy: { startsAt: "asc" },
    });
    sessionsB = await db.classSession.findMany({
      where: { classId: classB },
      orderBy: { startsAt: "asc" },
    });

    await newStudent("s1", learnerUser.user.id);
    await newStudent("s2", (await newUser("STUDENT")).user.id);
    await newStudent("s3", (await newUser("STUDENT")).user.id);
    for (const [classId, studentId] of [
      [classA, students.s1],
      [classA, students.s2],
      [classB, students.s3],
    ] as const) {
      const added = await addStudent(base, staff, { classId, studentId });
      if (!added.ok) throw new Error(`add failed: ${added.reason}`);
    }
    await absent(students.s1, lesson(sessionsA, 1));
    await absent(students.s1, lesson(sessionsA, 2));
    await absent(students.s2, lesson(sessionsA, 1));
  });

  afterAll(async () => {
    const ids = Object.values(students).filter(Boolean);
    await db.makeupBooking.deleteMany({ where: { studentId: { in: ids } } });
    await db.sessionGuest.deleteMany({ where: { studentId: { in: ids } } });
    await db.attendanceRecord.deleteMany({ where: { studentId: { in: ids } } });
    await db.notification.deleteMany({ where: { userId: { in: users } } });
    const enrollments = await db.enrollment.findMany({
      where: { classId: { in: [classA, classB] } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [classA, classB, ...enrollments.map((row) => row.id)] } },
    });
    await db.installment.deleteMany({ where: { charge: { classId: { in: [classA, classB] } } } });
    await db.charge.deleteMany({ where: { classId: { in: [classA, classB] } } });
    await db.enrollment.deleteMany({ where: { classId: { in: [classA, classB] } } });
    await db.class.deleteMany({ where: { id: { in: [classA, classB] } } });
    await db.course.deleteMany({ where: { code: `bu${run}` } });
    await db.student.deleteMany({ where: { id: { in: ids } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    if (originalPolicy) {
      const { id: _id, updatedAt: _at, ...rest } = originalPolicy;
      await db.academicPolicy.update({ where: { id: 1 }, data: rest });
    } else {
      await db.academicPolicy.deleteMany({ where: { id: 1 } });
    }
    await db.$disconnect();
  });

  it("lets only the owner set the policy; staff read it; teachers see nothing", async () => {
    const next = { ...DEFAULT_ACADEMIC_POLICY, makeupMaxPerCourse: 1 };
    expect(await updateAcademicPolicy(fake, staff, next)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(
      await updateAcademicPolicy(fake, owner, { ...next, makeupMaxPerCourse: 50 }),
    ).toMatchObject({
      ok: false,
      reason: "invalid",
      errors: { makeupMaxPerCourse: "range" },
    });
    expect(await updateAcademicPolicy(fake, owner, next)).toEqual({ ok: true });
    const view = await academicPolicyView(fake, staff);
    expect(view).toMatchObject({
      canEdit: false,
      isDefault: false,
      policy: { makeupMaxPerCourse: 1 },
    });
    expect(await academicPolicyView(fake, teacher)).toBeNull();
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "academicPolicy.updated", actorId: owner.user.id },
    });
    expect(audit.metadata).toMatchObject({ makeupMaxPerCourse: 1 });
  });

  it("queues the excused absence with the same lesson of the other class as the only suggestion", async () => {
    expect(await makeupQueue(fake, teacher)).toBeNull();
    const queue = await makeupQueue(fake, staff);
    const item = queue?.items.find(
      (row) => row.studentId === students.s1 && row.absence.id === lesson(sessionsA, 1),
    );
    expect(item).toMatchObject({ used: 0, limit: 1, absence: { classId: classA, lessonNo: 1 } });
    expect(item?.candidates.map((row) => row.id)).toEqual([lesson(sessionsB, 1)]);
    expect(item?.candidates[0]?.seatsLeft).toBe(1);
  });

  it("refuses teachers, the own class, another lesson and non-absences", async () => {
    const base = { studentId: students.s1, absentSessionId: lesson(sessionsA, 1) };
    expect(
      await bookMakeup(fake, teacher, { ...base, targetSessionId: lesson(sessionsB, 1) }),
    ).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(
      await bookMakeup(fake, staff, { ...base, targetSessionId: lesson(sessionsA, 3) }),
    ).toEqual({
      ok: false,
      reason: "same_class",
    });
    expect(
      await bookMakeup(fake, staff, { ...base, targetSessionId: lesson(sessionsB, 2) }),
    ).toEqual({
      ok: false,
      reason: "different_lesson",
    });
    expect(
      await bookMakeup(fake, staff, {
        studentId: students.s3,
        absentSessionId: lesson(sessionsB, 1),
        targetSessionId: lesson(sessionsA, 3),
      }),
    ).toEqual({ ok: false, reason: "not_eligible" });
  });

  it("books the make-up: guest on the sheet, in the student's timetable, audited and notified", async () => {
    const target = lesson(sessionsB, 1);
    const booked = await bookMakeup(fake, staff, {
      studentId: students.s1,
      absentSessionId: lesson(sessionsA, 1),
      targetSessionId: target,
    });
    if (!booked.ok) throw new Error(JSON.stringify(booked));
    expect(await guestsOf(target)).toHaveLength(1);

    const week = await timetable(fake, learner, { view: "week", day: "2027-03-04" });
    const entry = week.entries.find((row) => row.id === target);
    expect(entry).toMatchObject({ guest: true, classId: classB });

    const sheet = await attendanceSheet({ ...fake }, staff, target);
    if (!sheet.ok) throw new Error("sheet");
    expect(sheet.sheet.students.find((row) => row.studentId === students.s1)).toMatchObject({
      guest: true,
      left: false,
    });

    expect(
      await db.auditLog.count({
        where: { action: "makeup.scheduled", resourceId: booked.bookingId },
      }),
    ).toBe(1);
    expect(
      await db.notification.count({
        where: { userId: learner.user.id, dedupeKey: `makeup:${booked.bookingId}` },
      }),
    ).toBe(1);
  });

  it("refuses a duplicate, a full session and going beyond N make-ups", async () => {
    expect(
      await bookMakeup(fake, staff, {
        studentId: students.s1,
        absentSessionId: lesson(sessionsA, 1),
        targetSessionId: lesson(sessionsB, 1),
      }),
    ).toEqual({ ok: false, reason: "exists" });
    expect(
      await bookMakeup(fake, staff, {
        studentId: students.s2,
        absentSessionId: lesson(sessionsA, 1),
        targetSessionId: lesson(sessionsB, 1),
      }),
    ).toEqual({ ok: false, reason: "full" });
    // [VI] Vượt N buổi thì bị từ chối (N = 1). / [EN] Beyond N make-ups is refused (N = 1).
    expect(
      await bookMakeup(fake, staff, {
        studentId: students.s1,
        absentSessionId: lesson(sessionsA, 2),
        targetSessionId: lesson(sessionsB, 2),
      }),
    ).toEqual({ ok: false, reason: "limit" });
  });

  it("cancelling returns the right; a moved target needs review; a cancelled target cancels the booking", async () => {
    const first = await db.makeupBooking.findFirstOrThrow({
      where: { studentId: students.s1, status: "SCHEDULED" },
    });
    expect(await cancelMakeup(fake, teacher, { bookingId: first.id })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await cancelMakeup(fake, staff, { bookingId: first.id })).toEqual({
      ok: true,
      bookingId: first.id,
    });
    expect(await cancelMakeup(fake, staff, { bookingId: first.id })).toEqual({
      ok: false,
      reason: "already",
    });
    expect(await guestsOf(lesson(sessionsB, 1))).toHaveLength(0);

    const target = sessionsB.find((row) => row.lessonNo === 2);
    if (!target) throw new Error("no B2");
    const second = await bookMakeup(fake, staff, {
      studentId: students.s1,
      absentSessionId: lesson(sessionsA, 2),
      targetSessionId: target.id,
    });
    if (!second.ok) throw new Error(JSON.stringify(second));

    const moved = envelope("session.rescheduled", {
      sessionId: target.id,
      classId: classB,
      fromStartsAt: target.startsAt.toISOString(),
      toStartsAt: new Date(target.startsAt.getTime() + 3_600_000).toISOString(),
      toEndsAt: new Date(target.endsAt.getTime() + 3_600_000).toISOString(),
      cause: "manual",
    });
    await db.$transaction((tx) => reviewMovedMakeupsConsumer.handle(tx, moved));
    await db.$transaction((tx) => reviewMovedMakeupsConsumer.handle(tx, moved));
    const queue = await makeupQueue(fake, staff);
    expect(queue?.booked[0]).toMatchObject({ id: second.bookingId, needsReview: true });
    expect(
      await db.notification.count({
        where: {
          userId: learner.user.id,
          dedupeKey: { startsWith: `makeupMoved:${moved.eventId}` },
        },
      }),
    ).toBe(1);
    expect(await keepMakeup(fake, staff, { bookingId: second.bookingId })).toEqual({
      ok: true,
      bookingId: second.bookingId,
    });

    const cancelled = envelope("session.cancelled", {
      sessionId: target.id,
      classId: classB,
      startsAt: target.startsAt.toISOString(),
      cause: "manual",
    });
    await db.$transaction((tx) => recheckMakeupsConsumer.handle(tx, cancelled));
    await db.$transaction((tx) => recheckMakeupsConsumer.handle(tx, cancelled));
    const after = await db.makeupBooking.findUniqueOrThrow({ where: { id: second.bookingId } });
    expect(after).toMatchObject({
      status: "CANCELLED",
      cancelCause: "SESSION_CANCELLED",
      cancelledById: null,
    });
    expect(await guestsOf(target.id)).toHaveLength(0);
  });
});
