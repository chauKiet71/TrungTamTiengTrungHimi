/**
 * [VI] Test tích hợp nhóm chat lớp (G3-09) trên DB thật, mỗi dòng bảng vòng đời mục 5 có liên quan nhóm lớp một test:
 *      HV được thêm (vào nhóm, xem lịch sử), HV bị rút / chuyển lớp (rời nhóm cũ), lớp kết thúc (chỉ đọc), HV bảo lưu
 *      (giữ nguyên), HV nghỉ học (rời nhóm), GV nghỉ và admin gán GV mới, HV học bù / nghỉ lễ (không ảnh hưởng), chặn
 *      (vẫn thấy tin nhau trong nhóm). Thêm: chạy lại sự kiện không đổi gì, lượt đồng bộ hằng ngày tạo bù nhóm.
 * [EN] Class chat group integration tests (G3-09) on a real DB, one test per section 5 lifecycle row touching class
 *      groups: a student is added (joins, sees history), removed / transferred (leaves the old group), the class ends
 *      (read-only), a reservation (kept), a student quits (leaves), a teacher leaves and a new one is assigned, makeups /
 *      holidays (no effect), blocking (still see each other in the group). Also: replays change nothing, the daily sync
 *      creates missing groups.
 * @req 3D, 5
 */
import { hashPassword } from "@ttt/crypto";
import type { EventEnvelope, EventPayload, EventType } from "@ttt/shared/events";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { blockUser, type FriendshipsDeps } from "../friendships";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  attachmentLink,
  applyFileScan,
  CHAT_CONSUMERS,
  conversationView,
  releaseChatFile,
  sendAttachment,
  mayJoinRoom,
  sendMessage,
  syncClassGroups,
  type ChatDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY = 24 * 60 * 60 * 1000;

function envelope<T extends EventType>(type: T, payload: EventPayload<T>): EventEnvelope<T> {
  return {
    eventId: randomUUID(),
    type,
    version: 1,
    aggregateId: randomUUID(),
    occurredAt: new Date().toISOString(),
    actor: { kind: "system", id: "test" },
    correlationId: randomUUID(),
    payload,
  };
}

