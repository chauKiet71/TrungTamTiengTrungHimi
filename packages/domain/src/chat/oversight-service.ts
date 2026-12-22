/**
 * [VI] Chủ trung tâm giám sát chat (mục 6.1, 6.5, G3-12). Chỉ Chủ TT (policy `chat.readOthers`):
 *      - Trang "Tin nhắn bị gắn cờ": tin bị che SĐT/liên lạc, đáng ngờ, OCR trúng, tệp quét lỗi (G5-04); kèm số vi phạm 7 ngày và trạng thái
 *        tạm khóa của người gửi. Mỗi lần mở trang ghi audit.
 *      - Danh sách mọi cuộc trò chuyện (chỉ tên, không nội dung) để chọn đọc.
 *      - Đọc một cuộc trò chuyện bất kỳ (bản đã che, tên thật): mỗi lần đọc ghi audit.
 *      - Xem bản gốc của một tin (giải mã): mỗi lần xem ghi audit.
 * [EN] Owner oversight of chat (sections 6.1, 6.5, G3-12). Owner only (policy `chat.readOthers`):
 *      - The "flagged messages" page: messages masked for phones/contacts, suspicious, OCR hits, failed file scans
 *        (G5-04); with the sender's
 *        7-day violation count and suspension state. Every page view is audited.
 *      - A list of every conversation (names only, no content) to pick from.
 *      - Reading any conversation (masked text, real names): every read is audited.
 *      - Viewing one message's original (decrypted): every view is audited.
 * @req 6.1, 6.5, 7
 */
import { recordAudit } from "@ttt/audit";
import { openSecret } from "@ttt/crypto";
import { can } from "@ttt/policy";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import { moderationFacts, type ModerationFacts } from "../moderation";
import * as repo from "./repo";
import { CHAT_LIMITS, type ConversationKindId, type MessageFlagId } from "./rules";
import {
  buildMessageViews,
  fileStateOf,
  isChatId,
  type ChatDeps,
  type ConversationRow,
  type FileState,
  type MessageView,
  type PageCursor,
} from "./service";

/** [VI] Số dòng mỗi trang Chủ TT. / [EN] Rows per owner page. */
export const OVERSIGHT_PAGE_SIZE = 30;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "OWNER",
});

const mayOversee = (session: SessionView, now: Date) =>
  can(toActor(session, now), "chat.readOthers").allowed;

const safePage = (page: number) => (Number.isInteger(page) && page > 0 ? page : 1);

/** [VI] Tên cuộc trò chuyện cho Chủ TT (tên thật). / [EN] A conversation's title for the owner (real names). */
function oversightTitle(conversation: ConversationRow, names: ReadonlyMap<string, string>): string {
  if (conversation.kind === "CLASS") return conversation.title ?? "Nhóm lớp";
  if (conversation.kind === "CENTER") {
    return `Hộp thư Trung tâm · ${names.get(conversation.ownerUserId ?? "") ?? "—"}`;
  }
  const low = names.get(conversation.userLowId ?? "") ?? "—";
  const high = names.get(conversation.userHighId ?? "") ?? "—";
  return `${low} ↔ ${high}`;
}

const peopleOf = (conversation: ConversationRow) =>
  [conversation.userLowId, conversation.userHighId, conversation.ownerUserId].filter(
    (id): id is string => id !== null,
  );

/** [VI] Một tin bị gắn cờ. / [EN] One flagged message. */
export interface FlaggedRow {
  id: string;
  conversationId: string;
  conversationKind: ConversationKindId;
  conversationTitle: string;
  senderId: string;
  senderName: string;
  /** [VI] Bản đã che (cả khi đã thu hồi, để xem lại). / [EN] The masked text (even when recalled, for review). */
  text: string;
  flags: MessageFlagId[];
  /**
   * [VI] Tệp kèm và trạng thái quét (G5-04): `held` là tệp đang bị giữ, Chủ TT cho hiện được.
   * [EN] The attachment and its scan state (G5-04): `held` files can be released by the owner.
   */
  file: { name: string; state: FileState } | null;
  createdAt: Date;
  recalled: boolean;
  moderation: ModerationFacts;
}

/** [VI] Trang tin bị gắn cờ. / [EN] The flagged-messages page. */
export interface FlaggedPage {
  rows: FlaggedRow[];
  page: number;
  pageCount: number;
  total: number;
}

/**
 * [VI] Trang "Tin nhắn bị gắn cờ" của Chủ TT, mới nhất trước; ghi audit mỗi lần mở. Không phải Chủ TT thì null.
 * [EN] The owner's "flagged messages" page, newest first; audited on every view. Null for anyone else.
 * @req 6.5, 7
 */
export async function flaggedOverview(
  deps: ChatDeps,
  session: SessionView,
  page: number,
): Promise<FlaggedPage | null> {
  const now = deps.now();
  if (!mayOversee(session, now)) return null;
  const current = safePage(page);
  const [messages, total] = await repo.flaggedMessages(
    deps.db,
    OVERSIGHT_PAGE_SIZE,
    (current - 1) * OVERSIGHT_PAGE_SIZE,
  );
  const conversations = new Map<string, ConversationRow>();
  for (const id of new Set(messages.map((row) => row.conversationId))) {
    const conversation = await repo.findConversation(deps.db, id);
    if (conversation) conversations.set(id, conversation);
  }
  const senderIds = messages.map((row) => row.senderId);
  const names = await userDisplayNames(deps.db, [
    ...senderIds,
    ...Array.from(conversations.values()).flatMap(peopleOf),
  ]);
  const facts = await moderationFacts(deps.db, senderIds, now);
  await recordAudit(deps.db, {
    actor: actorOf(session),
    action: "chat.flaggedViewed",
    resource: { type: "Message" },
    metadata: { page: current, rows: messages.length },
  });
  return {
    rows: messages.map((row) => {
      const conversation = conversations.get(row.conversationId);
      return {
        id: row.id,
        conversationId: row.conversationId,
        conversationKind: conversation?.kind ?? "DIRECT",
        conversationTitle: conversation ? oversightTitle(conversation, names) : "—",
        senderId: row.senderId,
        senderName: names.get(row.senderId) ?? "—",
        text: row.body,
        flags: row.flags,
        file: row.fileName ? { name: row.fileName, state: fileStateOf(row.fileScan) } : null,
        createdAt: row.createdAt,
        recalled: row.recalledAt !== null,
        moderation: facts.get(row.senderId) ?? { violations: 0, suspension: null },
      };
    }),
    page: current,
    pageCount: Math.max(1, Math.ceil(total / OVERSIGHT_PAGE_SIZE)),
    total,
  };
}

