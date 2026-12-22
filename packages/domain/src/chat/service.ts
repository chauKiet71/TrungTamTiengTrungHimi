/**
 * [VI] Chat (mục 4O, 6.5, G3-07): danh sách cuộc trò chuyện, mở chat 1-1 với bạn bè và hộp thư Trung tâm, xem tin, gửi
 *      tin văn bản, đánh dấu đã xem.
 *      - Gửi: kiểm quyền (1-1 phải đang là bạn, không chặn, không giới hạn tuổi, bên kia còn hoạt động; nhóm lớp phải là
 *        thành viên và nhóm chưa chỉ đọc; Trung tâm: chủ hộp thư hoặc admin), che liên lạc bằng contact-guard (admin không
 *        bị che), mã hóa bản gốc bằng khóa chat (aad là id tin), lưu, rồi báo app realtime qua `publish` (chỉ mã, không
 *        nội dung).
 *      - Người nhận chỉ thấy bản đã che; người gửi thấy cảnh báo khi tin bị che. Tin thu hồi hiện câu thu hồi.
 *      - Trong hộp thư Trung tâm, HV/GV thấy tin của admin dưới tên "Trung tâm".
 *      - G4-06: mỗi tin mới xếp push "Bạn có tin nhắn mới từ [tên]" (tên đã che) cho người nhận đã bật push; worker bỏ
 *        push khi người nhận đã xem (`chatSeenSince`).
 * [EN] Chat (section 4O, 6.5, G3-07): conversation list, opening 1-1 chats with friends and the centre inbox, reading,
 *      sending text and marking as seen.
 *      - Sending checks access (1-1 needs a live friendship, no block, no age restriction, an active other side; class
 *        groups need membership and a writable group; centre threads: the owner or admins), masks contacts with
 *        contact-guard (admins are not masked), seals the original with the chat key (aad = message id), stores it and
 *        nudges the realtime app through `publish` (ids only, never content).
 *      - Recipients only see the masked text; senders see a warning when masked. Recalled messages show the recall text.
 *      - In centre threads, students and teachers see admin messages as "Trung tâm".
 *      - G4-06: each new message queues "Bạn có tin nhắn mới từ [name]" (masked name) for subscribed recipients; the
 *        worker skips it once the recipient has seen it (`chatSeenSince`).
 * @req 4O, 6.5, 5
 */
import { guardText, maskProfileText } from "@ttt/contact-guard";
import { sealSecret } from "@ttt/crypto";
import { can } from "@ttt/policy";
import { accountSummaries, toActor, userDisplayNames, type SessionView } from "../accounts";
import { directPairState, orderedPair } from "../friendships";
import { emitEvent, uuidv7 } from "../kernel/events";
import { queueChatPush } from "../notifications";
import { chatSuspensionOf } from "../moderation";
import type { DbClient, Transact, TxClient } from "../kernel/runtime";
import { joinSplitContacts } from "./join-service";
import * as repo from "./repo";
import {
  CENTER_TITLE,
  CHAT_LIMITS,
  directBlocker,
  ownRecallOpen,
  parseMessageBody,
  previewOf,
  RECALLED_TEXT,
  wasMasked,
  type ConversationKindId,
  type MessageFlagId,
  type SendBlocker,
} from "./rules";

/** [VI] Tín hiệu cho app realtime: chỉ mã, không nội dung. / [EN] Signal for the realtime app: ids only, no content. */
export interface ChatSignal {
  type: "message" | "update" | "read";
  conversationId: string;
  messageId?: string;
  userId?: string;
}

/** [VI] Hàm báo tín hiệu (Redis pub/sub ở app thật, rỗng ở test). / [EN] Signal publisher (Redis pub/sub or a no-op). */
export type ChatPublisher = (signal: ChatSignal) => Promise<void>;

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface ChatDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
  /** [VI] Khóa chat 32 byte (G3-04). / [EN] The 32-byte chat key (G3-04). */
  chatKey: Buffer;
  publish: ChatPublisher;
}

/** [VI] Dữ liệu cuộc trò chuyện. / [EN] Conversation row. */
export type ConversationRow = NonNullable<Awaited<ReturnType<typeof repo.findConversation>>>;
/** [VI] Dữ liệu tin. / [EN] Message row. */
export type MessageRow = NonNullable<Awaited<ReturnType<typeof repo.findMessage>>>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [VI] Mã có đúng dạng uuid. / [EN] Whether an id is a well-formed uuid.
 * @req 4O
 */