describe.skipIf(!hasInfra)("class chat groups (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let friends: FriendshipsDeps;
  let deps: ChatDeps;
  let owner: SessionView;
  let teacherA: SessionView;
  let teacherB: SessionView;
  let s1: SessionView;
  let s2: SessionView;
  let s3: SessionView;
  let s4: SessionView;
  let outsider: SessionView;
  const users: string[] = [];
  const classIds: string[] = [];
  let courseId = "";
  let branchId = "";
  let seq = 0;
  let classX = "";
  let classY = "";
  let groupX = "";
  let groupY = "";
  const enrollmentOf = new Map<string, string>();

  async function handle<T extends EventType>(type: T, payload: EventPayload<T>) {
    const event = envelope(type, payload);
    for (const consumer of CHAT_CONSUMERS) {
      if (consumer.type !== type) continue;
      await db.$transaction((tx) =>
        (
          consumer as unknown as { handle: (t: typeof tx, e: EventEnvelope<T>) => Promise<void> }
        ).handle(tx, event),
      );
    }
  }

  async function newUser(role: "OWNER" | "TEACHER" | "STUDENT") {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `ng${run}.${String(seq)}`,
        displayName: `Người thử nhóm ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    if (role === "TEACHER") {
      await db.teacher.create({
        data: { userId: user.id, branchId, fullName: `GV nhóm ${String(seq)}` },
      });
    }
    if (role === "STUDENT") {
      await db.student.create({
        data: {
          userId: user.id,
          code: `N${run}${String(seq)}`,
          fullName: `HV nhóm ${String(seq)}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 1)),
          status: "STUDYING",
        },
      });
    }
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newClass(name: string) {
    const now = Date.now();
    const created = await db.class.create({
      data: {
        branchId,
        courseId,
        name,
        mode: "ONLINE",
        startsOn: new Date(now - 7 * DAY),
        endsOn: new Date(now + 90 * DAY),
        minStudents: 1,
        maxStudents: 10,
        tuitionVnd: 3_000_000,
        status: "ACTIVE",
        openedOn: new Date(now - 7 * DAY),
      },
    });
    classIds.push(created.id);
    return created.id;
  }

  const teacherIdOf = async (session: SessionView) =>
    (await db.teacher.findUniqueOrThrow({ where: { userId: session.user.id } })).id;
  const studentIdOf = async (session: SessionView) =>
    (await db.student.findUniqueOrThrow({ where: { userId: session.user.id } })).id;

  async function assign(classId: string, teacher: SessionView) {
    await db.classTeacher.create({ data: { classId, teacherId: await teacherIdOf(teacher) } });
  }

  async function enrol(classId: string, student: SessionView) {
    const row = await db.enrollment.create({
      data: { classId, studentId: await studentIdOf(student), joinedOn: new Date() },
    });
    enrollmentOf.set(`${classId}:${student.user.id}`, row.id);
    return row.id;
  }

  async function liveMemberIds(conversationId: string) {
    const rows = await db.conversationMember.findMany({
      where: { conversationId, leftAt: null },
      select: { userId: true },
    });
    return new Set(rows.map((row) => row.userId));
  }

  async function groupOf(classId: string) {
    return (await db.conversation.findUniqueOrThrow({ where: { classId } })).id;
  }

  beforeAll(async () => {
    db = getDb();
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const now = () => new Date();
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(now),
      twoFactorKey: randomBytes(32),
      now,
    };
    friends = { db, transact: transactionRunner(db), now };
    deps = {
      db,
      transact: transactionRunner(db),
      now,
      chatKey: randomBytes(32),
      publish: () => Promise.resolve(),
    };
    owner = await newUser("OWNER");
    teacherA = await newUser("TEACHER");
    teacherB = await newUser("TEACHER");
    s1 = await newUser("STUDENT");
    s2 = await newUser("STUDENT");
    s3 = await newUser("STUDENT");
    s4 = await newUser("STUDENT");
    outsider = await newUser("STUDENT");
    const course = await db.course.create({
      data: {
        code: `NG${String(randomInt(1000, 9999))}`,
        name: `Khóa nhóm ${run}`,
        level: "HSK1",
        sessionCount: 24,
        sessionMinutes: 90,
        createdById: owner.user.id,
      },
    });
    courseId = course.id;
    classX = await newClass(`Lớp nhóm X ${run}`);
    classY = await newClass(`Lớp nhóm Y ${run}`);
    await assign(classX, teacherA);
    await enrol(classX, s1);
    await enrol(classX, s2);
    await assign(classY, teacherB);
    await enrol(classY, s3);
  });

  afterAll(async () => {
    const groups = await db.conversation.findMany({
      where: { classId: { in: classIds } },
      select: { id: true },
    });
    const ids = groups.map((row) => row.id);
    const messageIds = (
      await db.message.findMany({ where: { conversationId: { in: ids } }, select: { id: true } })
    ).map((row) => row.id);
    await db.scanRequest.deleteMany({
      where: { subjectType: "chatMessage", subjectId: { in: messageIds } },
    });
    await db.message.deleteMany({ where: { conversationId: { in: ids } } });
    await db.conversationMember.deleteMany({ where: { conversationId: { in: ids } } });
    await db.conversation.deleteMany({ where: { id: { in: ids } } });
    await db.userBlock.deleteMany({ where: { blockerId: { in: users } } });
    await db.enrollment.deleteMany({ where: { classId: { in: classIds } } });
    await db.classTeacher.deleteMany({ where: { classId: { in: classIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.student.deleteMany({ where: { userId: { in: users } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("a new class gets a group named after it with its current members; replays change nothing", async () => {
    await handle("class.created", { classId: classX, courseId, branchId });
    await handle("class.created", { classId: classX, courseId, branchId });
    groupX = await groupOf(classX);
    const group = await db.conversation.findUniqueOrThrow({ where: { id: groupX } });
    expect(group.kind).toBe("CLASS");
    expect(group.title).toBe(`Lớp nhóm X ${run}`);
    expect(group.readOnlyAt).toBeNull();
    expect(await liveMemberIds(groupX)).toEqual(
      new Set([teacherA.user.id, s1.user.id, s2.user.id]),
    );
    const sent = await sendMessage(deps, teacherA, groupX, "Chào cả lớp, tối nay học bài 3");
    expect(sent.ok).toBe(true);
  });

  it("row 'HV được thêm vào lớp': joins the group and sees its history", async () => {
    const enrollmentId = await enrol(classX, s4);
    const payload = {
      enrollmentId,
      classId: classX,
      studentId: await studentIdOf(s4),
      userId: s4.user.id,
      origin: "manual" as const,
      billing: "auto" as const,
    };
    await handle("enrollment.added", payload);
    await handle("enrollment.added", payload);
    const members = await db.conversationMember.count({
      where: { conversationId: groupX, userId: s4.user.id, leftAt: null },
    });
    expect(members).toBe(1);
    const view = await conversationView(deps, s4, groupX);
    expect(view?.messages.map((row) => row.text)).toContain("Chào cả lớp, tối nay học bài 3");
    expect(view?.canSend).toBe(true);
  });

  it("row 'HV bị rút khỏi lớp' / 'HV nghỉ học': leaves the group, history stays", async () => {
    await handle("enrollment.removed", {
      enrollmentId: enrollmentOf.get(`${classX}:${s4.user.id}`) ?? randomUUID(),
      classId: classX,
      studentId: await studentIdOf(s4),
      userId: s4.user.id,
      reason: "withdrawn",
    });
    expect(await conversationView(deps, s4, groupX)).toBeNull();
    expect(await mayJoinRoom(deps, s4, groupX)).toBe(false);
    expect(await sendMessage(deps, s4, groupX, "còn ai không")).toEqual({
      ok: false,
      reason: "notFound",
    });
    expect(await db.message.count({ where: { conversationId: groupX } })).toBe(1);
  });

  it("row 'HV chuyển lớp': leaves the old group and joins the new one", async () => {
    await handle("enrollment.transferred", {
      transferId: randomUUID(),
      studentId: await studentIdOf(s2),
      userId: s2.user.id,
      fromEnrollmentId: enrollmentOf.get(`${classX}:${s2.user.id}`) ?? randomUUID(),
      fromClassId: classX,
      toEnrollmentId: randomUUID(),
      toClassId: classY,
      sessionsRemaining: 10,
      toSessionsPlanned: 10,
      effectiveOn: new Date().toISOString().slice(0, 10),
    });
    groupY = await groupOf(classY);
    expect((await liveMemberIds(groupX)).has(s2.user.id)).toBe(false);
    expect(await liveMemberIds(groupY)).toEqual(
      new Set([teacherB.user.id, s3.user.id, s2.user.id]),
    );
  });

  it("row 'HV bảo lưu': membership is kept (no chat consumer for reservations)", async () => {
    const types = new Set<string>(CHAT_CONSUMERS.map((consumer) => consumer.type));
    expect(types.has("enrollment.reserved")).toBe(false);
    expect((await liveMemberIds(groupX)).has(s1.user.id)).toBe(true);
  });

  it("resuming into another class after a reservation moves the student between groups", async () => {
    await handle("enrollment.resumed", {
      reservationId: randomUUID(),
      studentId: await studentIdOf(s1),
      userId: s1.user.id,
      previousEnrollmentId: enrollmentOf.get(`${classX}:${s1.user.id}`) ?? randomUUID(),
      enrollmentId: randomUUID(),
      classId: classY,
      sessionsPlanned: 12,
    });
    expect((await liveMemberIds(groupX)).has(s1.user.id)).toBe(false);
    expect((await liveMemberIds(groupY)).has(s1.user.id)).toBe(true);
  });

  it("row 'GV nghỉ việc': the old teacher leaves, the newly assigned one joins and sees history", async () => {
    await handle("class.teacherUnassigned", {
      classId: classX,
      teacherId: await teacherIdOf(teacherA),
      userId: teacherA.user.id,
    });
    await handle("class.teacherAssigned", {
      classId: classX,
      teacherId: await teacherIdOf(teacherB),
      userId: teacherB.user.id,
    });
    const members = await liveMemberIds(groupX);
    expect(members.has(teacherA.user.id)).toBe(false);
    expect(members.has(teacherB.user.id)).toBe(true);
    const view = await conversationView(deps, teacherB, groupX);
    expect(view?.messages.map((row) => row.text)).toContain("Chào cả lớp, tối nay học bài 3");
  });

  it("row 'Chặn': blocked classmates still see each other's group messages", async () => {
    const sent = await sendMessage(deps, s3, groupY, "Mai mình mang sách nhé");
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    await blockUser(friends, s2, s3.user.id);
    const view = await conversationView(deps, s2, groupY);
    expect(view?.messages.map((row) => row.text)).toContain("Mai mình mang sách nhé");
    expect(view?.canSend).toBe(true);
  });

  it("rows 'HV học bù' and 'nghỉ lễ': no chat consumer, outsiders stay out", async () => {
    const types = new Set<string>(CHAT_CONSUMERS.map((consumer) => consumer.type));
    for (const type of ["session.cancelled", "session.rescheduled", "holiday.confirmed"]) {
      expect(types.has(type)).toBe(false);
    }
    expect(await conversationView(deps, outsider, groupX)).toBeNull();
    expect(await mayJoinRoom(deps, outsider, groupX)).toBe(false);
  });

  it("row 'Lớp kết thúc': the group becomes read-only, history readable", async () => {
    await db.class.update({
      where: { id: classX },
      data: { status: "ENDED", endedOn: new Date() },
    });
    await handle("class.ended", {
      classId: classX,
      endedOn: new Date().toISOString().slice(0, 10),
    });
    const view = await conversationView(deps, teacherB, groupX);
    expect(view?.canSend).toBe(false);
    expect(view?.blocker).toBe("readOnly");
    expect(view?.messages.length).toBe(1);
    expect(await sendMessage(deps, teacherB, groupX, "Chúc mừng cả lớp")).toEqual({
      ok: false,
      reason: "readOnly",
    });
  });

  it("anyone sends images/files; files stay hidden until scanned, hits are held for the owner (G3-13, G5-04)", async () => {
    const files = createMemoryFileStore();
    const fileDeps = { ...deps, files };
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const sent = await sendAttachment(fileDeps, teacherB, groupY, {
      fileName: "bai tap 0912345678.png",
      file: png,
      caption: "Ảnh bài tập tuần này",
    });
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    expect(sent.message.kind).toBe("IMAGE");
    expect(sent.message.file?.name).not.toContain("0912345678");
    expect(sent.message.file?.state).toBe("checking");
    const row = await db.message.findUniqueOrThrow({ where: { id: sent.message.id } });
    expect(row.flags).toContain("PHONE_MASKED");
    expect(row.fileScan).toBe("PENDING");
    expect(row.fileKey).toMatch(new RegExp(`^chat/${groupY}/`));
    expect(await db.outbox.count({ where: { type: "message.flagged", aggregateId: row.id } })).toBe(
      1,
    );
    // [VI] Yêu cầu quét giữ tên tệp gốc (bộ quét đọc cả tên). / [EN] The request keeps the original name.
    const request = await db.scanRequest.findUniqueOrThrow({
      where: { subjectType_subjectId: { subjectType: "chatMessage", subjectId: row.id } },
    });
    expect(request).toMatchObject({ fileKey: row.fileKey, contentType: "image/png" });
    expect(request.fileName).toContain("0912345678");

    // [VI] Đang quét: người gửi mở được, HV khác chưa. / [EN] Scanning: the sender opens it, other students cannot.
    expect((await attachmentLink(fileDeps, teacherB, row.id)).ok).toBe(true);
    expect(await attachmentLink(fileDeps, s3, row.id)).toEqual({ ok: false, reason: "notFound" });
    const checking = await conversationView(deps, s3, groupY);
    expect(checking?.messages.find((item) => item.id === row.id)?.file?.state).toBe("checking");

    // [VI] Quét trúng: giữ ẩn, cờ OCR_HIT, báo moderation. / [EN] Hit: held, OCR_HIT, moderation told.
    const at = new Date();
    expect(
      await db.$transaction((tx) => applyFileScan(tx, { messageId: row.id, verdict: "hit", at })),
    ).toBe(true);
    expect(
      await db.$transaction((tx) => applyFileScan(tx, { messageId: row.id, verdict: "clean", at })),
    ).toBe(false);
    const held = await db.message.findUniqueOrThrow({ where: { id: row.id } });
    expect(held.fileScan).toBe("HIT");
    expect(held.flags).toEqual(["PHONE_MASKED", "OCR_HIT"]);
    const flagged = await db.outbox.findMany({
      where: { type: "message.flagged", aggregateId: row.id },
      orderBy: { seq: "asc" },
    });
    expect(flagged).toHaveLength(2);
    expect(flagged[1]?.payload).toMatchObject({ ocrHit: true, senderUserId: teacherB.user.id });
    expect(await attachmentLink(fileDeps, s3, row.id)).toEqual({ ok: false, reason: "notFound" });
    expect((await attachmentLink(fileDeps, owner, row.id)).ok).toBe(true);

    // [VI] Chỉ Chủ TT cho hiện tệp bị giữ. / [EN] Only the owner releases a held file.
    expect(await releaseChatFile(deps, teacherB, row.id)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await releaseChatFile(deps, owner, row.id)).toEqual({ ok: true });
    expect(await releaseChatFile(deps, owner, row.id)).toEqual({ ok: false, reason: "notFound" });
    expect((await attachmentLink(fileDeps, s3, row.id)).ok).toBe(true);
    const audit = await db.auditLog.findFirst({
      where: { action: "chat.fileReleased", resourceId: row.id },
    });
    expect(audit).not.toBeNull();

    // [VI] HV cũng gửi được tệp (G5-04); quét sạch thì hiện. / [EN] Students attach too (G5-04); clean shows it.
    const pdf = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
    const doc = await sendAttachment(fileDeps, s3, groupY, { fileName: "de-cuong.pdf", file: pdf });
    if (!doc.ok) throw new Error(JSON.stringify(doc));
    expect(doc.message.kind).toBe("FILE");
    expect(await attachmentLink(fileDeps, teacherB, doc.message.id)).toEqual({
      ok: false,
      reason: "notFound",
    });
    await db.$transaction((tx) =>
      applyFileScan(tx, { messageId: doc.message.id, verdict: "clean", at }),
    );
    expect((await attachmentLink(fileDeps, teacherB, doc.message.id)).ok).toBe(true);
    expect(
      await db.outbox.count({ where: { type: "message.flagged", aggregateId: doc.message.id } }),
    ).toBe(0);

    // [VI] Quét lỗi: giữ ẩn, không tính vi phạm. / [EN] Failed scan: held, no violation.
    const broken = await sendAttachment(fileDeps, s3, groupY, { fileName: "anh.png", file: png });
    if (!broken.ok) throw new Error(JSON.stringify(broken));
    await db.$transaction((tx) =>
      applyFileScan(tx, { messageId: broken.message.id, verdict: "failed", at }),
    );
    const failed = await db.message.findUniqueOrThrow({ where: { id: broken.message.id } });
    expect(failed).toMatchObject({ fileScan: "FAILED", flags: [] });
    const view = await conversationView(deps, teacherB, groupY);
    expect(view?.canAttach).toBe(true);
    expect(view?.messages.find((item) => item.id === broken.message.id)?.file?.state).toBe("held");

    expect(
      await sendAttachment(fileDeps, teacherB, groupY, {
        fileName: "virus.exe",
        file: new Uint8Array([0x4d, 0x5a, 0, 0]),
      }),
    ).toEqual({ ok: false, reason: "file_type" });
    expect(await attachmentLink(fileDeps, outsider, sent.message.id)).toEqual({
      ok: false,
      reason: "notFound",
    });
  });

  it("the daily sync creates missing groups for live classes and locks ended ones", async () => {
    const classZ = await newClass(`Lớp nhóm Z ${run}`);
    await assign(classZ, teacherA);
    await db.class.update({ where: { id: classY }, data: { status: "CANCELLED" } });
    const result = await syncClassGroups(db, new Date(), { classIds });
    expect(result).toEqual({ created: 1, closed: 1 });
    const groupZ = await groupOf(classZ);
    expect(await liveMemberIds(groupZ)).toEqual(new Set([teacherA.user.id]));
    const y = await db.conversation.findUniqueOrThrow({ where: { id: groupY } });
    expect(y.readOnlyAt).not.toBeNull();
    const again = await syncClassGroups(db, new Date(), { classIds });
    expect(again).toEqual({ created: 0, closed: 0 });
  });
});
