/**
 * [VI] Truy vấn của module chat (G3-06..G3-13). Chỉ service và test gọi file này.
 * [EN] Queries of the chat module (G3-06..G3-13). Only services and tests call this file.
 * @req 4O, 6.5
 */
import type { ScanStatus } from "@ttt/db";
import type { ModuleDb } from "../kernel/runtime";
import type { MessageFlagId } from "./rules";

export type ChatDb = ModuleDb<"chat">;

const CONVERSATION_SELECT = {
  id: true,
  kind: true,
  userLowId: true,
  userHighId: true,
  classId: true,
  ownerUserId: true,
  title: true,
  readOnlyAt: true,
  lastMessageAt: true,
  staffReadAt: true,
  createdAt: true,
} as const;

/** [VI] Một cuộc trò chuyện theo id. / [EN] One conversation by id. */
export function findConversation(db: ChatDb, id: string) {
  return db.conversation.findUnique({ where: { id }, select: CONVERSATION_SELECT });
}

/** [VI] Cuộc trò chuyện 1-1 của một cặp đã sắp thứ tự. / [EN] The 1-1 conversation of an ordered pair. */
export function findDirect(db: ChatDb, low: string, high: string) {
  return db.conversation.findUnique({
    where: { userLowId_userHighId: { userLowId: low, userHighId: high } },
    select: CONVERSATION_SELECT,
  });
}

/** [VI] Nhóm chat của một lớp. / [EN] A class's group chat. */
export function findClassGroup(db: ChatDb, classId: string) {
  return db.conversation.findUnique({ where: { classId }, select: CONVERSATION_SELECT });
}

/** [VI] Hộp thư Trung tâm của một người. / [EN] A person's centre thread. */
export function findCenterThread(db: ChatDb, ownerUserId: string) {
  return db.conversation.findUnique({ where: { ownerUserId }, select: CONVERSATION_SELECT });
}

/** [VI] Tạo cuộc trò chuyện. / [EN] Creates a conversation. */
export function insertConversation(
  db: ChatDb,
  data: {
    kind: "DIRECT" | "CLASS" | "CENTER";
    userLowId?: string;
    userHighId?: string;
    classId?: string;
    ownerUserId?: string;
    title?: string | null;
    readOnlyAt?: Date | null;
    createdAt: Date;
  },
) {
  return db.conversation.create({ data, select: CONVERSATION_SELECT });
}

/** [VI] Cập nhật tên/chỉ đọc của nhóm lớp. / [EN] Updates a class group's title/read-only state. */
export function updateConversation(
  db: ChatDb,
  id: string,
  data: { title?: string | null; readOnlyAt?: Date | null },
) {
  return db.conversation.update({ where: { id }, data, select: { id: true } });
}

/** [VI] Ghi thời điểm tin cuối. / [EN] Records the last message time. */
export function touchConversation(db: ChatDb, id: string, at: Date) {
  return db.conversation.update({
    where: { id },
    data: { lastMessageAt: at },
    select: { id: true },
  });
}

/** [VI] Ghi lần admin đọc hộp thư Trung tâm. / [EN] Records a staff read of a centre thread. */
export function markStaffRead(db: ChatDb, id: string, at: Date) {
  return db.conversation.update({ where: { id }, data: { staffReadAt: at }, select: { id: true } });
}

/** [VI] Các hộp thư Trung tâm có tin, mới nhất trước. / [EN] Centre threads with messages, newest first. */
export function centerThreads(db: ChatDb, take: number) {
  return db.conversation.findMany({
    where: { kind: "CENTER", lastMessageAt: { not: null } },
    orderBy: { lastMessageAt: "desc" },
    take,
    select: CONVERSATION_SELECT,
  });
}

/** [VI] Mọi cuộc trò chuyện (trang Chủ TT), mới nhất trước. / [EN] All conversations (owner page), newest first. */
export function allConversations(
  db: ChatDb,
  filter: { kind: "DIRECT" | "CLASS" | "CENTER" | null; take: number; skip: number },
) {
  const where = { lastMessageAt: { not: null }, ...(filter.kind ? { kind: filter.kind } : {}) };
  return Promise.all([
    db.conversation.findMany({
      where,
      orderBy: { lastMessageAt: "desc" },
      take: filter.take,
      skip: filter.skip,
      select: CONVERSATION_SELECT,
    }),
    db.conversation.count({ where }),
  ]);
}

// ───────────── Thành viên / Members ─────────────

/** [VI] Dòng thành viên đang ở của một người. / [EN] A person's live membership row. */
export function findLiveMember(db: ChatDb, conversationId: string, userId: string) {
  return db.conversationMember.findFirst({
    where: { conversationId, userId, leftAt: null },
    select: { id: true, joinedAt: true, lastReadAt: true },
  });
}