export function isChatId(id: string): boolean {
  return UUID_RE.test(id);
}

/**
 * [VI] Phiên là admin (Chủ TT hoặc Giáo vụ). / [EN] Whether the session is an admin (owner or staff).
 * @req 4O
 */
export function isAdminSession(session: SessionView): boolean {
  return session.user.roles.includes("OWNER") || session.user.roles.includes("STAFF");
}

/**
 * [VI] Xếp push cho tin mới (trong transaction gửi tin): người nhận là thành viên khác đang ở; admin trả lời hộp thư
 *      Trung tâm hiện tên "Trung tâm", người khác hiện tên đã che liên lạc (G4-06).
 * [EN] Queues pushes for a new message (inside the send transaction): other live members; staff replying in a centre
 *      thread show as "Trung tâm", everyone else by their masked name (G4-06).
 * @req 4O, 6.1
 */
export async function queueMessagePush(
  tx: TxClient,
  conversation: ConversationRow,
  session: SessionView,
  role: ViewerRole,
): Promise<void> {
  const members = await repo.liveMembers(tx, conversation.id);
  const recipientIds = members.map((m) => m.userId).filter((id) => id !== session.user.id);
  if (recipientIds.length === 0) return;
  const senderName =
    conversation.kind === "CENTER" && role === "staff"
      ? CENTER_TITLE
      : maskProfileText(session.user.displayName);
  await queueChatPush(tx, { conversationId: conversation.id, recipientIds, senderName });
}

/**
 * [VI] Người nhận đã xem cuộc trò chuyện từ thời điểm đó chưa (hoặc đã rời nhóm). Worker dùng để bỏ push thừa.
 * [EN] Whether the recipient has seen the conversation since then (or left it). The worker uses it to skip pushes.
 * @req 4O
 */
export async function chatSeenSince(
  db: DbClient,
  userId: string,
  conversationId: string,
  since: Date,
): Promise<boolean> {
  const member = await repo.findLiveMember(db, conversationId, userId);
  return !member || (member.lastReadAt !== null && member.lastReadAt >= since);
}

/** [VI] Báo tín hiệu, lỗi thì bỏ qua (realtime là phần thêm). / [EN] Publishes, ignoring failures (best effort). */
export async function signal(deps: ChatDeps, value: ChatSignal): Promise<void> {
  try {
    await deps.publish(value);
  } catch {
    // [VI] Mất tín hiệu chỉ làm chậm cập nhật; trang tự tải lại. / [EN] A lost nudge only delays updates.
  }
}

// ───────────── Quyền xem / Access ─────────────

/** [VI] Người xem đứng ở vai nào trong cuộc trò chuyện. / [EN] How the viewer relates to a conversation. */
export type ViewerRole = "member" | "staff";

/**
 * [VI] Vai của người xem: thành viên (1-1 của mình, nhóm đang ở, hộp thư của mình) hoặc admin (hộp thư Trung tâm);
 *      không liên quan thì null. Chủ TT đọc chat người khác đi đường riêng có audit (G3-12).
 * [EN] The viewer's role: member (own 1-1, current group, own centre thread) or staff (centre threads); null when
 *      unrelated. The owner reading others' chats takes a separate audited path (G3-12).
 * @req 4O, 5
 */
export async function viewerRole(
  db: DbClient | TxClient,
  session: SessionView,
  conversation: ConversationRow,
  now: Date,
): Promise<ViewerRole | null> {
  const me = session.user.id;
  if (conversation.kind === "DIRECT") {
    return conversation.userLowId === me || conversation.userHighId === me ? "member" : null;
  }
  if (conversation.kind === "CENTER") {
    if (conversation.ownerUserId === me) return "member";
    return can(toActor(session, now), "centerInbox.reply").allowed ? "staff" : null;
  }
  return (await repo.findLiveMember(db, conversation.id, me)) ? "member" : null;
}

/** [VI] Có gửi được không, vì sao. / [EN] Whether sending is possible, and why not. */
export interface SendState {
  canSend: boolean;
  blocker: SendBlocker | null;
}

