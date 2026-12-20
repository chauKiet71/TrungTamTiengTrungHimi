/**
 * [VI] Kết quả quét tệp chat (mục 6.3.6, G5-04):
 *      - Consumer `chat.applyFileScan` nghe `scan.completed` của tệp chat: sạch thì tệp hiện cho mọi người; có liên lạc
 *        (SĐT, QR, email…) thì thêm cờ OCR_HIT, giữ ẩn và phát `message.flagged` (ocrHit) để moderation đếm vi phạm;
 *        quét lỗi (file hỏng, không đọc được) thì giữ ẩn chờ Chủ TT, không tính vi phạm. Idempotent: chỉ đổi khi tệp còn
 *        đang quét.
 *      - Chủ TT cho hiện một tệp bị giữ (`releaseChatFile`), có ghi audit. Cờ OCR_HIT vẫn giữ làm bằng chứng.
 * [EN] Chat file scan outcomes (section 6.3.6, G5-04):
 *      - The `chat.applyFileScan` consumer listens to `scan.completed` for chat files: clean shows the file to
 *        everyone; a contact (phone, QR, email…) adds the OCR_HIT flag, keeps it hidden and emits `message.flagged`
 *        (ocrHit) so moderation counts a violation; a failed scan (corrupt, unreadable) keeps it hidden for the owner,
 *        with no violation. Idempotent: it only changes a file still being scanned.
 *      - The owner releases a held file (`releaseChatFile`), audited. The OCR_HIT flag stays as evidence.
 * @req 4O, 6.3.6, 6.5, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, type SessionView } from "../accounts";
import { defineConsumer } from "../kernel/consumers";
import { emitEvent } from "../kernel/events";
import type { TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import { mergeFlags } from "./rules";
import { isChatId, signal, type ChatDeps } from "./service";

/**
 * [VI] Áp kết quả quét vào tin có tệp. Trả false khi tin không còn chờ quét (đã áp rồi, hoặc tin không có tệp).
 * [EN] Applies a scan outcome to a message's file. False when the message no longer waits for a scan.
 * @req 6.3.6, 6.5
 */
export async function applyFileScan(
  tx: TxClient,
  input: { messageId: string; verdict: "clean" | "hit" | "failed"; at: Date },
): Promise<boolean> {
  const message = await repo.findMessage(tx, input.messageId);
  if (message?.fileScan !== "PENDING") return false;
  if (input.verdict !== "hit") {
    const to = input.verdict === "clean" ? "CLEAN" : "FAILED";
    return (await repo.setFileScan(tx, message.id, { from: ["PENDING"], to })) === 1;
  }
  const flags = mergeFlags(message.flags, ["OCR_HIT"]);
  const changed = await repo.setFileScan(tx, message.id, { from: ["PENDING"], to: "HIT", flags });
  if (changed === 0) return false;
  await emitEvent(tx, {
    type: "message.flagged",
    aggregateId: message.id,
    payload: {
      messageId: message.id,
      conversationId: message.conversationId,
      senderUserId: message.senderId,
      phoneMasked: flags.includes("PHONE_MASKED"),
      contactMasked: flags.includes("CONTACT_MASKED"),
      suspicious: flags.includes("SUSPICIOUS"),
      ocrHit: true,
      joined: false,
      flaggedAt: input.at.toISOString(),
    },
    actor: { kind: "system", id: "chat.applyFileScan" },
    occurredAt: input.at,
  });
  return true;
}

/** [VI] Tệp chat quét xong: áp kết quả. / [EN] A chat file was scanned: apply the outcome. */
export const applyFileScanConsumer = defineConsumer({
  name: "chat.applyFileScan",
  type: "scan.completed",
  version: 1,
  handle: async (tx, event) => {
    if (event.payload.subjectType !== "chatMessage") return;
    await applyFileScan(tx, {
      messageId: event.payload.subjectId,
      verdict: event.payload.verdict,
      at: new Date(event.occurredAt),
    });
  },
});

/** [VI] Kết quả cho hiện tệp. / [EN] Release result. */
export type ReleaseFileResult = { ok: true } | { ok: false; reason: "forbidden" | "notFound" };

/**
 * [VI] Chủ TT cho hiện một tệp bị giữ (bộ quét gắn cờ hoặc không đọc được). Ghi audit `chat.fileReleased`.
 * [EN] The owner releases a held file (flagged or unreadable by the scanner). Audits `chat.fileReleased`.
 * @req 6.3.6, 7
 */
export async function releaseChatFile(
  deps: ChatDeps,
  session: SessionView,
  messageId: string,
): Promise<ReleaseFileResult> {
  const now = deps.now();
  if (!can(toActor(session, now), "chat.readOthers").allowed) {
    return { ok: false, reason: "forbidden" };
  }
  if (!isChatId(messageId)) return { ok: false, reason: "notFound" };
  const released = await deps.transact(async (tx) => {
    const message = await repo.findMessage(tx, messageId);
    if (!message || message.recalledAt) return null;
    const changed = await repo.setFileScan(tx, messageId, { from: ["HIT", "FAILED"], to: "CLEAN" });
    if (changed === 0) return null;
    await recordAudit(tx, {
      actor: { kind: "user", userId: session.user.id, role: session.user.roles[0] ?? "OWNER" },
      action: "chat.fileReleased",
      resource: { type: "Message", id: messageId },
      metadata: { conversationId: message.conversationId, scan: message.fileScan },
    });
    return message.conversationId;
  });
  if (!released) return { ok: false, reason: "notFound" };
  await signal(deps, { type: "message", conversationId: released, messageId });
  return { ok: true };
}
