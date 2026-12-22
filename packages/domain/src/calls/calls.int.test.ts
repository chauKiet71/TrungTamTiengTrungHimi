/**
 * [VI] Test tích hợp gọi video (G4-02) với Postgres thật và LiveKit giả, đồng hồ đặt theo giờ buổi học: khác ngày của
 *      buổi thì không mở được; HV không mở được; GV mở, HV trong lớp và HV học bù đúng buổi vào được, HV bảo lưu và người ngoài
 *      lớp thì không; ngày nghỉ lễ chặn trừ buổi đã dời sang; tối đa 2 lớp gọi cùng lúc, phòng trống không tính;
 *      kết thúc phát `call.ended` và ghi audit; hệ thống không tự đóng phòng khi quá giờ hay phòng trống. Trong phòng (G4-03) chỉ chủ phòng tắt mic HV, cho hoặc thu
 *      quyền chia sẻ màn hình của HV. Webhook (G4-04) ghi vào/ra không trùng và cho gợi ý điểm danh. Chat trong phòng (G4-05) che số điện thoại của GV, HV, không che admin.
 * [EN] Video call integration tests (G4-02) against a real Postgres and a fake LiveKit, with the clock set to the
 *      session: no opening on another day; students cannot open; the teacher opens, class students and the
 *      session's make-up student join, reserved students and outsiders do not; days off block unless the session was
 *      moved onto them; at most 2 classes call at once, empty rooms not counted; ending emits `call.ended` and is
 *      audited; the system never closes a room past its time or when empty. In the room (G4-03) only the host mutes students and grants or revokes their screen sharing.
 *      Webhooks (G4-04) log joins and leaves once and feed attendance hints.
 *      In-room chat (G4-05) masks teachers' and students' phone numbers, not admins'.
 * @req 4P, S, R, 5, 7, 10, 13
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { addStudent, createClass, type ClassesDeps } from "../classes";
import { createCourse } from "../courses";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  callAttendanceHints,
  callPanel,
  createMemoryCallMedia,
  endCall,
  joinCall,
  muteStudentMicrophone,
  openCall,
  receiveCallWebhook,
  sendCallChat,
  setStudentScreenShare,
  type CallsDeps,
  type MemoryCallMedia,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const MINUTE = 60_000;

describe.skipIf(!hasInfra)("calls (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let media: MemoryCallMedia;
  let clock = new Date();
  let deps: CallsDeps;
  let staff: SessionView;
  let teacher: SessionView;
  let learner: SessionView;
  let guest: SessionView;
  let reserved: SessionView;
  let outsider: SessionView;
  let branchId: string;
  let classId = "";
  let sessionId = "";
  let startsAt = new Date();
  let endsAt = new Date();
  const users: string[] = [];
  const students: string[] = [];
  const courses: string[] = [];
  const extraRooms: string[] = [];
  let seq = 0;

  async function newUser(role: "STAFF" | "TEACHER" | "STUDENT"): Promise<SessionView> {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `gv${run}.${String(seq)}`,
        displayName: `Người gọi ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newStudent(session: SessionView, status: "STUDYING" | "RESERVED") {
    seq += 1;
    const row = await db.student.create({
      data: {
        userId: session.user.id,
        code: `G${run}${String(seq)}`,
        fullName: `Học viên Gọi ${String(seq)}`,
        dateOfBirth: new Date(Date.UTC(2000, 1, 1)),
        status,
      },
    });
    students.push(row.id);
    return row.id;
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
    const classDeps: ClassesDeps = base;
    staff = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    learner = await newUser("STUDENT");
    guest = await newUser("STUDENT");
    reserved = await newUser("STUDENT");
    outsider = await newUser("STUDENT");
    const teacherId = (
      await db.teacher.create({ data: { userId: teacher.user.id, branchId, fullName: "Cô Gọi" } })
    ).id;
    const course = await createCourse(base, staff, {
      code: `gv${run}`,
      name: "Gọi video thử",
      level: "HSK1",
      sessionCount: "24",
      sessionMinutes: "90",
      tuition: "0",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    courses.push(course.courseId);
    const created = await createClass(classDeps, staff, {
      courseId: course.courseId,
      name: `Lớp Gọi ${run}`,
      mode: "ONLINE",
      room: "",
      startsOn: "2027-03-01",
      endsOn: "2027-06-30",
      minStudents: "1",
      maxStudents: "10",
      tuition: "0",
      note: "",
      slots: [{ weekday: "3", start: "18:30", duration: "90" }],
      teacherId,
      acceptClashes: true,
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    classId = created.classId;
    for (const session of [learner, reserved]) {
      const studentId = await newStudent(session, "STUDYING");
      const added = await addStudent(classDeps, staff, { classId, studentId });
      if (!added.ok) throw new Error(`add failed: ${added.reason}`);
    }
    // [VI] HV bảo lưu mà dòng ghi danh còn mở (dữ liệu lệch) vẫn không vào được.
    // [EN] A reserved student whose enrollment is still open (inconsistent data) still cannot join.
    await db.student.updateMany({
      where: { userId: reserved.user.id },
      data: { status: "RESERVED" },
    });
    await newStudent(outsider, "STUDYING");
    await db.class.update({ where: { id: classId }, data: { status: "ACTIVE" } });
    const first = await db.classSession.findFirstOrThrow({
      where: { classId },
      orderBy: { startsAt: "asc" },
    });
    sessionId = first.id;
    startsAt = first.startsAt;
    endsAt = first.endsAt;
    const guestStudent = await newStudent(guest, "STUDYING");
    await db.sessionGuest.create({
      data: { sessionId, studentId: guestStudent, refId: randomUUID() },
    });
  });

  beforeEach(() => {
    media = createMemoryCallMedia();
    clock = new Date(startsAt.getTime() - 5 * MINUTE);
    deps = { db, transact: transactionRunner(db), now: () => clock, media };
  });

  afterAll(async () => {
    if (!classId) return;
    const rooms = await db.callRoom.findMany({
      where: { OR: [{ classId }, { id: { in: extraRooms } }] },
      select: { id: true },
    });
    const roomIds = rooms.map((row) => row.id);
    await db.callParticipantLog.deleteMany({ where: { roomId: { in: roomIds } } });
    await db.callRoom.deleteMany({ where: { id: { in: roomIds } } });
    const enrollments = await db.enrollment.findMany({ where: { classId }, select: { id: true } });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [classId, ...roomIds, ...enrollments.map((row) => row.id)] } },
    });
    if (sessionId) await db.sessionGuest.deleteMany({ where: { sessionId } });
    await db.enrollment.deleteMany({ where: { classId } });
    await db.classSession.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { id: { in: courses } } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("khác ngày của buổi không mở được / refuses to open on another day", async () => {
    clock = new Date(startsAt.getTime() - 24 * 60 * MINUTE);
    expect(await openCall(deps, teacher, { sessionId })).toEqual({
      ok: false,
      reason: "too_early",
    });
    clock = new Date(endsAt.getTime() + 24 * 60 * MINUTE);
    expect(await openCall(deps, teacher, { sessionId })).toEqual({ ok: false, reason: "too_late" });
    expect(await callPanel(deps, teacher, sessionId)).toMatchObject({
      role: "host",
      canOpen: false,
      block: "too_late",
    });
    clock = new Date(startsAt.getTime() - 3 * 60 * MINUTE);
    expect(await callPanel(deps, teacher, sessionId)).toMatchObject({ canOpen: true, block: null });
  });

  it("HV không mở được, người ngoài lớp như không có buổi / students cannot open", async () => {
    expect(await openCall(deps, learner, { sessionId })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await openCall(deps, outsider, { sessionId })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await callPanel(deps, outsider, sessionId)).toBeNull();
    expect(await joinCall(deps, learner, { sessionId })).toEqual({ ok: false, reason: "not_open" });
  });

  it("GV mở, thành viên và HV học bù vào được / members and the make-up student join", async () => {
    const opened = await openCall(deps, teacher, { sessionId, ipAddress: "127.0.0.1" });
    expect(opened).toMatchObject({ ok: true, reopened: false });
    if (!opened.ok) return;
    const audit = await db.auditLog.findFirst({
      where: { action: "call.opened", resourceId: opened.roomId },
    });
    expect(audit?.actorId).toBe(teacher.user.id);

    const host = await joinCall(deps, teacher, { sessionId });
    expect(host).toMatchObject({ ok: true, ticket: { role: "host", url: "ws://media.test" } });
    const student = await joinCall(deps, learner, { sessionId });
    expect(student).toMatchObject({
      ok: true,
      ticket: { role: "student", identity: learner.user.id },
    });
    const tokens = media.calls.flatMap((call) => (call.op === "token" ? [call.request] : []));
    expect(tokens[1]?.sources).toEqual(["camera", "microphone"]);
    expect(tokens[0]?.sources).toContain("screen_share");
    expect(tokens[1]?.roomName).toBe(`buoi-${sessionId}`);

    expect(await joinCall(deps, guest, { sessionId })).toMatchObject({ ok: true });
    expect(await joinCall(deps, reserved, { sessionId })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await joinCall(deps, outsider, { sessionId })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await callPanel(deps, learner, sessionId)).toMatchObject({
      role: "student",
      canJoin: true,
      canOpen: false,
      canEnd: false,
    });
  });

  it("ngày nghỉ chặn, trừ buổi đã dời sang / days off block unless moved onto", async () => {
    const day = new Date(
      Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth(), startsAt.getUTCDate()),
    );
    const holiday = await db.holiday.create({
      data: { day, name: `Nghỉ thử ${run}`, kind: "CUSTOM", createdById: staff.user.id },
    });
    try {
      expect(await joinCall(deps, learner, { sessionId })).toEqual({
        ok: false,
        reason: "holiday",
      });
      expect(await callPanel(deps, teacher, sessionId)).toMatchObject({
        block: "holiday",
        canOpen: false,
      });
      await db.classSession.update({ where: { id: sessionId }, data: { movedFrom: startsAt } });
      expect(await joinCall(deps, learner, { sessionId })).toMatchObject({ ok: true });
    } finally {
      await db.classSession.update({ where: { id: sessionId }, data: { movedFrom: null } });
      await db.holiday.delete({ where: { id: holiday.id } });
    }
  });

  it("chủ phòng tắt mic, cho và thu quyền chia sẻ / the host mutes and grants sharing", async () => {
    const target = { sessionId, userId: guest.user.id };
    expect(await muteStudentMicrophone(deps, learner, target)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await muteStudentMicrophone(deps, outsider, target)).toEqual({
      ok: false,
      reason: "not_found",
    });
    for (const other of [staff, reserved, outsider]) {
      expect(
        await muteStudentMicrophone(deps, teacher, { sessionId, userId: other.user.id }),
      ).toEqual({ ok: false, reason: "not_student" });
    }
    const muted = await muteStudentMicrophone(deps, teacher, {
      sessionId,
      userId: learner.user.id,
      ipAddress: "127.0.0.1",
    });
    expect(muted).toEqual({ ok: true, muted: true });
    expect(media.calls).toContainEqual({
      op: "mute",
      roomName: `buoi-${sessionId}`,
      identity: learner.user.id,
    });
    const room = await db.callRoom.findUniqueOrThrow({ where: { sessionId } });
    expect(
      await db.auditLog.findFirst({ where: { action: "call.micMuted", resourceId: room.id } }),
    ).toMatchObject({ actorId: teacher.user.id });

    expect(await setStudentScreenShare(deps, learner, { ...target, allowed: true })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    const granted = await setStudentScreenShare(deps, teacher, { ...target, allowed: true });
    expect(granted).toEqual({ ok: true, screenShareUserIds: [guest.user.id] });
    expect(media.calls).toContainEqual({
      op: "sources",
      roomName: `buoi-${sessionId}`,
      identity: guest.user.id,
      sources: ["camera", "microphone", "screen_share", "screen_share_audio"],
    });
    // [VI] Vào lại vẫn giữ quyền; HV khác thì không. / [EN] A rejoin keeps the grant; other students do not get it.
    await joinCall(deps, guest, { sessionId });
    await joinCall(deps, learner, { sessionId });
    const tokens = media.calls.flatMap((call) => (call.op === "token" ? [call.request] : []));
    expect(tokens.at(-2)?.sources).toContain("screen_share");
    expect(tokens.at(-1)?.sources).toEqual(["camera", "microphone"]);
    expect(await callPanel(deps, teacher, sessionId)).toMatchObject({
      screenShareUserIds: [guest.user.id],
    });
    expect(await callPanel(deps, learner, sessionId)).toMatchObject({ screenShareUserIds: [] });

    const revoked = await setStudentScreenShare(deps, staff, { ...target, allowed: false });
    expect(revoked).toEqual({ ok: true, screenShareUserIds: [] });
    expect(media.calls.at(-1)).toMatchObject({ op: "sources", sources: ["camera", "microphone"] });
    expect(
      await db.auditLog.count({
        where: {
          action: { in: ["call.screenShareGranted", "call.screenShareRevoked"] },
          resourceId: room.id,
        },
      }),
    ).toBe(2);
  });

  it("webhook ghi vào/ra và cho gợi ý điểm danh / webhooks log presence and feed hints", async () => {
    const roomName = `buoi-${sessionId}`;
    const minutes = (n: number) => new Date(startsAt.getTime() + n * MINUTE);
    const send = (event: NonNullable<MemoryCallMedia["nextWebhook"]>) => {
      media.nextWebhook = event;
      return receiveCallWebhook(deps, { body: "{}", authorization: "ok" });
    };
    media.nextWebhook = { kind: "other", id: "x" };
    expect(await receiveCallWebhook(deps, { body: "{}", authorization: "giả" })).toEqual({
      ok: false,
      reason: "unsigned",
    });
    const joined = {
      kind: "joined" as const,
      id: `wh-${run}-a`,
      roomName,
      userId: learner.user.id,
      at: minutes(12),
    };
    expect(await send(joined)).toEqual({ ok: true, handled: "logged" });
    expect(await send(joined)).toEqual({ ok: true, handled: "duplicate" });
    expect(await send({ ...joined, id: `wh-${run}-b`, roomName: "phong-la" })).toEqual({
      ok: true,
      handled: "ignored",
    });
    expect(await send({ ...joined, id: `wh-${run}-c`, userId: "bot" })).toEqual({
      ok: true,
      handled: "ignored",
    });
    expect(await send({ ...joined, kind: "left", id: `wh-${run}-d`, at: minutes(42) })).toEqual({
      ok: true,
      handled: "logged",
    });

    const learnerStudent = await db.student.findFirstOrThrow({
      where: { userId: learner.user.id },
      select: { id: true },
    });
    const hints = await callAttendanceHints(deps, staff, sessionId);
    expect(hints?.students).toEqual([
      { studentId: learnerStudent.id, hint: "LATE", minutes: 30, firstJoinedAt: minutes(12) },
    ]);
    expect(await callAttendanceHints(deps, teacher, sessionId)).not.toBeNull();
    expect(await callAttendanceHints(deps, learner, sessionId)).toBeNull();

    // [VI] Phòng trống thì vẫn mở, kể cả sau giờ học: chỉ GV mới kết thúc.
    // [EN] An empty room stays open, even after class: only the teacher ends it.
    const after = new Date(endsAt.getTime() + MINUTE);
    expect(await send({ kind: "room_finished", id: `wh-${run}-e`, roomName, at: after })).toEqual({
      ok: true,
      handled: "ignored",
    });
    expect(await db.callRoom.findUniqueOrThrow({ where: { sessionId } })).toMatchObject({
      status: "OPEN",
      endCause: null,
    });
    await db.callParticipantLog.deleteMany({ where: { webhookId: { startsWith: `wh-${run}` } } });
  });

  it("chat trong phòng che liên lạc / in-room chat masks contacts", async () => {
    const said = "Gọi cô số 0912345678 nhé";
    const sent = await sendCallChat(deps, learner, { sessionId, text: `  ${said}  ` });
    expect(sent).toMatchObject({
      ok: true,
      masked: true,
      message: { userId: learner.user.id, host: false, text: "Gọi cô số 091********78 nhé" },
    });
    expect(media.calls.at(-1)).toMatchObject({
      op: "data",
      roomName: `buoi-${sessionId}`,
      topic: "chat",
      payload: { text: "Gọi cô số 091********78 nhé" },
    });
    expect(await sendCallChat(deps, teacher, { sessionId, text: said })).toMatchObject({
      ok: true,
      masked: true,
      message: { host: true },
    });
    // [VI] Admin không bị che (mục 6.1). / [EN] Admins are not masked (section 6.1).
    expect(await sendCallChat(deps, staff, { sessionId, text: said })).toMatchObject({
      ok: true,
      masked: false,
      message: { text: said },
    });
    expect(await sendCallChat(deps, learner, { sessionId, text: "   " })).toEqual({
      ok: false,
      reason: "empty_message",
    });
    expect(await sendCallChat(deps, learner, { sessionId, text: "a".repeat(501) })).toEqual({
      ok: false,
      reason: "message_too_long",
    });
    for (const other of [outsider, reserved]) {
      expect(await sendCallChat(deps, other, { sessionId, text: "chào" })).toEqual({
        ok: false,
        reason: "not_found",
      });
    }
    expect(media.calls.filter((call) => call.op === "data")).toHaveLength(3);
  });

  it("kết thúc phát call.ended và ghi audit / ending emits call.ended", async () => {
    expect(await endCall(deps, learner, { sessionId })).toEqual({ ok: false, reason: "forbidden" });
    const room = await db.callRoom.findUniqueOrThrow({ where: { sessionId } });
    await db.callParticipantLog.create({
      data: {
        roomId: room.id,
        userId: learner.user.id,
        event: "JOINED",
        at: startsAt,
        webhookId: `w-${run}-1`,
      },
    });
    clock = new Date(startsAt.getTime() + 30 * MINUTE);
    expect(await endCall(deps, teacher, { sessionId })).toEqual({ ok: true });
    expect(media.calls).toContainEqual({ op: "end", roomName: room.roomName });
    const events = await db.outbox.findMany({
      where: { type: "call.ended", aggregateId: room.id },
    });
    const manual = events.find((row) => (row.payload as { cause?: string }).cause === "MANUAL");
    expect(manual?.payload).toMatchObject({
      sessionId,
      classId,
      cause: "MANUAL",
      participantCount: 1,
    });
    expect(await joinCall(deps, learner, { sessionId })).toEqual({ ok: false, reason: "not_open" });
    expect(await sendCallChat(deps, learner, { sessionId, text: "chào" })).toEqual({
      ok: false,
      reason: "not_open",
    });
    expect(await endCall(deps, teacher, { sessionId })).toEqual({ ok: false, reason: "not_open" });
    // [VI] Mở lại dùng lại phòng cũ. / [EN] Reopening reuses the room.
    expect(await openCall(deps, staff, { sessionId })).toMatchObject({ ok: true, reopened: true });
  });

  it("tối đa 2 lớp gọi cùng lúc / at most 2 classes call at once", async () => {
    await endCall(deps, teacher, { sessionId });
    for (let i = 0; i < 2; i += 1) {
      const other = randomUUID();
      const row = await db.callRoom.create({
        data: {
          sessionId: other,
          classId: randomUUID(),
          roomName: `buoi-${other}`,
          opensAt: startsAt,
          closesAt: endsAt,
          openedById: staff.user.id,
          openedAt: clock,
        },
      });
      extraRooms.push(row.id);
    }
    expect(await openCall(deps, teacher, { sessionId })).toEqual({ ok: false, reason: "busy" });
    // [VI] Phòng quên kết thúc, không còn ai: không chiếm chỗ. / [EN] Forgotten, empty rooms do not take a slot.
    clock = new Date(clock.getTime() + 10 * MINUTE);
    expect(await openCall(deps, teacher, { sessionId })).toMatchObject({ ok: true });
    await endCall(deps, teacher, { sessionId });
    await db.callRoom.updateMany({
      where: { id: { in: extraRooms } },
      data: { status: "ENDED", endedAt: clock, endCause: "MANUAL" },
    });
    expect(await openCall(deps, teacher, { sessionId })).toMatchObject({ ok: true });
  });

  it("quá giờ vẫn mở cho tới khi GV kết thúc / stays open past the end until the teacher ends it", async () => {
    clock = new Date(endsAt.getTime() + 6 * 60 * MINUTE);
    expect(await callPanel(deps, teacher, sessionId)).toMatchObject({
      block: null,
      roomOpen: true,
      canEnd: true,
      overtime: true,
    });
    expect(await callPanel(deps, learner, sessionId)).toMatchObject({
      canJoin: true,
      overtime: false,
    });
    expect(await joinCall(deps, learner, { sessionId })).toMatchObject({ ok: true });
    expect(await endCall(deps, teacher, { sessionId })).toEqual({ ok: true });
    expect(await db.callRoom.findUniqueOrThrow({ where: { sessionId } })).toMatchObject({
      status: "ENDED",
      endCause: "MANUAL",
      endedById: teacher.user.id,
    });
    expect(await joinCall(deps, learner, { sessionId })).toEqual({ ok: false, reason: "too_late" });
  });
});