const otherOf = (conversation: ConversationRow, me: string): string | null =>
  conversation.kind === "DIRECT"
    ? conversation.userLowId === me
      ? conversation.userHighId
      : conversation.userLowId
    : null;

/**
 * [VI] Người xem gửi được tin vào cuộc trò chuyện này không (đã biết vai). Chỉ đọc khi: nhóm lớp đã kết thúc, 1-1 hết
 *      là bạn / bị chặn / giới hạn tuổi / bên kia bị vô hiệu, hộp thư Trung tâm mà chủ hộp thư bị vô hiệu.
 * [EN] Whether the viewer may post here (role known). Read-only when: the class group ended, the 1-1 friendship ended /
 *      a block / an age restriction / the other side deactivated, or a centre thread whose owner is deactivated.
 * @req 4N, 4O, 5
 */
export async function sendState(
  db: DbClient | TxClient,
  session: SessionView,
  conversation: ConversationRow,
  role: ViewerRole,
  now: Date,
): Promise<SendState> {
  const blocked = (blocker: SendBlocker): SendState => ({ canSend: false, blocker });
  const actor = toActor(session, now);
  // [VI] Bị tạm khóa chat (G3-12) thì không gửi 1-1 / nhóm lớp được, vẫn nhắn hộp thư Trung tâm để khiếu nại.
  // [EN] A chat suspension (G3-12) blocks 1-1 and class groups; the centre inbox stays open for appeals.
  const suspended = async () =>
    !isAdminSession(session) && (await chatSuspensionOf(db, session.user.id, now)) !== null;
  if (conversation.kind === "CLASS") {
    if (conversation.readOnlyAt) return blocked("readOnly");
    return (await suspended()) ? blocked("suspended") : { canSend: true, blocker: null };
  }
  if (conversation.kind === "CENTER") {
    const ownerId = conversation.ownerUserId ?? "";
    const accounts = await accountSummaries(db, [ownerId]);
    if (accounts.get(ownerId)?.status !== "ACTIVE") return blocked("inactive");
    const action = role === "staff" ? "centerInbox.reply" : "centerInbox.send";
    return can(actor, action).allowed ? { canSend: true, blocker: null } : blocked("notMember");
  }
  const other = otherOf(conversation, session.user.id);
  if (!other) return blocked("notMember");
  const pair = await directPairState(db, session.user.id, other, now);
  const accounts = await accountSummaries(db, [other]);
  const blocker = directBlocker({
    friends: pair.friends,
    blocked: pair.blocked,
    ageRestricted: pair.ageRestricted,
    otherActive: accounts.get(other)?.status === "ACTIVE",
  });
  if (blocker) return blocked(blocker);
  if (await suspended()) return blocked("suspended");
  const allowed = can(actor, "chat.direct", {
    isFriend: pair.friends,
    ageRestricted: pair.ageRestricted,
  }).allowed;
  return allowed ? { canSend: true, blocker: null } : blocked("notFriends");
}

// ───────────── Hiển thị / Views ─────────────

/** [VI] Một tin để hiển thị. / [EN] One message for display. */
export interface MessageView {
  id: string;
  senderId: string;
  senderName: string;
  mine: boolean;
  kind: "TEXT" | "IMAGE" | "FILE";
  /** [VI] Bản đã che (hoặc câu thu hồi). / [EN] The masked text (or the recall wording). */
  text: string;
  recalled: boolean;
  /** [VI] Tin của mình bị che (hiện cảnh báo). / [EN] Own message was masked (show the warning). */
  maskedWarning: boolean;
  createdAt: Date;
  /**
   * [VI] Tệp kèm. `state` (G5-04): `ready` mở được; `checking` đang quét, người khác chưa mở được; `held` bộ quét gắn
   *      cờ hoặc không đọc được, chờ Chủ TT duyệt.
   * [EN] The attachment. `state` (G5-04): `ready` opens; `checking` is being scanned and others cannot open it yet;
   *      `held` was flagged or unreadable and waits for the owner.
   */
  file: { name: string; mime: string; size: number; state: FileState } | null;
  /** [VI] Mình tự thu hồi được. / [EN] I can recall it myself. */
  canRecall: boolean;
}

/** [VI] Trạng thái tệp kèm với người xem (G5-04). / [EN] An attachment's state for viewers (G5-04). */
export type FileState = "ready" | "checking" | "held";

