/**
 * [VI] Server action của Tin nhắn (G3-14): tải tin (mới nhất / cũ hơn), gửi tin, gửi ảnh/tệp (GV trong nhóm lớp), đánh
 *      dấu đã xem, tự thu hồi, mở chat 1-1 và hộp thư Trung tâm. Phần Chủ TT: xem bản gốc, thu hồi hộ có lý do, tạm
 *      khóa và mở khóa chat. Quyền thật nằm trong module chat / moderation; ở đây chỉ đọc form và đổi kết quả thành chữ.
 *      Không bao giờ ghi nội dung tin vào log.
 * [EN] Messages server actions (G3-14): load messages (latest / older), send text, send images/files (teachers in class
 *      groups), mark seen, recall one's own, open a 1-1 chat and the centre inbox. Owner side: view the original,
 *      recall with a reason, suspend and lift chat. The real checks live in the chat / moderation modules; this file
 *      only reads forms and turns results into wording. Message text never reaches a log.
 * @req 4O, 6.5, 7
 */
"use server";
import {
  chatFileRuntime,
  chatRuntime,
  conversationView,
  markRead,
  openCenter,
  openDirect,
  recallMessage,
  releaseChatFile,
  sendAttachment,
  sendMessage,
  viewOriginal,
  type ConversationView,
  type MessageView,
} from "@ttt/domain/chat";
import { liftChatSuspension, moderationRuntime, suspendChat } from "@ttt/domain/moderation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  CHAT_PAGE,
  chatHref,
  FRIENDS_PAGE,
  OVERSIGHT_PAGE,
  RECALL_FAILURE_TEXT,
  sendFailureText,
  SUSPEND_FAILURE_TEXT,
  type RecallFailure,
  type SendFailure,
} from "./chat-messages";
import { requireSession } from "./session";

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(`[web] chat ${label} failed`, error instanceof Error ? error.message : "unknown");
}

const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * [VI] Tải một trang tin: mới nhất (không mốc), cũ hơn `before`. Không xem được thì null.
 * [EN] Loads a page of messages: latest (no cursor) or older than `before`. Null when not viewable.
 * @req 4O
 */
export async function loadThreadAction(
  conversationId: string,
  before?: string,
): Promise<ConversationView | null> {
  const session = await requireSession();
  const at = before ? new Date(before) : null;
  try {
    return await conversationView(chatRuntime(), session, conversationId, {
      before: at && !Number.isNaN(at.getTime()) ? at : null,
    });
  } catch (error) {
    logFailure("load", error);
    return null;
  }
}

/** [VI] Kết quả gửi cho giao diện. / [EN] Send result for the UI. */
export type ChatSendState =
  { ok: true; message: MessageView } | { ok: false; reason: SendFailure; text: string };

const failed = (reason: SendFailure): ChatSendState => ({
  ok: false,
  reason,
  text: sendFailureText(reason),
});

/**
 * [VI] Gửi một tin văn bản. / [EN] Sends a text message.
 * @req 4O, 6.1
 */
export async function sendChatAction(conversationId: string, body: string): Promise<ChatSendState> {
  const session = await requireSession();
  try {
    const result = await sendMessage(chatRuntime(), session, conversationId, body);
    return result.ok ? { ok: true, message: result.message } : failed(result.reason);
  } catch (error) {
    logFailure("send", error);
    return failed("unavailable");
  }
}

/**
 * [VI] GV gửi ảnh/tệp vào nhóm lớp (form có `conversationId`, `file`, `caption`).
 * [EN] A teacher sends an image/file to a class group (form with `conversationId`, `file`, `caption`).
 * @req 4O, 6.1
 */
export async function sendAttachmentAction(form: FormData): Promise<ChatSendState> {
  const session = await requireSession();
  const file = form.get("file");
  try {
    const result = await sendAttachment(chatFileRuntime(), session, text(form, "conversationId"), {
      fileName: file instanceof File ? file.name : "",
      file: file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null,
      caption: text(form, "caption"),
    });
    return result.ok ? { ok: true, message: result.message } : failed(result.reason);
  } catch (error) {
    logFailure("attach", error);
    return failed("unavailable");
  }
}