/** [VI] Dòng thành viên gần nhất (kể cả đã rời). / [EN] The latest membership (even left). */
export function findLatestMember(db: ChatDb, conversationId: string, userId: string) {
  return db.conversationMember.findFirst({
    where: { conversationId, userId },
    orderBy: { joinedAt: "desc" },
    select: { id: true, joinedAt: true, leftAt: true, lastReadAt: true },
  });
}

/** [VI] Thành viên đang ở của một cuộc trò chuyện. / [EN] Live members of a conversation. */
export function liveMembers(db: ChatDb, conversationId: string) {
  return db.conversationMember.findMany({
    where: { conversationId, leftAt: null },
    select: { id: true, userId: true, joinedAt: true, lastReadAt: true },
  });
}

/** [VI] Các cuộc trò chuyện một người đang ở. / [EN] Conversations a person is currently in. */
export function membershipsOf(db: ChatDb, userId: string, take: number) {
  return db.conversationMember.findMany({
    where: { userId, leftAt: null },
    orderBy: { conversation: { lastMessageAt: { sort: "desc", nulls: "last" } } },
    take,
    select: {
      lastReadAt: true,
      conversation: { select: CONVERSATION_SELECT },
    },
  });
}

/** [VI] Thêm thành viên. / [EN] Adds a member. */
export function insertMember(db: ChatDb, conversationId: string, userId: string, at: Date) {
  return db.conversationMember.create({
    data: { conversationId, userId, joinedAt: at },
    select: { id: true },
  });
}

/** [VI] Cho thành viên rời (đặt leftAt). / [EN] Makes members leave (sets leftAt). */
export async function leaveMembers(
  db: ChatDb,
  conversationId: string,
  userIds: readonly string[],
  at: Date,
): Promise<number> {
  if (userIds.length === 0) return 0;
  const result = await db.conversationMember.updateMany({
    where: { conversationId, userId: { in: [...userIds] }, leftAt: null },
    data: { leftAt: at },
  });
  return result.count;
}

/** [VI] Ghi "đã xem" tới một thời điểm. / [EN] Records "seen" up to a moment. */
export async function markMemberRead(
  db: ChatDb,
  conversationId: string,
  userId: string,
  at: Date,
): Promise<number> {
  const result = await db.conversationMember.updateMany({
    where: {
      conversationId,
      userId,
      leftAt: null,
      OR: [{ lastReadAt: null }, { lastReadAt: { lt: at } }],
    },
    data: { lastReadAt: at },
  });
  return result.count;
}

// ───────────── Tin nhắn / Messages ─────────────

const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  senderId: true,
  kind: true,
  body: true,
  flags: true,
  fileKey: true,
  fileName: true,
  fileMime: true,
  fileSize: true,
  fileScan: true,
  createdAt: true,
  remaskedAt: true,
  recalledAt: true,
  recalledById: true,
  recallReason: true,
} as const;

/** [VI] Lưu một tin nhắn mới. / [EN] Stores a new message. */
export function insertMessage(
  db: ChatDb,
  data: {
    id: string;
    conversationId: string;
    senderId: string;
    kind: "TEXT" | "IMAGE" | "FILE";
    body: string;
    originalBox: string | null;
    flags: MessageFlagId[];
    fileKey?: string | null;
    fileName?: string | null;
    fileMime?: string | null;
    fileSize?: number | null;
    fileScan?: "PENDING" | null;
    createdAt: Date;
  },
) {
  return db.message.create({ data, select: MESSAGE_SELECT });
}

/**
 * [VI] Đổi trạng thái quét tệp có điều kiện (chỉ khi đang ở `from`), có thể thêm một cờ. Trả số dòng đổi (0 hoặc 1).
 * [EN] Moves a file's scan state conditionally (only from `from`), optionally adding a flag. Returns rows changed (0/1).
 */
export async function setFileScan(
  db: ChatDb,
  id: string,
  change: { from: ScanStatus[]; to: ScanStatus; flags?: MessageFlagId[] },
): Promise<number> {
  const { count } = await db.message.updateMany({
    where: { id, fileScan: { in: change.from } },
    data: { fileScan: change.to, ...(change.flags ? { flags: change.flags } : {}) },
  });
  return count;
}

/** [VI] Một tin theo id. / [EN] One message by id. */
export function findMessage(db: ChatDb, id: string) {
  return db.message.findUnique({ where: { id }, select: MESSAGE_SELECT });
}

/** [VI] Bản gốc mã hóa của một tin. / [EN] A message's sealed original. */
export function findOriginal(db: ChatDb, id: string) {
  return db.message.findUnique({
    where: { id },
    select: { id: true, conversationId: true, originalBox: true, senderId: true },
  });
}