/**
 * [VI] Trạng thái tệp theo kết quả quét; tệp gửi trước bộ quét (null) hiện như cũ. / [EN] File state from the scan;
 *      files sent before the scanner (null) show as before.
 * @req 6.3.6
 */
export function fileStateOf(scan: MessageRow["fileScan"]): FileState {
  if (scan === "PENDING") return "checking";
  if (scan === "HIT" || scan === "FAILED") return "held";
  return "ready";
}

/**
 * [VI] Đổi dòng tin thành dạng hiển thị cho một người xem. / [EN] Turns a message row into a viewer's display form.
 * @req 4O, 6.5
 */
export function toMessageView(
  row: MessageRow,
  viewerId: string,
  names: ReadonlyMap<string, string>,
  options: { staffAlias: boolean; staffIds: ReadonlySet<string>; now: Date },
): MessageView {
  const mine = row.senderId === viewerId;
  const recalled = row.recalledAt !== null;
  const senderName =
    options.staffAlias && options.staffIds.has(row.senderId)
      ? CENTER_TITLE
      : (names.get(row.senderId) ?? "—");
  return {
    id: row.id,
    senderId: row.senderId,
    senderName,
    mine,
    kind: row.kind,
    text: recalled ? RECALLED_TEXT : row.body,
    recalled,
    maskedWarning: mine && !recalled && wasMasked(row.flags),
    createdAt: row.createdAt,
    file:
      !recalled && row.fileName && row.fileMime && row.fileSize
        ? {
            name: row.fileName,
            mime: row.fileMime,
            size: row.fileSize,
            state: fileStateOf(row.fileScan),
          }
        : null,
    canRecall: mine && !recalled && ownRecallOpen(row.createdAt, options.now),
  };
}

/** [VI] Một dòng trong danh sách cuộc trò chuyện. / [EN] One row of the conversation list. */
export interface ConversationSummary {
  id: string;
  kind: ConversationKindId;
  title: string;
  preview: string;
  lastMessageAt: Date | null;
  unread: number;
  readOnly: boolean;
}

/**
 * [VI] Tên của cuộc trò chuyện theo người xem. GV/HV thấy tên đã che liên lạc (cách lách 21, G3-11); admin thấy gốc.
 * [EN] A conversation's title for a viewer. Teachers/students see contact-masked names (evasion 21, G3-11); admins see
 *      the raw name.
 */
function titleOf(
  conversation: ConversationRow,
  viewerId: string,
  role: ViewerRole,
  names: ReadonlyMap<string, string>,
): string {
  const shown = (name: string) => (role === "member" ? maskProfileText(name) : name);
  if (conversation.kind === "CLASS") return shown(conversation.title ?? "Nhóm lớp");
  if (conversation.kind === "CENTER") {
    return role === "staff" ? (names.get(conversation.ownerUserId ?? "") ?? "—") : CENTER_TITLE;
  }
  return shown(names.get(otherOf(conversation, viewerId) ?? "") ?? "—");
}

/**
 * [VI] Danh sách cuộc trò chuyện. GV/HV: 1-1, nhóm lớp đang ở, hộp thư Trung tâm của mình. Admin: các hộp thư Trung tâm
 *      có tin. Mới nhất trước, kèm số tin chưa đọc.
 * [EN] The conversation list. Teachers/students: 1-1s, current class groups and their centre thread. Admins: centre
 *      threads with messages. Newest first, with unread counts.
 * @req 4O
 */