/** [VI] Một dòng trong danh sách cuộc trò chuyện của Chủ TT. / [EN] One row of the owner's conversation list. */
export interface OversightConversation {
  id: string;
  kind: ConversationKindId;
  title: string;
  lastMessageAt: Date | null;
  readOnly: boolean;
}

/**
 * [VI] Mọi cuộc trò chuyện có tin (chỉ tên, không nội dung) để Chủ TT chọn đọc; lọc theo loại. Không phải Chủ TT thì null.
 * [EN] Every conversation with messages (names only, no content) for the owner to pick; filtered by kind.
 * @req 6.5
 */
export async function oversightConversations(
  deps: ChatDeps,
  session: SessionView,
  filter: { kind: ConversationKindId | null; page: number },
): Promise<{ rows: OversightConversation[]; page: number; pageCount: number } | null> {
  if (!mayOversee(session, deps.now())) return null;
  const current = safePage(filter.page);
  const [rows, total] = await repo.allConversations(deps.db, {
    kind: filter.kind,
    take: OVERSIGHT_PAGE_SIZE,
    skip: (current - 1) * OVERSIGHT_PAGE_SIZE,
  });
  const names = await userDisplayNames(deps.db, rows.flatMap(peopleOf));
  return {
    rows: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      title: oversightTitle(row, names),
      lastMessageAt: row.lastMessageAt,
      readOnly: row.readOnlyAt !== null,
    })),
    page: current,
    pageCount: Math.max(1, Math.ceil(total / OVERSIGHT_PAGE_SIZE)),
  };
}

/** [VI] Một cuộc trò chuyện Chủ TT đang đọc. / [EN] A conversation the owner is reading. */
export interface OversightView {
  id: string;
  kind: ConversationKindId;
  title: string;
  messages: MessageView[];
  hasMore: boolean;
}

/**
 * [VI] Chủ TT đọc một cuộc trò chuyện bất kỳ (bản đã che, tên thật, 40 tin mỗi lần); ghi audit mỗi lần đọc.
 * [EN] The owner reads any conversation (masked text, real names, 40 per page); every read is audited.
 * @req 6.5, 7
 */
export async function oversightConversation(
  deps: ChatDeps,
  session: SessionView,
  conversationId: string,
  cursor: PageCursor = {},
): Promise<OversightView | null> {
  const now = deps.now();
  if (!mayOversee(session, now) || !isChatId(conversationId)) return null;
  const conversation = await repo.findConversation(deps.db, conversationId);
  if (!conversation) return null;
  const rows = await repo.messagesPage(deps.db, conversationId, {
    before: cursor.before ?? null,
    since: cursor.since ?? null,
    take: CHAT_LIMITS.pageSize + 1,
  });
  const page = rows.slice(0, CHAT_LIMITS.pageSize);
  const names = await userDisplayNames(deps.db, peopleOf(conversation));
  await recordAudit(deps.db, {
    actor: actorOf(session),
    action: "chat.read",
    resource: { type: "Conversation", id: conversationId },
    metadata: { kind: conversation.kind, messages: page.length },
  });
  return {
    id: conversation.id,
    kind: conversation.kind,
    title: oversightTitle(conversation, names),
    messages: await buildMessageViews(
      deps.db,
      conversation,
      page,
      { userId: session.user.id, role: "owner" },
      now,
    ),
    hasMore: rows.length > CHAT_LIMITS.pageSize,
  };
}

/** [VI] Kết quả xem bản gốc. / [EN] Original-view result. */
export type OriginalResult =
  { ok: true; text: string } | { ok: false; reason: "notPermitted" | "notFound" | "unreadable" };

/**
 * [VI] Chủ TT xem bản gốc (chưa che) của một tin; ghi audit mỗi lần xem. Bản gốc không bao giờ ghi vào log.
 * [EN] The owner views a message's unmasked original; every view is audited. The original never reaches a log.
 * @req 6.1, 6.5, 7
 */
export async function viewOriginal(
  deps: ChatDeps,
  session: SessionView,
  messageId: string,
): Promise<OriginalResult> {
  if (!mayOversee(session, deps.now())) return { ok: false, reason: "notPermitted" };
  if (!isChatId(messageId)) return { ok: false, reason: "notFound" };
  const row = await repo.findOriginal(deps.db, messageId);
  if (!row?.originalBox) return { ok: false, reason: "notFound" };
  let text: string;
  try {
    text = openSecret(row.originalBox, deps.chatKey, row.id);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  await recordAudit(deps.db, {
    actor: actorOf(session),
    action: "message.originalViewed",
    resource: { type: "Message", id: row.id },
    metadata: { conversationId: row.conversationId, senderId: row.senderId },
  });
  return { ok: true, text };
}
