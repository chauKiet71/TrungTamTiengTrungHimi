/**
 * [VI] Cổng public của module chat (mục 4O, 6.5, G3-06..G3-13): danh sách, mở 1-1 và hộp thư Trung tâm, xem, gửi, đã
 *      xem, quyền vào phòng realtime. `chatRuntime()` nối DB, khóa chat và Redis pub/sub (kênh `CHAT_CHANNEL`).
 * [EN] Public entry of the chat module (section 4O, 6.5, G3-06..G3-13): list, opening 1-1 and centre threads, reading,
 *      sending, seen, realtime room access. `chatRuntime()` wires the DB, the chat key and Redis pub/sub
 *      (`CHAT_CHANNEL`).
 * @req 4O, 6.5
 */
import { getChatKey, getDb, getFileStore, getRedis, transactionRunner } from "../kernel/runtime";
import type { ChatFileDeps } from "./attach-service";
import type { ChatDeps, ChatSignal } from "./service";

export * from "./client";
export {
  buildMessageViews,
  chatSeenSince,
  conversationList,
  conversationView,
  fileStateOf,
  isAdminSession,
  isChatId,
  markRead,
  mayJoinRoom,
  openCenter,
  openDirect,
  sendMessage,
  sendState,
  toMessageView,
  unreadTotal,
  viewerRole,
  type ChatDeps,
  type ChatPublisher,
  type ChatSignal,
  type ConversationRow,
  type ConversationSummary,
  type ConversationView,
  type FileState,
  type MessageRow,
  type MessageView,
  type OpenResult,
  type PageCursor,
  type SendResult,
  type SendState,
  type ViewerRole,
} from "./service";

// [VI] G3-13, G5-04: ảnh/tệp (ai gửi tin được đều gửi được, tệp qua bộ quét). / [EN] G3-13, G5-04: images/files
//      (anyone who may send may attach; files go through the scanner).
export {
  applyFileScan,
  applyFileScanConsumer,
  releaseChatFile,
  type ReleaseFileResult,
} from "./file-scan-service";
export {
  attachmentLink,
  sendAttachment,
  type AttachResult,
  type AttachmentLinkResult,
  type ChatFileDeps,
} from "./attach-service";
// [VI] G3-10: thu hồi tin. / [EN] G3-10: message recall.
export { recallMessage, type RecallResult } from "./recall-service";
// [VI] G3-12: Chủ TT giám sát chat (tin bị gắn cờ, đọc chat, xem bản gốc; đều ghi audit). / [EN] G3-12: owner oversight.
export {
  OVERSIGHT_PAGE_SIZE,
  flaggedOverview,
  oversightConversation,
  oversightConversations,
  viewOriginal,
  type FlaggedPage,
  type FlaggedRow,
  type OriginalResult,
  type OversightConversation,
  type OversightView,
} from "./oversight-service";
// [VI] G3-09: nhóm chat lớp đồng bộ theo sự kiện lớp. / [EN] G3-09: class groups synced from class events.
export {
  CHAT_CONSUMERS,
  closeClassGroup,
  ensureClassGroup,
  joinClassGroup,
  leaveClassGroup,
  syncClassGroups,
} from "./group-service";

/** [VI] Kênh Redis báo app realtime. / [EN] Redis channel nudging the realtime app. */
export const CHAT_CHANNEL = "ttt:chat";

/**
 * [VI] Đọc tín hiệu chat từ chuỗi JSON (app realtime nhận qua Redis); sai dạng thì null.
 * [EN] Parses a chat signal from JSON (the realtime app receives it over Redis); null when malformed.
 * @req 4O
 */
export function parseChatSignal(raw: string): ChatSignal | null {
  try {
    const value = JSON.parse(raw) as Partial<ChatSignal>;
    if (value.type !== "message" && value.type !== "update" && value.type !== "read") return null;
    if (typeof value.conversationId !== "string") return null;
    return {
      type: value.type,
      conversationId: value.conversationId,
      ...(typeof value.messageId === "string" ? { messageId: value.messageId } : {}),
      ...(typeof value.userId === "string" ? { userId: value.userId } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * [VI] Phụ thuộc thật cho app: DB, khóa chat, báo tín hiệu qua Redis (lỗi Redis không làm hỏng việc gửi).
 * [EN] Real dependencies for apps: DB, chat key, signals over Redis (Redis failures never break sending).
 * @req 4O
 */
export function chatRuntime(): ChatDeps {
  const db = getDb();
  return {
    db,
    transact: transactionRunner(db),
    now: () => new Date(),
    chatKey: getChatKey(),
    publish: async (signal) => {
      const redis = await getRedis();
      await redis.publish(CHAT_CHANNEL, JSON.stringify(signal));
    },
  };
}

/**
 * [VI] Phụ thuộc thật khi gửi/xem tệp chat: thêm kho tệp S3. / [EN] Real dependencies for chat files: adds S3 storage.
 * @req 4O
 */
export function chatFileRuntime(): ChatFileDeps {
  return { ...chatRuntime(), files: getFileStore() };
}