export async function conversationList(
  deps: ChatDeps,
  session: SessionView,
): Promise<ConversationSummary[]> {
  const me = session.user.id;
  const now = deps.now();
  const staff = isAdminSession(session) && can(toActor(session, now), "centerInbox.reply").allowed;
  const rows: { conversation: ConversationRow; lastReadAt: Date | null; role: ViewerRole }[] = staff
    ? (await repo.centerThreads(deps.db, CHAT_LIMITS.listSize)).map((conversation) => ({
        conversation,
        lastReadAt: conversation.staffReadAt,
        role: "staff",
      }))
    : (await repo.membershipsOf(deps.db, me, CHAT_LIMITS.listSize)).map((row) => ({
        conversation: row.conversation,
        lastReadAt: row.lastReadAt,
        role: "member",
      }));
  const names = await userDisplayNames(
    deps.db,
    rows.flatMap(({ conversation }) => [
      conversation.userLowId,
      conversation.userHighId,
      conversation.ownerUserId,
    ]),
  );
  const out: ConversationSummary[] = [];
  for (const { conversation, lastReadAt, role } of rows) {
    const last = await repo.lastMessage(deps.db, conversation.id);
    const unread = await repo.unreadCount(deps.db, conversation.id, {
      after: lastReadAt,
      ...(role === "staff" ? { onlySender: conversation.ownerUserId ?? "" } : { notSender: me }),
    });
    out.push({
      id: conversation.id,
      kind: conversation.kind,
      title: titleOf(conversation, me, role, names),
      preview: previewOf(last),
      lastMessageAt: conversation.lastMessageAt,
      unread,
      readOnly: conversation.readOnlyAt !== null,
    });
  }
  return out;
}

/** [VI] Một cuộc trò chuyện để hiển thị. / [EN] One conversation for display. */
export interface ConversationView {
  id: string;
  kind: ConversationKindId;
  title: string;
  role: ViewerRole;
  messages: MessageView[];
  /** [VI] Còn tin cũ hơn. / [EN] Older messages exist. */
  hasMore: boolean;
  canSend: boolean;
  blocker: SendBlocker | null;
  /** [VI] Bên kia đã xem tới lúc này (1-1, hộp thư). / [EN] The other side has seen up to this moment. */
  seenUpTo: Date | null;
  /** [VI] Bạn của cặp 1-1 (để mở hồ sơ, chặn). / [EN] The 1-1 counterpart. */
  otherUserId: string | null;
  /**
   * [VI] Được gửi ảnh/file ở đây: G3-13 chỉ GV ở nhóm lớp; từ G5-04 ai gửi tin được thì gửi tệp được (tệp qua bộ quét).
   * [EN] Images/files may be sent here: G3-13 allowed teachers in class groups only; from G5-04 anyone who may send
   *      may attach (files go through the scanner).
   */
  canAttach: boolean;
}

/** [VI] Trong hộp thư Trung tâm, mọi người gửi khác chủ hộp thư là admin. / [EN] In centre threads every sender
 *      other than the owner is staff. */
function staffIdsAmong(conversation: ConversationRow, senderIds: readonly string[]): Set<string> {
  if (conversation.kind !== "CENTER") return new Set();
  return new Set(senderIds.filter((id) => id !== conversation.ownerUserId));
}

/**
 * [VI] Dựng các tin theo người xem (cũ trước). / [EN] Builds messages for a viewer (oldest first).
 * @req 4O
 */
export async function buildMessageViews(
  db: DbClient | TxClient,
  conversation: ConversationRow,
  rows: readonly MessageRow[],
  viewer: { userId: string; role: ViewerRole | "owner" },
  now: Date,
): Promise<MessageView[]> {
  const senderIds = [...new Set(rows.map((row) => row.senderId))];
  const raw = await userDisplayNames(db, senderIds);
  // [VI] GV/HV thấy tên người gửi đã che liên lạc (G3-11). / [EN] Members see contact-masked sender names (G3-11).
  const names =
    viewer.role === "member"
      ? new Map(Array.from(raw, ([id, name]) => [id, maskProfileText(name)] as const))
      : raw;
  const staffIds = staffIdsAmong(conversation, senderIds);
  return [...rows].reverse().map((row) =>
    toMessageView(row, viewer.userId, names, {
      staffAlias: viewer.role === "member",
      staffIds,
      now,
    }),
  );
}

async function seenUpTo(
  db: DbClient | TxClient,
  conversation: ConversationRow,
  me: string,
  role: ViewerRole,
): Promise<Date | null> {
  if (conversation.kind === "CENTER") {
    if (role === "member") return conversation.staffReadAt;
    const owner = await repo.findLiveMember(db, conversation.id, conversation.ownerUserId ?? "");
    return owner?.lastReadAt ?? null;
  }
  if (conversation.kind === "DIRECT") {
    const other = otherOf(conversation, me);
    if (!other) return null;
    return (await repo.findLiveMember(db, conversation.id, other))?.lastReadAt ?? null;
  }
  return null;
}