/**
 * [VI] Đánh dấu đã xem tới hiện tại; có đổi thì làm mới số trên nút Tin nhắn.
 * [EN] Marks seen up to now; refreshes the Messages badge when something changed.
 * @req 4O
 */
export async function markChatReadAction(conversationId: string): Promise<void> {
  const session = await requireSession();
  try {
    if (await markRead(chatRuntime(), session, conversationId)) revalidatePath("/", "layout");
  } catch (error) {
    logFailure("read", error);
  }
}

/** [VI] Kết quả thu hồi cho giao diện. / [EN] Recall result for the UI. */
export type ChatRecallState = { ok: true } | { ok: false; text: string };

/**
 * [VI] Tự thu hồi tin của mình (trong 24 giờ). / [EN] Recalls one's own message (within 24 hours).
 * @req 4O
 */
export async function recallChatAction(messageId: string): Promise<ChatRecallState> {
  const session = await requireSession();
  try {
    const result = await recallMessage(chatRuntime(), session, messageId);
    return result.ok ? { ok: true } : { ok: false, text: RECALL_FAILURE_TEXT[result.reason] };
  } catch (error) {
    logFailure("recall", error);
    return { ok: false, text: RECALL_FAILURE_TEXT.unavailable };
  }
}

/**
 * [VI] Mở chat 1-1 với một người bạn rồi chuyển vào cuộc trò chuyện (form có `userId`).
 * [EN] Opens a 1-1 chat with a friend and goes into it (form with `userId`).
 * @req 4N, 4O
 */
export async function openDirectAction(form: FormData): Promise<void> {
  const session = await requireSession();
  let target: string;
  try {
    const result = await openDirect(chatRuntime(), session, text(form, "userId"));
    target = result.ok ? chatHref(result.conversationId) : `${FRIENDS_PAGE}?loi=${result.reason}`;
  } catch (error) {
    logFailure("open-direct", error);
    target = `${FRIENDS_PAGE}?loi=unavailable`;
  }
  redirect(target);
}

/**
 * [VI] Mở hộp thư Trung tâm của mình (tạo khi chưa có) rồi chuyển vào.
 * [EN] Opens one's centre inbox thread (creating it when missing) and goes into it.
 * @req 4O
 */
export async function openCenterAction(): Promise<void> {
  const session = await requireSession();
  let target: string;
  try {
    const result = await openCenter(chatRuntime(), session);
    target = result.ok ? chatHref(result.conversationId) : `${CHAT_PAGE}?loi=${result.reason}`;
  } catch (error) {
    logFailure("open-center", error);
    target = `${CHAT_PAGE}?loi=unavailable`;
  }
  redirect(target);
}

// ───────────── Chủ TT / Owner ─────────────

/** [VI] Kết quả xem bản gốc. / [EN] Original-view result. */
export type OriginalState = { ok: true; text: string } | { ok: false; text: string };

/**
 * [VI] Chủ TT xem bản gốc của một tin (có audit). / [EN] The owner views a message's original (audited).
 * @req 6.1, 6.5, 7
 */
export async function viewOriginalAction(messageId: string): Promise<OriginalState> {
  const session = await requireSession();
  try {
    const result = await viewOriginal(chatRuntime(), session, messageId);
    if (result.ok) return { ok: true, text: result.text };
    const wording: Record<typeof result.reason, string> = {
      notPermitted: "Chỉ Chủ TT xem được bản gốc.",
      notFound: "Tin này không có bản gốc (đã quá hạn lưu hoặc không tồn tại).",
      unreadable: "Không giải mã được bản gốc. Hãy báo kỹ thuật kiểm tra khóa mã hóa.",
    };
    return { ok: false, text: wording[result.reason] };
  } catch (error) {
    logFailure("original", error);
    return { ok: false, text: "Chưa mở được bản gốc, hãy thử lại sau ít phút." };
  }
}

/** [VI] Trạng thái form của Chủ TT (thu hồi hộ, tạm khóa). / [EN] Owner form state (recall, suspend). */
export interface OwnerFormState {
  attempt: number;
  error: string | null;
}

