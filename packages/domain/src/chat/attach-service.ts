/**
 * [VI] Ảnh và tệp trong chat (mục 4O, G3-13, G5-04):
 *      - G3-13 chỉ cho GV gửi trong nhóm lớp. Từ G5-04 (đã có bộ quét) ai gửi tin được ở đâu thì gửi ảnh/tệp được ở đó.
 *      - Mỗi tệp tạo một yêu cầu quét OCR/QR (`scans.requestScan`, cùng transaction với tin). Trong lúc quét, chỉ người
 *        gửi và Chủ TT mở được tệp; người khác thấy "đang kiểm tra". Kết quả về qua `scan.completed`
 *        (`applyFileScan`): sạch thì hiện; có liên lạc thì gắn cờ OCR_HIT, phát `message.flagged` (tính vi phạm) và giữ
 *        ẩn chờ Chủ TT duyệt; quét lỗi thì giữ ẩn chờ duyệt (không tính vi phạm). Chủ TT cho hiện tệp ở trang giám sát.
 *      - Kiểm tệp như tài liệu lớp (loại theo nội dung, ≤ 20 MB). Tên tệp và chú thích được che liên lạc (mục 6.1); bản gốc
 *        (chú thích + tên tệp gốc khi bị che) được mã hóa như tin văn bản. Tin bị gắn cờ thì phát `message.flagged`.
 *      - Ghi tệp lên kho S3 trước, rồi ghi tin trong một transaction; lỗi DB thì xóa tệp.
 *      - Link xem tệp là link tạm, chỉ cho thành viên (hoặc Chủ TT); tin đã thu hồi không mở được.
 * [EN] Images and files in chat (section 4O, G3-13, G5-04):
 *      - G3-13 let only teachers attach, in class groups. From G5-04 (the scanner exists) anyone may attach wherever
 *        they may send.
 *      - Each file gets an OCR/QR scan request (`scans.requestScan`, in the message's transaction). While scanning,
 *        only the sender and the owner can open it; others see "being checked". The outcome comes back through
 *        `scan.completed` (`applyFileScan`): clean shows it; a contact flags OCR_HIT, emits `message.flagged` (a
 *        violation) and keeps it hidden for the owner; a failed scan keeps it hidden for review (no violation). The
 *        owner releases files on the oversight page.
 *      - Files are checked like class materials (content-sniffed, ≤ 20 MB). File names and captions are contact-masked
 *        (section 6.1); the original (caption + original file name when masked) is sealed like text. Flagged
 *        messages emit `message.flagged`.
 *      - The file goes to S3 first, then the message in one transaction; a DB failure deletes the file.
 *      - File links are temporary, for members (or the owner) only; recalled messages cannot be opened.
 * @req 4O, 6.1, 6.5
 */
import { randomUUID } from "node:crypto";
import { guardText } from "@ttt/contact-guard";
import { sealSecret } from "@ttt/crypto";
import { can } from "@ttt/policy";
import { toActor, type SessionView } from "../accounts";
import { emitEvent, uuidv7 } from "../kernel/events";
import type { FileStore } from "../kernel/file-store";
import { checkMaterialFile, tidyFileName } from "../materials";
import { requestScan } from "../scans";
import * as repo from "./repo";
import { CHAT_LIMITS, mergeFlags, type MessageFlagId, type SendBlocker } from "./rules";
import {
  isChatId,
  queueMessagePush,
  sendState,
  signal,
  toMessageView,
  viewerRole,
  type ChatDeps,
  fileStateOf,
  type MessageView,
} from "./service";

/** [VI] Phụ thuộc khi gửi tệp: thêm kho tệp. / [EN] Attachment dependencies: adds the file store. */
export interface ChatFileDeps extends ChatDeps {
  files: FileStore;
}

/** [VI] Kết quả gửi tệp. / [EN] Attachment send result. */
export type AttachResult =
  | { ok: true; message: MessageView }
  | {
      ok: false;
      reason:
        SendBlocker | "notFound" | "tooLong" | "file_missing" | "file_too_large" | "file_type";
    };

/**
 * [VI] Gửi một ảnh/tệp (kèm chú thích tùy chọn); tệp ẩn với người khác tới khi quét xong.
 * [EN] Sends one image/file (optional caption); the file stays hidden from others until scanned.
 * @req 4O, 6.1, 6.3.6, 6.5
 */