/**
 * [VI] Một trang tin, mới nhất trước: trước mốc `before`, sau mốc `since` (không tính). / [EN] A page of messages,
 *      newest first: before `before`, after `since` (exclusive).
 */
export function messagesPage(
  db: ChatDb,
  conversationId: string,
  filter: { before: Date | null; since: Date | null; take: number },
) {
  const createdAt =
    filter.before || filter.since
      ? {
          ...(filter.before ? { lt: filter.before } : {}),
          ...(filter.since ? { gt: filter.since } : {}),
        }
      : undefined;
  return db.message.findMany({
    where: { conversationId, ...(createdAt ? { createdAt } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filter.take,
    select: MESSAGE_SELECT,
  });
}

/** [VI] Tin cuối của một cuộc trò chuyện. / [EN] A conversation's last message. */
export function lastMessage(db: ChatDb, conversationId: string) {
  return db.message.findFirst({
    where: { conversationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: MESSAGE_SELECT,
  });
}

/** [VI] Số tin chưa đọc (của người khác, sau mốc). / [EN] Unread count (others' messages after a moment). */
export function unreadCount(
  db: ChatDb,
  conversationId: string,
  filter: { after: Date | null; notSender?: string; onlySender?: string },
) {
  return db.message.count({
    where: {
      conversationId,
      recalledAt: null,
      ...(filter.after ? { createdAt: { gt: filter.after } } : {}),
      ...(filter.notSender ? { senderId: { not: filter.notSender } } : {}),
      ...(filter.onlySender ? { senderId: filter.onlySender } : {}),
    },
  });
}

/** [VI] Tin gần đây của một người trong một cuộc trò chuyện (ghép nhiều tin). / [EN] A sender's recent messages
 *      in a conversation (multi-message join). */
export function recentBySender(
  db: ChatDb,
  conversationId: string,
  senderId: string,
  since: Date,
  take: number,
) {
  return db.message.findMany({
    where: { conversationId, senderId, kind: "TEXT", recalledAt: null, createdAt: { gte: since } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: { id: true, body: true, originalBox: true, flags: true, createdAt: true },
  });
}

/** [VI] Che lại một tin (ghép nhiều tin). / [EN] Re-masks a message (multi-message join). */
export function remaskMessage(
  db: ChatDb,
  id: string,
  data: { body: string; flags: MessageFlagId[]; at: Date },
) {
  return db.message.update({
    where: { id },
    data: { body: data.body, flags: data.flags, remaskedAt: data.at },
    select: { id: true },
  });
}

/** [VI] Thu hồi một tin chưa thu hồi; trả số dòng đổi. / [EN] Recalls a not-yet-recalled message; rows changed. */
export async function recallMessage(
  db: ChatDb,
  id: string,
  data: { at: Date; byId: string; reason: string | null; flags: MessageFlagId[] },
): Promise<number> {
  const result = await db.message.updateMany({
    where: { id, recalledAt: null },
    data: {
      recalledAt: data.at,
      recalledById: data.byId,
      recallReason: data.reason,
      flags: data.flags,
    },
  });
  return result.count;
}

/** [VI] Tin bị gắn cờ, mới nhất trước. / [EN] Flagged messages, newest first. */
export function flaggedMessages(db: ChatDb, take: number, skip: number) {
  const flagged: MessageFlagId[] = ["PHONE_MASKED", "CONTACT_MASKED", "SUSPICIOUS", "OCR_HIT"];
  const held: ScanStatus[] = ["HIT", "FAILED"];
  // [VI] Tệp quét lỗi (G5-04) cũng vào đây để Chủ TT duyệt, dù không có cờ. / [EN] Files whose scan failed (G5-04)
  //      come here too for the owner's review, flag or not.
  const where = { OR: [{ flags: { hasSome: flagged } }, { fileScan: { in: held } }] };
  return Promise.all([
    db.message.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      skip,
      select: MESSAGE_SELECT,
    }),
    db.message.count({ where }),
  ]);
}

/** [VI] Các nhóm lớp chưa chỉ đọc (đồng bộ hằng ngày). / [EN] Class groups not yet read-only (daily sync). */
export function openClassGroups(db: ChatDb) {
  return db.conversation.findMany({
    where: { kind: "CLASS", readOnlyAt: null },
    select: { id: true, classId: true },
  });
}

/** [VI] Mã lớp đã có nhóm chat trong số cho trước. / [EN] Class ids that already have a group, among the given ones. */
export async function classIdsWithGroup(
  db: ChatDb,
  classIds: readonly string[],
): Promise<Set<string>> {
  if (classIds.length === 0) return new Set();
  const rows = await db.conversation.findMany({
    where: { classId: { in: [...classIds] } },
    select: { classId: true },
  });
  return new Set(rows.flatMap((row) => (row.classId ? [row.classId] : [])));
}