/** [VI] Quay lại đúng trang sau thao tác (chỉ trang giám sát). / [EN] Back to the right page (oversight pages only). */
function backTo(form: FormData, done: string): string {
  const raw = text(form, "back");
  const base = raw.startsWith(OVERSIGHT_PAGE) && !raw.includes("//") ? raw : OVERSIGHT_PAGE;
  const clean = base.replace(/([?&])xong=[^&]*/g, "$1").replace(/[?&]+$/, "");
  return `${clean}${clean.includes("?") ? "&" : "?"}xong=${done}`;
}

/**
 * [VI] Chủ TT thu hồi hộ một tin kèm lý do (form có `messageId`, `reason`, `back`).
 * [EN] The owner recalls a message with a reason (form with `messageId`, `reason`, `back`).
 * @req 4O, 7
 */
export async function ownerRecallAction(
  previous: OwnerFormState,
  form: FormData,
): Promise<OwnerFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  try {
    const result = await recallMessage(
      chatRuntime(),
      session,
      text(form, "messageId"),
      text(form, "reason"),
    );
    if (!result.ok) {
      return { attempt, error: RECALL_FAILURE_TEXT[result.reason as RecallFailure] };
    }
  } catch (error) {
    logFailure("owner-recall", error);
    return { attempt, error: RECALL_FAILURE_TEXT.unavailable };
  }
  revalidatePath(OVERSIGHT_PAGE, "layout");
  redirect(backTo(form, "da-thu-hoi"));
}

/**
 * [VI] Chủ TT tạm khóa chat của một người (form có `userId`, `days`, `reason`, `back`).
 * [EN] The owner suspends someone's chat (form with `userId`, `days`, `reason`, `back`).
 * @req 6.5, 7
 */
export async function suspendChatAction(
  previous: OwnerFormState,
  form: FormData,
): Promise<OwnerFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  try {
    const result = await suspendChat(moderationRuntime(), session, text(form, "userId"), {
      days: text(form, "days"),
      reason: text(form, "reason"),
    });
    if (!result.ok) return { attempt, error: SUSPEND_FAILURE_TEXT[result.reason] ?? null };
  } catch (error) {
    logFailure("suspend", error);
    return { attempt, error: SUSPEND_FAILURE_TEXT.unavailable ?? null };
  }
  revalidatePath(OVERSIGHT_PAGE, "layout");
  redirect(backTo(form, "da-khoa"));
}

/**
 * [VI] Chủ TT cho hiện một tệp bị bộ quét giữ lại (form có `messageId`, `back`; G5-04).
 * [EN] The owner releases a file the scanner held (form with `messageId`, `back`; G5-04).
 * @req 6.3.6, 7
 */
export async function releaseFileAction(form: FormData): Promise<void> {
  const session = await requireSession();
  let target: string;
  try {
    const result = await releaseChatFile(chatRuntime(), session, text(form, "messageId"));
    target = result.ok
      ? backTo(form, "da-hien-tep")
      : `${OVERSIGHT_PAGE}?loi=${result.reason === "forbidden" ? "notPermitted" : "fileNotHeld"}`;
  } catch (error) {
    logFailure("release-file", error);
    target = `${OVERSIGHT_PAGE}?loi=unavailable`;
  }
  revalidatePath(OVERSIGHT_PAGE, "layout");
  redirect(target);
}

/**
 * [VI] Chủ TT mở lại chat sớm (form có `userId`, `back`). / [EN] The owner lifts a suspension early.
 * @req 6.5, 7
 */
export async function liftSuspensionAction(form: FormData): Promise<void> {
  const session = await requireSession();
  let target: string;
  try {
    const result = await liftChatSuspension(moderationRuntime(), session, text(form, "userId"));
    target = result.ok ? backTo(form, "da-mo-khoa") : `${OVERSIGHT_PAGE}?loi=${result.reason}`;
  } catch (error) {
    logFailure("lift", error);
    target = `${OVERSIGHT_PAGE}?loi=unavailable`;
  }
  revalidatePath(OVERSIGHT_PAGE, "layout");
  redirect(target);
}
