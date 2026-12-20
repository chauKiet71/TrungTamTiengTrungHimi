/**
 * [VI] Test tích hợp chat (G3-07) trên DB thật: chat 1-1 chỉ mở khi là bạn, tin bị che theo mục 6.1 và bản gốc được
 *      mã hóa (mở lại được bằng khóa chat, aad = mã tin), người nhận chỉ thấy bản che còn người gửi thấy cảnh báo,
 *      admin không bị che và hiện là "Trung tâm" trong hộp thư Trung tâm, đã xem, hủy kết bạn thì chỉ còn đọc,
 *      người ngoài không xem và không vào phòng realtime được.
 * [EN] Chat integration tests (G3-07) on a real DB: 1-1 chats open only between friends, messages are masked per 6.1
 *      and the original is sealed (opens with the chat key, aad = message id), the recipient sees only the masked
 *      text while the sender gets a warning, admins are not masked and show as "Trung tâm" in centre threads, seen
 *      marks, unfriending makes the chat read-only, outsiders can neither view nor join the realtime room.
 * @req 4O, 6.1, 6.5
 */
import { hashPassword, openSecret } from "@ttt/crypto";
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
import {
  answerFriendRequest,
  sendFriendRequest,
  unfriend,
  type FriendshipsDeps,
} from "../friendships";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { liftChatSuspension, recordFlag, suspendChat, type ModerationDeps } from "../moderation";
import {
  CENTER_TITLE,
  chatSeenSince,
  conversationList,
  conversationView,
  ensureClassGroup,
  flaggedOverview,
  markRead,
  mayJoinRoom,
  openCenter,
  openDirect,
  oversightConversation,
  recallMessage,
  RECALLED_TEXT,
  sendMessage,
  unreadTotal,
  viewOriginal,
  type ChatDeps,
  type ChatSignal,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!hasInfra)("chat (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let friends: FriendshipsDeps;
  let deps: ChatDeps;
  let owner: SessionView;
  let teacher: SessionView;
  let alice: SessionView;
  let bob: SessionView;
  let stranger: SessionView;
  const signals: ChatSignal[] = [];
  const users: string[] = [];
  const classIds: string[] = [];
  const conversations: string[] = [];
  let courseId = "";
  let seq = 0;
  let directId = "";

  async function newUser(role: "OWNER" | "TEACHER" | "STUDENT") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `ct${run}.${String(seq)}`,
        displayName: `Người thử chat ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    if (role === "TEACHER") {
      await db.teacher.create({
        data: { userId: user.id, branchId, fullName: `GV chat ${String(seq)}` },
      });
    }
    if (role === "STUDENT") {
      await db.student.create({
        data: {
          userId: user.id,
          code: `C${run}${String(seq)}`,
          fullName: `HV chat ${String(seq)}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 1)),
          status: "STUDYING",
        },
      });
    }
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  beforeAll(async () => {
    db = getDb();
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
      publish: (signal) => {
        signals.push(signal);
        return Promise.resolve();
      },
    };
    owner = await newUser("OWNER");
    teacher = await newUser("TEACHER");
    alice = await newUser("STUDENT");
    bob = await newUser("STUDENT");
    stranger = await newUser("STUDENT");
    const course = await db.course.create({
      data: {
        code: `CT${String(randomInt(1000, 9999))}`,
        name: `Khóa chat ${run}`,
        level: "HSK1",
        sessionCount: 24,
        sessionMinutes: 90,
        createdById: owner.user.id,
      },
    });
    courseId = course.id;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const start = Date.now();
    const created = await db.class.create({
      data: {
        branchId,
        courseId,
        name: `Lớp chat ${run}`,
        mode: "ONLINE",
        startsOn: new Date(start - 7 * DAY),
        endsOn: new Date(start + 90 * DAY),
        minStudents: 1,
        maxStudents: 10,
        tuitionVnd: 3_000_000,
        status: "ACTIVE",
        openedOn: new Date(start - 7 * DAY),
      },
    });
    classIds.push(created.id);
    const teacherId = (await db.teacher.findUniqueOrThrow({ where: { userId: teacher.user.id } }))
      .id;
    await db.classTeacher.create({ data: { classId: created.id, teacherId } });
    for (const student of [alice, bob]) {
      const studentId = (await db.student.findUniqueOrThrow({ where: { userId: student.user.id } }))
        .id;
      await db.enrollment.create({
        data: { classId: created.id, studentId, joinedOn: new Date(start - 7 * DAY) },
      });
    }
  });

  afterAll(async () => {
    const owned = await db.conversation.findMany({
      where: {
        OR: [
          { userLowId: { in: users } },
          { ownerUserId: { in: users } },
          { id: { in: conversations } },
          { classId: { in: classIds } },
        ],
      },
      select: { id: true },
    });
    const ids = owned.map((row) => row.id);
    await db.message.deleteMany({ where: { conversationId: { in: ids } } });
    await db.conversationMember.deleteMany({ where: { conversationId: { in: ids } } });
    await db.conversation.deleteMany({ where: { id: { in: ids } } });
    await db.friendRequest.deleteMany({ where: { fromUserId: { in: users } } });
    await db.friendship.deleteMany({ where: { userLowId: { in: users } } });
    await db.chatViolation.deleteMany({ where: { userId: { in: users } } });
    await db.chatSuspension.deleteMany({ where: { userId: { in: users } } });
    await db.notification.deleteMany({ where: { userId: { in: users } } });
    await db.pushDelivery.deleteMany({ where: { userId: { in: users } } });
    await db.enrollment.deleteMany({ where: { classId: { in: classIds } } });
    await db.classTeacher.deleteMany({ where: { classId: { in: classIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.student.deleteMany({ where: { userId: { in: users } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("opens a 1-1 chat only between friends", async () => {
    expect(await openDirect(deps, alice, bob.user.id)).toEqual({
      ok: false,
      reason: "notFriends",
    });
    const request = await sendFriendRequest(friends, alice, bob.user.id);
    if (!request.ok) throw new Error(JSON.stringify(request));
    await answerFriendRequest(friends, bob, request.requestId, true);
    const opened = await openDirect(deps, alice, bob.user.id);
    if (!opened.ok) throw new Error(JSON.stringify(opened));
    directId = opened.conversationId;
    conversations.push(directId);
    expect(await openDirect(deps, bob, alice.user.id)).toEqual({
      ok: true,
      conversationId: directId,
    });
  });

  it("masks contacts, seals the original and warns only the sender", async () => {
    const sent = await sendMessage(deps, alice, directId, "Gọi mình số 0912345678 nhé");
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    expect(sent.message.text).not.toContain("0912345678");
    expect(sent.message.maskedWarning).toBe(true);
    expect(signals).toContainEqual({
      type: "message",
      conversationId: directId,
      messageId: sent.message.id,
    });

    const row = await db.message.findUniqueOrThrow({ where: { id: sent.message.id } });
    expect(row.body).not.toContain("0912345678");
    expect(row.flags).toContain("PHONE_MASKED");
    const box = row.originalBox ?? "";
    expect(box).not.toContain("0912345678");
    expect(openSecret(box, deps.chatKey, row.id)).toBe("Gọi mình số 0912345678 nhé");
    expect(() => openSecret(box, deps.chatKey, "other-id")).toThrow();

    const seenByBob = await conversationView(deps, bob, directId);
    const last = seenByBob?.messages.at(-1);
    expect(last?.text).toBe(sent.message.text);
    expect(last?.maskedWarning).toBe(false);
    expect(last?.mine).toBe(false);
    expect(seenByBob?.canSend).toBe(true);
  });

  it("counts unread and marks seen", async () => {
    expect(await unreadTotal(deps, bob)).toBeGreaterThanOrEqual(1);
    expect(await markRead(deps, bob, directId)).toBe(true);
    expect(await unreadTotal(deps, bob)).toBe(0);
    const view = await conversationView(deps, alice, directId);
    expect(view?.seenUpTo).not.toBeNull();
    expect(signals.some((item) => item.type === "read" && item.userId === bob.user.id)).toBe(true);
  });

  it("queues a push with the sender name only, skipped once seen (G4-06)", async () => {
    const keys = {
      p256dh:
        "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
      auth: "tBHItJI5svbpez7KI4CCXg",
    };
    for (const who of [bob, teacher]) {
      await db.pushSubscription.create({
        data: {
          userId: who.user.id,
          endpoint: `https://push.example/${run}/${who.user.id}`,
          ...keys,
        },
      });
    }
    const sent = await sendMessage(deps, alice, directId, "Mai học phòng 205 nhé");
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    const queued = await db.pushDelivery.findMany({ where: { conversationId: directId } });
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      userId: bob.user.id,
      kind: "CHAT_MESSAGE",
      href: `/tin-nhan/${directId}`,
      senderName: alice.user.displayName,
    });
    expect(JSON.stringify(queued)).not.toContain("205");
    const at = queued[0]?.createdAt ?? new Date();
    expect(await chatSeenSince(db, bob.user.id, directId, at)).toBe(false);
    await markRead(deps, bob, directId);
    expect(await chatSeenSince(db, bob.user.id, directId, at)).toBe(true);

    // [VI] Admin trả lời hộp thư Trung tâm: push hiện "Trung tâm". / [EN] Staff replies show as the centre.
    const centre = await openCenter(deps, teacher);
    if (!centre.ok) throw new Error(JSON.stringify(centre));
    await sendMessage(deps, owner, centre.conversationId, "Trung tâm đã nhận");
    const reply = await db.pushDelivery.findFirstOrThrow({
      where: { conversationId: centre.conversationId },
      orderBy: { createdAt: "desc" },
    });
    expect(reply).toMatchObject({ userId: teacher.user.id, senderName: CENTER_TITLE });
  });

  it("re-masks a phone split over several messages and pushes updates (G3-08)", async () => {
    const harmless = await sendMessage(deps, alice, directId, "Mai học phòng 205 lúc 19h");
    if (!harmless.ok) throw new Error(JSON.stringify(harmless));
    expect(harmless.message.maskedWarning).toBe(false);

    const parts: string[] = [];
    for (const piece of ["số mình 0912", "345", "678 nha"]) {
      const sent = await sendMessage(deps, alice, directId, piece);
      if (!sent.ok) throw new Error(JSON.stringify(sent));
      parts.push(sent.message.id);
    }
    const rows = await db.message.findMany({
      where: { id: { in: parts } },
      orderBy: { createdAt: "asc" },
    });
    const joined = rows.map((row) => row.body).join("");
    expect(joined).not.toMatch(/0912\D*345\D*678/);
    expect(rows.filter((row) => row.flags.includes("PHONE_MASKED")).length).toBeGreaterThanOrEqual(
      2,
    );
    expect(rows.some((row) => row.remaskedAt !== null)).toBe(true);
    const updates = signals.filter((item) => item.type === "update").map((item) => item.messageId);
    expect(updates.length).toBeGreaterThanOrEqual(1);
    for (const messageId of updates) expect(parts).toContain(messageId);

    const untouched = await db.message.findUniqueOrThrow({ where: { id: harmless.message.id } });
    expect(untouched.body).toBe("Mai học phòng 205 lúc 19h");
    expect(untouched.remaskedAt).toBeNull();
    const view = await conversationView(deps, bob, directId);
    expect(view?.messages.map((item) => item.text).join("")).not.toMatch(/0912\D*345\D*678/);
  });

  it("keeps outsiders out of views, sending and rooms", async () => {
    expect(await conversationView(deps, stranger, directId)).toBeNull();
    expect(await mayJoinRoom(deps, stranger, directId)).toBe(false);
    expect(await mayJoinRoom(deps, alice, directId)).toBe(true);
    expect(await sendMessage(deps, stranger, directId, "xin chào")).toEqual({
      ok: false,
      reason: "notFound",
    });
    expect(await sendMessage(deps, alice, directId, "   ")).toEqual({
      ok: false,
      reason: "empty",
    });
  });

  it("becomes read-only after unfriending, history kept", async () => {
    await unfriend(friends, bob, alice.user.id);
    const view = await conversationView(deps, alice, directId);
    expect(view?.canSend).toBe(false);
    expect(view?.blocker).toBe("notFriends");
    expect(view?.messages.length).toBeGreaterThanOrEqual(1);
    expect(await sendMessage(deps, alice, directId, "còn đó không")).toEqual({
      ok: false,
      reason: "notFriends",
    });
  });

  it("centre thread: admins reply unmasked and appear as the centre", async () => {
    expect(await openCenter(deps, owner)).toEqual({ ok: false, reason: "notPermitted" });
    const opened = await openCenter(deps, teacher);
    if (!opened.ok) throw new Error(JSON.stringify(opened));
    conversations.push(opened.conversationId);
    const asked = await sendMessage(
      deps,
      teacher,
      opened.conversationId,
      "Em xin nghỉ buổi tối nay",
    );
    expect(asked.ok).toBe(true);

    const inbox = await conversationList(deps, owner);
    expect(inbox.some((row) => row.id === opened.conversationId)).toBe(true);
    const reply = await sendMessage(deps, owner, opened.conversationId, "Gọi 0912345678 nhé");
    if (!reply.ok) throw new Error(JSON.stringify(reply));
    expect(reply.message.text).toBe("Gọi 0912345678 nhé");

    const seen = await conversationView(deps, teacher, opened.conversationId);
    const last = seen?.messages.at(-1);
    expect(last?.senderName).toBe(CENTER_TITLE);
    expect(last?.text).toBe("Gọi 0912345678 nhé");
    expect(seen?.seenUpTo).not.toBeNull();
    const staffView = await conversationView(deps, owner, opened.conversationId);
    expect(staffView?.role).toBe("staff");
    expect(staffView?.messages.at(-1)?.senderName).not.toBe(CENTER_TITLE);
  });

  it("recalls: own within 24 hours, never someone else's, original kept (G3-10)", async () => {
    const opened = await openCenter(deps, teacher);
    if (!opened.ok) throw new Error(JSON.stringify(opened));
    const sent = await sendMessage(deps, teacher, opened.conversationId, "Nhầm lớp, em xin lỗi");
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    expect(await recallMessage(deps, alice, sent.message.id)).toEqual({
      ok: false,
      reason: "notPermitted",
    });
    expect(await recallMessage(deps, teacher, sent.message.id)).toEqual({ ok: true });
    expect(await recallMessage(deps, teacher, sent.message.id)).toEqual({
      ok: false,
      reason: "alreadyRecalled",
    });
    expect(signals).toContainEqual({
      type: "update",
      conversationId: opened.conversationId,
      messageId: sent.message.id,
    });
    const staffView = await conversationView(deps, owner, opened.conversationId);
    const shown = staffView?.messages.find((row) => row.id === sent.message.id);
    expect(shown?.text).toBe(RECALLED_TEXT);
    expect(shown?.recalled).toBe(true);
    const row = await db.message.findUniqueOrThrow({ where: { id: sent.message.id } });
    expect(row.flags).toContain("RECALLED");
    expect(row.recallReason).toBeNull();
    expect(openSecret(row.originalBox ?? "", deps.chatKey, row.id)).toBe("Nhầm lớp, em xin lỗi");

    const old = await sendMessage(deps, teacher, opened.conversationId, "Tin cũ hôm qua");
    if (!old.ok) throw new Error(JSON.stringify(old));
    await db.message.update({
      where: { id: old.message.id },
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    expect(await recallMessage(deps, teacher, old.message.id)).toEqual({
      ok: false,
      reason: "tooLate",
    });
  });

  it("the owner recalls any message with a reason, audited (G3-10)", async () => {
    const page = await db.message.findFirstOrThrow({
      where: { conversationId: directId, senderId: alice.user.id, recalledAt: null },
    });
    expect(await recallMessage(deps, owner, page.id)).toEqual({
      ok: false,
      reason: "reasonRequired",
    });
    expect(await recallMessage(deps, owner, page.id, "ngắn")).toEqual({
      ok: false,
      reason: "reasonRequired",
    });
    expect(await recallMessage(deps, owner, page.id, "Tin có nội dung không phù hợp")).toEqual({
      ok: true,
    });
    const row = await db.message.findUniqueOrThrow({ where: { id: page.id } });
    expect(row.recallReason).toBe("Tin có nội dung không phù hợp");
    expect(row.recalledById).toBe(owner.user.id);
    const audit = await db.auditLog.findFirst({
      where: { action: "message.recalled", resourceId: page.id },
    });
    expect(audit?.actorId).toBe(owner.user.id);
    const bobView = await conversationView(deps, bob, directId);
    expect(bobView?.messages.find((item) => item.id === page.id)?.text).toBe(RECALLED_TEXT);
  });

  it("masks contacts in names shown to teachers/students, not to admins (G3-11, evasion 21)", async () => {
    await db.user.update({
      where: { id: bob.user.id },
      data: { displayName: `Lan 0912345678 ${run}` },
    });
    const view = await conversationView(deps, alice, directId);
    expect(view?.title).toContain("091********78");
    expect(view?.title).not.toContain("0912345678");
    const list = await conversationList(deps, alice);
    expect(list.find((row) => row.id === directId)?.title).toContain("091********78");

    await db.user.update({
      where: { id: teacher.user.id },
      data: { displayName: `Cô Mai 0987654321 ${run}` },
    });
    const inbox = await conversationList(deps, owner);
    expect(inbox.some((row) => row.title.includes("0987654321"))).toBe(true);
  });

  it("emits message.flagged with boolean flags only for flagged messages (G3-12)", async () => {
    const flagged = await db.message.findFirstOrThrow({
      where: { conversationId: directId, flags: { has: "PHONE_MASKED" } },
      orderBy: { createdAt: "asc" },
    });
    const event = await db.outbox.findFirstOrThrow({
      where: { type: "message.flagged", aggregateId: flagged.id },
    });
    expect(event.payload).toMatchObject({
      messageId: flagged.id,
      senderUserId: alice.user.id,
      phoneMasked: true,
    });
    expect(JSON.stringify(event.payload)).not.toContain("0912");
    const clean = await db.message.findFirstOrThrow({
      where: { conversationId: directId, flags: { isEmpty: true } },
    });
    expect(
      await db.outbox.count({ where: { type: "message.flagged", aggregateId: clean.id } }),
    ).toBe(0);
  });

  it("alerts the owners once at 3 violations in 7 days; SUSPICIOUS alone does not count (G3-12)", async () => {
    const at = new Date();
    const flag = (extra: Partial<Parameters<typeof recordFlag>[1]> = {}) =>
      recordFlag(db, {
        messageId: randomUUID(),
        senderUserId: stranger.user.id,
        flaggedAt: at,
        phoneMasked: true,
        contactMasked: false,
        suspicious: false,
        ocrHit: false,
        ...extra,
      });
    expect(await flag({ phoneMasked: false, suspicious: true })).toBe(false);
    expect(await flag()).toBe(false);
    expect(await flag({ phoneMasked: false, contactMasked: true })).toBe(false);
    expect(await flag()).toBe(true);
    expect(await flag()).toBe(false);
    const alerts = await db.notification.count({
      where: {
        userId: owner.user.id,
        dedupeKey: { startsWith: `chat-violation:${stranger.user.id}:` },
      },
    });
    expect(alerts).toBe(1);
    expect(await db.chatViolation.count({ where: { userId: stranger.user.id } })).toBe(4);
  });

  it("the owner suspends chat (audited, reason required); groups and 1-1 stop, the centre inbox stays (G3-12)", async () => {
    const moderation: ModerationDeps = {
      db,
      transact: transactionRunner(db),
      now: () => new Date(),
    };
    const group = await ensureClassGroup(db, classIds[0] ?? "", new Date());
    conversations.push(group.id);
    expect((await sendMessage(deps, bob, group.id, "Chào cả lớp")).ok).toBe(true);

    expect(
      await suspendChat(moderation, teacher, bob.user.id, { days: 1, reason: "Gửi SĐT" }),
    ).toEqual({
      ok: false,
      reason: "notPermitted",
    });
    expect(
      await suspendChat(moderation, owner, owner.user.id, { days: 1, reason: "Thử khóa" }),
    ).toEqual({
      ok: false,
      reason: "isAdmin",
    });
    expect(await suspendChat(moderation, owner, bob.user.id, { days: 1, reason: "" })).toEqual({
      ok: false,
      reason: "reasonRequired",
    });
    const done = await suspendChat(moderation, owner, bob.user.id, {
      days: 1,
      reason: "Gửi số điện thoại nhiều lần",
    });
    expect(done.ok).toBe(true);
    expect(
      await db.auditLog.count({ where: { action: "chat.suspended", actorId: owner.user.id } }),
    ).toBeGreaterThanOrEqual(1);
    expect(
      await db.notification.count({
        where: { userId: bob.user.id, title: "Chat của bạn bị tạm khóa" },
      }),
    ).toBe(1);

    const view = await conversationView(deps, bob, group.id);
    expect(view?.canSend).toBe(false);
    expect(view?.blocker).toBe("suspended");
    expect(await sendMessage(deps, bob, group.id, "Mình nhắn tiếp")).toEqual({
      ok: false,
      reason: "suspended",
    });
    const centre = await openCenter(deps, bob);
    if (!centre.ok) throw new Error(JSON.stringify(centre));
    expect((await sendMessage(deps, bob, centre.conversationId, "Em xin mở lại chat")).ok).toBe(
      true,
    );

    expect(await liftChatSuspension(moderation, owner, bob.user.id)).toMatchObject({ ok: true });
    expect((await sendMessage(deps, bob, group.id, "Cảm ơn trung tâm")).ok).toBe(true);
  });

  it("only the owner reviews flagged messages, reads chats and views originals, each audited (G3-12)", async () => {
    expect(await flaggedOverview(deps, teacher, 1)).toBeNull();
    expect(await oversightConversation(deps, teacher, directId)).toBeNull();
    const flagged = await db.message.findFirstOrThrow({
      where: { conversationId: directId, flags: { has: "PHONE_MASKED" } },
      orderBy: { createdAt: "asc" },
    });
    expect(await viewOriginal(deps, teacher, flagged.id)).toEqual({
      ok: false,
      reason: "notPermitted",
    });

    const before = await db.auditLog.count({ where: { actorId: owner.user.id } });
    const page = await flaggedOverview(deps, owner, 1);
    expect(page?.rows.some((row) => row.id === flagged.id)).toBe(true);
    const read = await oversightConversation(deps, owner, directId);
    expect(read?.title).toContain("↔");
    expect(read?.messages.some((row) => row.id === flagged.id)).toBe(true);
    const original = await viewOriginal(deps, owner, flagged.id);
    expect(original).toEqual({ ok: true, text: "Gọi mình số 0912345678 nhé" });
    const actions = await db.auditLog.findMany({
      where: { actorId: owner.user.id },
      orderBy: { occurredAt: "desc" },
      take: 3,
      select: { action: true, metadata: true },
    });
    expect(actions.map((row) => row.action).sort()).toEqual([
      "chat.flaggedViewed",
      "chat.read",
      "message.originalViewed",
    ]);
    expect(JSON.stringify(actions)).not.toContain("0912345678");
    expect(await db.auditLog.count({ where: { actorId: owner.user.id } })).toBe(before + 3);
  });
});