export async function sendAttachment(
  deps: ChatFileDeps,
  session: SessionView,
  conversationId: string,
  input: { fileName: string; file: Uint8Array | null; caption?: unknown },
): Promise<AttachResult> {
  if (!isChatId(conversationId)) return { ok: false, reason: "notFound" };
  const now = deps.now();
  const conversation = await repo.findConversation(deps.db, conversationId);
  if (!conversation) return { ok: false, reason: "notFound" };
  const role = await viewerRole(deps.db, session, conversation, now);
  if (!role) return { ok: false, reason: "notFound" };
  const state = await sendState(deps.db, session, conversation, role, now);
  if (!state.canSend) return { ok: false, reason: state.blocker ?? "notMember" };

  const caption = typeof input.caption === "string" ? input.caption.trim() : "";
  if (Array.from(caption).length > CHAT_LIMITS.bodyMax) return { ok: false, reason: "tooLong" };
  const checked = checkMaterialFile(input.file, input.fileName);
  if (!checked.ok) return { ok: false, reason: checked.reason };
  const bytes = input.file ?? new Uint8Array();

  const name = tidyFileName(input.fileName, checked.extension);
  const guardedName = guardText(name);
  const guardedCaption = guardText(caption);
  const flags: MessageFlagId[] = mergeFlags(guardedName.flags, guardedCaption.flags);
  const original = guardedName.masked ? `${caption}\n[Tên tệp gốc: ${name}]`.trim() : caption;
  const id = uuidv7(now);
  const key = `chat/${conversationId}/${randomUUID()}.${checked.extension}`;
  await deps.files.put(key, bytes, checked.type);
  try {
    const row = await deps.transact(async (tx) => {
      const message = await repo.insertMessage(tx, {
        id,
        conversationId,
        senderId: session.user.id,
        kind: checked.kind === "image" ? "IMAGE" : "FILE",
        body: guardedCaption.text,
        originalBox: original ? sealSecret(original, deps.chatKey, id) : null,
        flags,
        fileKey: key,
        fileName: guardedName.text.slice(0, 200),
        fileMime: checked.type,
        fileSize: bytes.byteLength,
        fileScan: "PENDING",
        createdAt: now,
      });
      await requestScan(tx, {
        subjectType: "chatMessage",
        subjectId: id,
        fileKey: key,
        contentType: checked.type,
        fileName: name,
      });
      await repo.touchConversation(tx, conversationId, now);
      await repo.markMemberRead(tx, conversationId, session.user.id, now);
      if (flags.length > 0) {
        await emitEvent(tx, {
          type: "message.flagged",
          aggregateId: id,
          payload: {
            messageId: id,
            conversationId,
            senderUserId: session.user.id,
            phoneMasked: flags.includes("PHONE_MASKED"),
            contactMasked: flags.includes("CONTACT_MASKED"),
            suspicious: flags.includes("SUSPICIOUS"),
            ocrHit: false,
            joined: false,
            flaggedAt: now.toISOString(),
          },
          actor: { kind: "user", id: session.user.id },
          occurredAt: now,
        });
      }
      await queueMessagePush(tx, conversation, session, role);
      return message;
    });
    await signal(deps, { type: "message", conversationId, messageId: id });
    const names = new Map([[session.user.id, session.user.displayName]]);
    return {
      ok: true,
      message: toMessageView(row, session.user.id, names, {
        staffAlias: false,
        staffIds: new Set(),
        now,
      }),
    };
  } catch (error) {
    await deps.files.delete(key).catch(() => undefined);
    throw error;
  }
}

/** [VI] Kết quả lấy link tệp. / [EN] File link result. */
export type AttachmentLinkResult = { ok: true; url: string } | { ok: false; reason: "notFound" };

/**
 * [VI] Link tạm để xem/tải tệp của một tin: chỉ thành viên cuộc trò chuyện hoặc Chủ TT; tin đã thu hồi thì không; tệp
 *      đang quét hoặc bị giữ thì chỉ người gửi và Chủ TT.
 * [EN] A temporary link to view/download a message's file: members or the owner only; never for recalled messages; a
 *      file being scanned or held opens only for its sender and the owner.
 * @req 4O, 6.5
 */
export async function attachmentLink(
  deps: ChatFileDeps,
  session: SessionView,
  messageId: string,
): Promise<AttachmentLinkResult> {
  if (!isChatId(messageId)) return { ok: false, reason: "notFound" };
  const now = deps.now();
  const message = await repo.findMessage(deps.db, messageId);
  if (!message?.fileKey || message.recalledAt) return { ok: false, reason: "notFound" };
  const conversation = await repo.findConversation(deps.db, message.conversationId);
  if (!conversation) return { ok: false, reason: "notFound" };
  const member = (await viewerRole(deps.db, session, conversation, now)) !== null;
  const owner = can(toActor(session, now), "chat.readOthers").allowed;
  if (!member && !owner) return { ok: false, reason: "notFound" };
  // [VI] Tệp chưa quét xong hoặc bị giữ: chỉ người gửi và Chủ TT mở được (G5-04).
  // [EN] A file not yet scanned or held: only the sender and the owner may open it (G5-04).
  const shown = fileStateOf(message.fileScan) === "ready";
  if (!shown && !owner && message.senderId !== session.user.id) {
    return { ok: false, reason: "notFound" };
  }
  const url = await deps.files.signedUrl(message.fileKey, {
    downloadName: message.fileName ?? "tep-dinh-kem",
  });
  return { ok: true, url };
}