/** [VI] Mốc phân trang. / [EN] Paging cursors. */
export interface PageCursor {
  before?: Date | null;
  since?: Date | null;
}

/**
 * [VI] Mở một cuộc trò chuyện: tin (40 tin mỗi lần, cũ hơn theo `before`, mới hơn theo `since`), gửi được không,
 *      bên kia đã xem tới đâu. Không liên quan thì null.
 * [EN] Opens a conversation: messages (40 per page, older via `before`, newer via `since`), whether sending is possible,
 *      how far the other side has seen. Null when unrelated.
 * @req 4O, 5
 */
export async function conversationView(
  deps: ChatDeps,
  session: SessionView,
  conversationId: string,
  cursor: PageCursor = {},
): Promise<ConversationView | null> {
  if (!isChatId(conversationId)) return null;
  const now = deps.now();
  const conversation = await repo.findConversation(deps.db, conversationId);
  if (!conversation) return null;
  const role = await viewerRole(deps.db, session, conversation, now);
  if (!role) return null;
  const me = session.user.id;
  const rows = await repo.messagesPage(deps.db, conversationId, {
    before: cursor.before ?? null,
    since: cursor.since ?? null,
    take: CHAT_LIMITS.pageSize + 1,
  });
  const hasMore = rows.length > CHAT_LIMITS.pageSize;
  const page = rows.slice(0, CHAT_LIMITS.pageSize);
  const state = await sendState(deps.db, session, conversation, role, now);
  const names = await userDisplayNames(deps.db, [
    conversation.userLowId,
    conversation.userHighId,
    conversation.ownerUserId,
  ]);
  return {
    id: conversation.id,
    kind: conversation.kind,
    title: titleOf(conversation, me, role, names),
    role,
    messages: await buildMessageViews(deps.db, conversation, page, { userId: me, role }, now),
    hasMore,
    canSend: state.canSend,
    blocker: state.blocker,
    seenUpTo: await seenUpTo(deps.db, conversation, me, role),
    otherUserId: otherOf(conversation, me),
    canAttach: state.canSend,
  };
}

// ───────────── Mở cuộc trò chuyện / Opening ─────────────

/** [VI] Kết quả mở cuộc trò chuyện. / [EN] Result of opening a conversation. */
export type OpenResult =
  | { ok: true; conversationId: string }
  | { ok: false; reason: SendBlocker | "notFound" | "notPermitted" };

/**
 * [VI] Mở chat 1-1 với một người: đã có thì trả về (kể cả khi chỉ còn đọc), chưa có thì chỉ tạo khi đang là bạn và được
 *      phép nhắn (không chặn, không giới hạn tuổi).
 * [EN] Opens a 1-1 chat: returns the existing one (even read-only), or creates one only for live friends allowed to
 *      message (no block, no age restriction).
 * @req 4N, 4O
 */
export async function openDirect(
  deps: ChatDeps,
  session: SessionView,
  otherUserId: string,
): Promise<OpenResult> {
  const me = session.user.id;
  if (!isChatId(otherUserId) || otherUserId === me) return { ok: false, reason: "notFound" };
  const pair = orderedPair(me, otherUserId);
  const existing = await repo.findDirect(deps.db, pair.low, pair.high);
  if (existing) return { ok: true, conversationId: existing.id };
  const now = deps.now();
  const state = await directPairState(deps.db, me, otherUserId, now);
  const accounts = await accountSummaries(deps.db, [otherUserId]);
  const blocker = directBlocker({
    friends: state.friends,
    blocked: state.blocked,
    ageRestricted: state.ageRestricted,
    otherActive: accounts.get(otherUserId)?.status === "ACTIVE",
  });
  if (blocker) return { ok: false, reason: blocker };
  if (
    !can(toActor(session, now), "chat.direct", {
      isFriend: state.friends,
      ageRestricted: state.ageRestricted,
    }).allowed
  ) {
    return { ok: false, reason: "notPermitted" };
  }
  try {
    const created = await deps.transact(async (tx) => {
      const row = await repo.insertConversation(tx, {
        kind: "DIRECT",
        userLowId: pair.low,
        userHighId: pair.high,
        createdAt: now,
      });
      await repo.insertMember(tx, row.id, pair.low, now);
      await repo.insertMember(tx, row.id, pair.high, now);
      return row;
    });
    return { ok: true, conversationId: created.id };
  } catch (error) {
    const again = await repo.findDirect(deps.db, pair.low, pair.high);
    if (again) return { ok: true, conversationId: again.id };
    throw error;
  }
}

