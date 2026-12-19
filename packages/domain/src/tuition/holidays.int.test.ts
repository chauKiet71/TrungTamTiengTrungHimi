/**
 * [VI] Test tích hợp lịch nghỉ lễ (G2-19) với Postgres thật: Giáo vụ thêm/xác nhận/xóa ngày nghỉ (GV bị từ chối, ngày đã
 *      qua và ngày trùng bị chặn, sự kiện `holiday.confirmed` vào outbox), buổi rơi vào ngày nghỉ được liệt kê kèm đề
 *      xuất "nối cuối khóa" bỏ qua ngày nghỉ, "Dời theo đề xuất" phát `session.rescheduled` cause `holiday`, lớp nhận
 *      thông báo, Chủ TT/Giáo vụ nhận báo ngày nghỉ mới, hạn học phí rơi vào ngày nghỉ được lùi. Giờ hệ thống giả lập
 *      ngày 20/02/2027; dữ liệu riêng mỗi lần chạy và được dọn sạch.
 * [EN] Holiday integration tests (G2-19) against a real Postgres: staff add/confirm/remove days off (teachers refused,
 *      past and duplicate days blocked, `holiday.confirmed` in the outbox), sessions on days off are listed with an
 *      "append to the end" suggestion that skips days off, "Move as suggested" emits `session.rescheduled` with cause
 *      `holiday`, the class is notified, owners/staff hear about the new day off, tuition due dates on days off shift.
 *      The clock is faked to 20 Feb 2027; each run uses and cleans up its own data.
 * @req S, 3E, I.4, 7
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
import { addStudent, createClass, type ClassesDeps, type ClassInput } from "../classes";
import { createCourse } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { holidayAddedConsumer, notifyClassConsumer } from "../notifications";
import { holidayImpacts, moveForHoliday, type ScheduleDeps } from "../schedule";
import { createTeacherAccount } from "../teachers";
import { shiftDueDatesConsumer, shiftDueDatesForHoliday, shiftPlanOffHolidays } from "./index";
import {
  addHoliday,
  confirmSuggestion,
  holidayYear,
  removeHoliday,
  type HolidaysDeps,
} from "../holidays";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const ROOM = `Phòng Nghỉ ${run}`;
/** [VI] "Hôm nay" giả lập. / [EN] The faked "today". */
const NOW = new Date("2027-02-20T03:00:00.000Z");
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe.skipIf(!hasInfra)("holidays (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let fake: HolidaysDeps & ScheduleDeps;
  let classDeps: ClassesDeps;
  let staff: SessionView;
  let owner: SessionView;
  let teacher: SessionView;
  let teacherId: string;
  let branchId: string;
  let classId: string;
  let studentUserId: string;
  let enrollmentId: string;
  let studentId: string;
  const users: string[] = [];
  const holidays: string[] = [];
  const eventIds: string[] = [];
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
        username: `ngh${run}.${String(seq)}`,
        displayName: `Người thử nghỉ ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    return { user, session: await signInAs(user.username, PASSWORD) };
  }

  function envelope<T extends EventType>(
    type: T,
    payload: EventEnvelope<T>["payload"],
    actorId: string,
  ): EventEnvelope<T> {
    const eventId = randomUUID();
    eventIds.push(eventId);
    return {
      eventId,
      type,
      version: 1,
      aggregateId: randomUUID(),
      occurredAt: NOW.toISOString(),
      actor: { kind: "user", id: actorId },
      correlationId: "test",
      payload,
    };
  }

  const sessionsOf = (id: string) =>
    db.classSession.findMany({ where: { classId: id }, orderBy: { startsAt: "asc" } });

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
    classDeps = base;
    fake = { db, transact: transactionRunner(db), now: () => NOW };
    staff = (await newUser("STAFF")).session;
    owner = (await newUser("OWNER")).session;

    const created = await createTeacherAccount({ ...base, files: createMemoryFileStore() }, staff, {
      fullName: "Cô Nghỉ Lễ",
      username: `nghgv${run}`,
      branchId,
    });
    if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
    users.push(created.userId);
    teacherId = created.teacherId;
    teacher = await signInAs(created.username, created.temporaryPassword);

    const course = await createCourse(base, staff, {
      code: `ngh${run}`,
      name: "Nghỉ lễ thử",
      level: "HSK1",
      sessionCount: "6",
      sessionMinutes: "90",
      tuition: "3.000.000",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    const input: ClassInput = {
      courseId: course.courseId,
      name: `Lớp Nghỉ ${run}`,
      mode: "OFFLINE",
      room: ROOM,
      startsOn: "2027-03-01",
      endsOn: "2027-06-30",
      minStudents: "1",
      maxStudents: "10",
      tuition: "3.000.000",
      note: "",
      slots: [
        { weekday: "1", start: "18:30", duration: "90" },
        { weekday: "3", start: "18:30", duration: "90" },
      ],
    };
    const made = await createClass(classDeps, staff, { ...input, teacherId });
    if (!made.ok) throw new Error(JSON.stringify(made));
    classId = made.classId;

    const learner = await newUser("STUDENT");
    studentUserId = learner.user.id;
    const student = await db.student.create({
      data: {
        userId: learner.user.id,
        code: `N${run}`,
        fullName: "Trần Thị Nghỉ",
        dateOfBirth: new Date(Date.UTC(2000, 1, 1)),
        status: "STUDYING",
      },
    });
    studentId = student.id;
    const added = await addStudent(classDeps, staff, { classId, studentId });
    if (!added.ok) throw new Error(`add failed: ${added.reason}`);
    enrollmentId = (
      await db.enrollment.findFirstOrThrow({ where: { classId, studentId }, select: { id: true } })
    ).id;
  });

  afterAll(async () => {
    await db.notification.deleteMany({
      where: {
        OR: [
          { userId: { in: users } },
          { dedupeKey: { in: eventIds.map((id) => `moved:${id}`) } },
          ...holidays.map((id) => ({ dedupeKey: { startsWith: `holiday:${id}` } })),
        ],
      },
    });
    await db.holiday.deleteMany({ where: { id: { in: holidays } } });
    const enrollments = await db.enrollment.findMany({ where: { classId }, select: { id: true } });
    await db.outbox.deleteMany({
      where: {
        aggregateId: { in: [classId, ...holidays, ...enrollments.map((item) => item.id)] },
      },
    });
    await db.installment.deleteMany({ where: { charge: { classId } } });
    await db.charge.deleteMany({ where: { classId } });
    await db.enrollment.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { code: `ngh${run}` } });
    await db.student.deleteMany({ where: { id: studentId } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("lists the year with suggestions; only owners and staff may manage days off", async () => {
    const view = await holidayYear(fake, staff, 2027);
    expect(view?.suggestions.map((item) => item.day)).toContain("2027-04-16");
    expect(view?.suggestions.map((item) => item.day)).toContain("2027-04-30");
    expect(await holidayYear(fake, teacher, 2027)).toBeNull();
    expect(await addHoliday(fake, teacher, { day: "2027-03-08", name: "Nghỉ thử" })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await confirmSuggestion(fake, staff, { day: "2027-03-09" })).toEqual({
      ok: false,
      reason: "not_suggested",
    });
    expect(await addHoliday(fake, staff, { day: "2027-02-10", name: "Đã qua" })).toEqual({
      ok: false,
      reason: "past",
    });
    expect(await addHoliday(fake, staff, { day: "2027-03-08", name: "x" })).toMatchObject({
      ok: false,
      reason: "invalid",
    });
  });

  it("adds a day off once, writes the event, and shows the class's session on it with a suggestion", async () => {
    const added = await addHoliday(fake, staff, { day: "2027-03-08", name: `Nghỉ thử ${run}` });
    if (!added.ok) throw new Error(JSON.stringify(added));
    holidays.push(added.holidayId);
    expect(await addHoliday(fake, staff, { day: "2027-03-08", name: "Lần hai" })).toEqual({
      ok: false,
      reason: "exists",
    });
    const event = await db.outbox.findFirstOrThrow({
      where: { aggregateId: added.holidayId, type: "holiday.confirmed" },
    });
    expect(event.payload).toEqual({
      holidayId: added.holidayId,
      startDate: "2027-03-08",
      endDate: "2027-03-08",
    });

    expect(await holidayImpacts(fake, teacher)).toBeNull();
    const mine = (await holidayImpacts(fake, staff))?.filter(
      (item) => item.session.classId === classId,
    );
    expect(mine).toHaveLength(1);
    expect(mine?.[0]?.session.startsAt.toISOString()).toBe("2027-03-08T11:30:00.000Z");
    expect(mine?.[0]?.holiday.id).toBe(added.holidayId);
    // [VI] Buổi cuối là thứ Tư 17/3: nối vào thứ Hai 22/3 cùng giờ. / [EN] Last is Wed 17 Mar: append Mon 22 Mar.
    expect(mine?.[0]?.suggestion).toEqual({
      date: "2027-03-22",
      start: 18 * 60 + 30,
      duration: 90,
    });
  });

  it("skips another day off when suggesting, then moves the session and tells the class", async () => {
    const second = await addHoliday(fake, staff, {
      day: "2027-03-22",
      name: `Nghỉ thứ hai ${run}`,
    });
    if (!second.ok) throw new Error(JSON.stringify(second));
    holidays.push(second.holidayId);
    const mine = (await holidayImpacts(fake, staff))?.filter(
      (item) => item.session.classId === classId,
    );
    expect(mine).toHaveLength(1);
    expect(mine?.[0]?.suggestion?.date).toBe("2027-03-24");

    const target = mine?.[0]?.session.id ?? "";
    expect(
      await moveForHoliday(fake, teacher, { sessionId: target, acceptClashes: false }),
    ).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await moveForHoliday(fake, staff, { sessionId: target, acceptClashes: false })).toEqual({
      ok: true,
      sessionId: target,
    });
    const moved = (await sessionsOf(classId)).find((row) => row.id === target);
    expect(moved?.startsAt.toISOString()).toBe("2027-03-24T11:30:00.000Z");
    expect(moved?.movedFrom?.toISOString()).toBe("2027-03-08T11:30:00.000Z");
    // [VI] Dời rồi thì không còn trong danh sách; dời lần nữa là "conflict".
    // [EN] Once moved it leaves the list; moving again is a "conflict".
    expect((await holidayImpacts(fake, staff))?.some((item) => item.session.id === target)).toBe(
      false,
    );
    expect(await moveForHoliday(fake, staff, { sessionId: target, acceptClashes: false })).toEqual({
      ok: false,
      reason: "conflict",
    });

    const outbox = await db.outbox.findFirstOrThrow({
      where: { aggregateId: classId, type: "session.rescheduled" },
      orderBy: { seq: "desc" },
    });
    const payload = outbox.payload as EventEnvelope<"session.rescheduled">["payload"];
    expect(payload).toMatchObject({ sessionId: target, cause: "holiday", holidayId: holidays[0] });
    const audit = await db.auditLog.findFirstOrThrow({
      where: { resourceId: target, action: "session.rescheduled" },
      orderBy: { occurredAt: "desc" },
    });
    expect(audit.actorId).toBe(staff.user.id);

    const event = envelope("session.rescheduled", payload, staff.user.id);
    await db.$transaction((tx) => notifyClassConsumer.handle(tx, event));
    await db.$transaction((tx) => notifyClassConsumer.handle(tx, event));
    const sent = await db.notification.findMany({
      where: { dedupeKey: `moved:${event.eventId}` },
      select: { userId: true, kind: true, body: true, href: true },
    });
    expect(sent.map((row) => row.userId).sort()).toEqual([studentUserId, teacher.user.id].sort());
    expect(sent.every((row) => row.kind === "SCHEDULE_CHANGED")).toBe(true);
    expect(sent[0]?.body).toContain("vì trùng ngày nghỉ");
    expect(sent[0]?.href).toBe(`/lich-hoc/${target}`);
  });

  it("tells owners and staff about a new day off, except whoever added it", async () => {
    const event = envelope(
      "holiday.confirmed",
      { holidayId: holidays[0] ?? "", startDate: "2027-03-08", endDate: "2027-03-08" },
      staff.user.id,
    );
    await db.$transaction((tx) => holidayAddedConsumer.handle(tx, event));
    const rows = await db.notification.findMany({
      where: { userId: { in: [staff.user.id, owner.user.id] }, kind: "HOLIDAY_ADDED" },
      select: { userId: true, title: true, href: true },
    });
    expect(rows.map((row) => row.userId)).toEqual([owner.user.id]);
    expect(rows[0]?.title).toBe("Ngày nghỉ mới: 08/03/2027");
    expect(rows[0]?.href).toBe("/quan-tri/ngay-nghi");
  });

  it("shifts unpaid due dates off days off, at billing and when a day off is added", async () => {
    const plan = await db.$transaction((tx) =>
      shiftPlanOffHolidays(tx, [
        { seq: 1, amountVnd: 1_000_000, dueOn: day("2027-03-08") },
        { seq: 2, amountVnd: 1_000_000, dueOn: day("2027-03-10") },
      ]),
    );
    expect(plan.map((row) => row.dueOn.toISOString().slice(0, 10))).toEqual([
      "2027-03-09",
      "2027-03-10",
    ]);

    const charge = await db.charge.create({
      data: {
        enrollmentId,
        studentId,
        classId,
        listPriceVnd: 2_000_000,
        amountVnd: 2_000_000,
        billedFrom: day("2027-03-01"),
        installments: {
          create: [
            {
              seq: 1,
              amountVnd: 1_000_000,
              dueOn: day("2027-03-22"),
              originalDueOn: day("2027-03-22"),
            },
            {
              seq: 2,
              amountVnd: 1_000_000,
              dueOn: day("2027-04-22"),
              originalDueOn: day("2027-04-22"),
            },
          ],
        },
      },
      select: { id: true },
    });
    const input = { holidayId: holidays[1] ?? "", startDate: "2027-03-22", endDate: "2027-03-22" };
    expect(
      await db.$transaction((tx) =>
        shiftDueDatesForHoliday(tx, input, { shiftDueOnHolidays: false }),
      ),
    ).toBe(0);
    await db.$transaction((tx) =>
      shiftDueDatesConsumer.handle(tx, envelope("holiday.confirmed", input, staff.user.id)),
    );
    const rows = await db.installment.findMany({
      where: { chargeId: charge.id },
      orderBy: { seq: "asc" },
      select: { id: true, dueOn: true, originalDueOn: true, extendedCount: true },
    });
    expect(rows.map((row) => row.dueOn.toISOString().slice(0, 10))).toEqual([
      "2027-03-23",
      "2027-04-22",
    ]);
    expect(rows[0]?.originalDueOn.toISOString().slice(0, 10)).toBe("2027-03-22");
    expect(rows[0]?.extendedCount).toBe(0);
    const audit = await db.auditLog.findFirst({
      where: { resourceId: rows[0]?.id ?? "", action: "installment.dueShifted" },
    });
    expect(audit?.metadata).toMatchObject({ fromDue: "2027-03-22", toDue: "2027-03-23" });
  });

  it("removes a future day off; teachers cannot", async () => {
    const id = holidays[1] ?? "";
    expect(await removeHoliday(fake, teacher, { holidayId: id })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await removeHoliday(fake, staff, { holidayId: id })).toEqual({
      ok: true,
      day: "2027-03-22",
    });
    expect(await removeHoliday(fake, staff, { holidayId: id })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});