/**
 * [VI] Mở hộp thư Trung tâm của chính GV/HV (tạo khi chưa có). Admin không có hộp thư riêng.
 * [EN] Opens the teacher's/student's own centre thread (created when missing). Admins have none.
 * @req 4O
 */
export async function openCenter(deps: ChatDeps, session: SessionView): Promise<OpenResult> {
  const now = deps.now();
  if (!can(toActor(session, now), "centerInbox.send").allowed) {
    return { ok: false, reason: "notPermitted" };
  }
  const me = session.user.id;
  const existing = await repo.findCenterThread(deps.db, me);
  if (existing) return { ok: true, conversationId: existing.id };
  try {
    const created = await deps.transact(async (tx) => {
      const row = await repo.insertConversation(tx, {
        kind: "CENTER",
        ownerUserId: me,
        createdAt: now,
      });
      await repo.insertMember(tx, row.id, me, now);
      return row;
    });
    return { ok: true, conversationId: created.id };
  } catch (error) {
    const again = await repo.findCenterThread(deps.db, me);
    if (again) return { ok: true, conversationId: again.id };
    throw error;
  }
}

// ───────────── Gửi, đã xem / Send, seen ─────────────

/** [VI] Kết quả gửi tin. / [EN] Result of sending. */
export type SendResult =
  | { ok: true; message: MessageView }
  | { ok: false; reason: SendBlocker | "notFound" | "empty" | "tooLong" };

/**
 * [VI] Gửi tin văn bản. Admin không bị che; GV/HV bị che theo mục 6.1 và lưu cờ. Bản gốc luôn được mã hóa.
 * [EN] Sends a text message. Admins are not masked; teachers/students are masked per 6.1 with flags stored. The
 *      original is always sealed.
 * @req 4O, 6.1, 6.5
 */
export async function sendMessage(
  deps: ChatDeps,
  session: SessionView,
  conversationId: string,
  raw: unknown,
): Promise<SendResult> {
  const body = parseMessageBody(raw);
  if (!body.ok) return { ok: false, reason: body.issue };
  if (!isChatId(conversationId)) return { ok: false, reason: "notFound" };
  const now = deps.now();
  const conversation = await repo.findConversation(deps.db, conversationId);
  if (!conversation) return { ok: false, reason: "notFound" };
  const role = await viewerRole(deps.db, session, conversation, now);
  if (!role) return { ok: false, reason: "notFound" };
  const state = await sendState(deps.db, session, conversation, role, now);
  if (!state.canSend) return { ok: false, reason: state.blocker ?? "notMember" };

  const admin = isAdminSession(session);
  const guarded = admin
    ? { text: body.text, masked: false, flags: [] as MessageFlagId[] }
    : guardText(body.text);
  const id = uuidv7(now);
  const row = await deps.transact(async (tx) => {
    const message = await repo.insertMessage(tx, {
      id,
      conversationId,
      senderId: session.user.id,
      kind: "TEXT",
      body: guarded.text,
      originalBox: sealSecret(body.text, deps.chatKey, id),
      flags: [...guarded.flags],
      createdAt: now,
    });
    await repo.touchConversation(tx, conversationId, now);
    if (role === "staff") await repo.markStaffRead(tx, conversationId, now);
    else await repo.markMemberRead(tx, conversationId, session.user.id, now);
    // [VI] Ghép nhiều tin (G3-08): admin không bị che nên bỏ qua. / [EN] Multi-message join; admins are skipped.
    const remasked = admin
      ? []
      : await joinSplitContacts(tx, { conversationId, senderId: session.user.id, now });
    const self = remasked.find((item) => item.id === id);
    const current = self ? ((await repo.findMessage(tx, id)) ?? message) : message;
    // [VI] Tin bị gắn cờ thì phát `message.flagged` (G3-12) để moderation đếm vi phạm. Chỉ có mã và cờ boolean.
    // [EN] A flagged message emits `message.flagged` (G3-12) for moderation to count. Ids and boolean flags only.
    const joined = remasked.length > 0;
    if (current.flags.length > 0 || joined) {
      await emitEvent(tx, {
        type: "message.flagged",
        aggregateId: id,
        payload: {
          messageId: id,
          conversationId,
          senderUserId: session.user.id,
          phoneMasked: current.flags.includes("PHONE_MASKED"),
          contactMasked: current.flags.includes("CONTACT_MASKED"),
          suspicious: current.flags.includes("SUSPICIOUS"),
          ocrHit: current.flags.includes("OCR_HIT"),
          joined,
          flaggedAt: now.toISOString(),
        },
        actor: { kind: "user", id: session.user.id },
        occurredAt: now,
      });
    }
    await queueMessagePush(tx, conversation, session, role);
    return { message: current, updated: remasked.filter((item) => item.id !== id) };
  });
  await signal(deps, { type: "message", conversationId, messageId: id });
  for (const item of row.updated) {
    await signal(deps, { type: "update", conversationId, messageId: item.id });
  }
  const names = new Map([[session.user.id, session.user.displayName]]);
  return {
    ok: true,
    message: toMessageView(row.message, session.user.id, names, {
      staffAlias: false,
      staffIds: new Set(),
      now,
    }),
  };
}

/**
 * [VI] Đánh dấu đã xem tới hiện tại (thành viên) hoặc admin đã đọc hộp thư Trung tâm. Trả true nếu có đổi.
 * [EN] Marks seen up to now (members) or a staff read of a centre thread. True when something changed.
 * @req 4O
 */
export async function markRead(
  deps: ChatDeps,
  session: SessionView,
  conversationId: string,
): Promise<boolean> {
  if (!isChatId(conversationId)) return false;
  const now = deps.now();
  const conversation = await repo.findConversation(deps.db, conversationId);
  if (!conversation) return false;
  const role = await viewerRole(deps.db, session, conversation, now);
  if (!role) return false;
  const changed =
    role === "staff"
      ? (await repo.markStaffRead(deps.db, conversationId, now), true)
      : (await repo.markMemberRead(deps.db, conversationId, session.user.id, now)) > 0;
  if (changed) {
    await signal(deps, { type: "read", conversationId, userId: session.user.id });
  }
  return changed;
}

/**
 * [VI] Tổng số tin chưa đọc (huy hiệu trên thanh trên, gọi ở mọi trang): chỉ đếm ở cuộc trò chuyện có tin mới hơn mốc
 *      đã xem, nên thường chỉ vài truy vấn.
 * [EN] Total unread count (top-bar badge, on every page): only conversations with a message newer than the seen mark are
 *      counted, so it is usually a handful of queries.
 * @req 4O
 */
export async function unreadTotal(deps: ChatDeps, session: SessionView): Promise<number> {
  const me = session.user.id;
  const staff =
    isAdminSession(session) && can(toActor(session, deps.now()), "centerInbox.reply").allowed;
  const newer = (last: Date | null, seen: Date | null) =>
    last !== null && (seen === null || last.getTime() > seen.getTime());
  let total = 0;
  if (staff) {
    for (const thread of await repo.centerThreads(deps.db, CHAT_LIMITS.listSize)) {
      if (!newer(thread.lastMessageAt, thread.staffReadAt)) continue;
      total += await repo.unreadCount(deps.db, thread.id, {
        after: thread.staffReadAt,
        onlySender: thread.ownerUserId ?? "",
      });
    }
    return total;
  }
  for (const row of await repo.membershipsOf(deps.db, me, CHAT_LIMITS.listSize)) {
    if (!newer(row.conversation.lastMessageAt, row.lastReadAt)) continue;
    total += await repo.unreadCount(deps.db, row.conversation.id, {
      after: row.lastReadAt,
      notSender: me,
    });
  }
  return total;
}

/**
 * [VI] Người xem có vào được phòng realtime của cuộc trò chuyện không (app realtime gọi khi client xin vào).
 * [EN] Whether the viewer may join a conversation's realtime room (the realtime app calls this on join).
 * @req 4O
 */
export async function mayJoinRoom(
  deps: ChatDeps,
  session: SessionView,
  conversationId: string,
): Promise<boolean> {
  if (!isChatId(conversationId)) return false;
  const conversation = await repo.findConversation(deps.db, conversationId);
  if (!conversation) return false;
  return (await viewerRole(deps.db, session, conversation, deps.now())) !== null;
}
