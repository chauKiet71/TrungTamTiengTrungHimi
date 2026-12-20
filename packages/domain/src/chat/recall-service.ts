/**
 * [VI] Thu hồi tin (mục 4O, G3-10):
 *      - Người gửi tự thu hồi tin của mình trong 24 giờ, không cần lý do.
 *      - Chủ trung tâm thu hồi hộ bất kỳ tin nào, bắt buộc lý do (5–300 ký tự) và ghi audit.
 *      - Sau khi thu hồi, mọi người chỉ thấy câu "Tin nhắn đã được thu hồi", ảnh/file bị ẩn; bản gốc mã hóa vẫn giữ để
 *        Chủ TT xem khi cần (G3-12). Tin được gắn cờ RECALLED và app realtime nhận tín hiệu "update".
 * [EN] Message recall (section 4O, G3-10):
 *      - Senders recall their own messages within 24 hours, no reason needed.
 *      - The owner recalls any message with a mandatory reason (5–300 chars), audited.
 *      - After a recall everyone sees only "Tin nhắn đã được thu hồi", images/files hidden; the sealed original is kept
 *        for the owner (G3-12). The message gets the RECALLED flag and the realtime app an "update" signal.
 * @req 4O, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, type SessionView } from "../accounts";
import * as repo from "./repo";
import { mergeFlags, ownRecallOpen, parseRecallReason } from "./rules";
import { isChatId, signal, type ChatDeps } from "./service";

/** [VI] Kết quả thu hồi. / [EN] Recall result. */
export type RecallResult =
  | { ok: true }
  | {
      ok: false;
      reason: "notFound" | "notPermitted" | "tooLate" | "reasonRequired" | "alreadyRecalled";
    };

/**
 * [VI] Thu hồi một tin: của mình trong 24 giờ, hoặc Chủ TT thu hồi hộ kèm lý do (có audit). Bản gốc không bị xóa.
 * [EN] Recalls a message: one's own within 24 hours, or the owner on someone's behalf with a reason (audited). The
 *      original is never deleted.
 * @req 4O, 7
 */
export async function recallMessage(
  deps: ChatDeps,
  session: SessionView,
  messageId: string,
  rawReason?: unknown,
): Promise<RecallResult> {
  if (!isChatId(messageId)) return { ok: false, reason: "notFound" };
  const now = deps.now();
  const actor = toActor(session, now);
  const message = await repo.findMessage(deps.db, messageId);
  if (!message) return { ok: false, reason: "notFound" };
  if (message.recalledAt) return { ok: false, reason: "alreadyRecalled" };
  const flags = mergeFlags(message.flags, ["RECALLED"]);

  const mine = message.senderId === session.user.id;
  const ownAllowed =
    mine &&
    can(actor, "message.recallOwn", { ownerUserId: message.senderId }).allowed &&
    ownRecallOpen(message.createdAt, now);
  const any = can(actor, "message.recallAny").allowed;

  if (ownAllowed) {
    const changed = await repo.recallMessage(deps.db, messageId, {
      at: now,
      byId: session.user.id,
      reason: null,
      flags,
    });
    if (changed === 0) return { ok: false, reason: "alreadyRecalled" };
  } else {
    if (!any) return { ok: false, reason: mine ? "tooLate" : "notPermitted" };
    const reason = parseRecallReason(rawReason);
    if (!reason) return { ok: false, reason: "reasonRequired" };
    const changed = await deps.transact(async (tx) => {
      const count = await repo.recallMessage(tx, messageId, {
        at: now,
        byId: session.user.id,
        reason,
        flags,
      });
      if (count === 0) return 0;
      await recordAudit(tx, {
        actor: {
          kind: "user",
          userId: session.user.id,
          role: session.user.roles[0] ?? "OWNER",
        },
        action: "message.recalled",
        resource: { type: "Message", id: messageId },
        metadata: { conversationId: message.conversationId, senderId: message.senderId },
      });
      return count;
    });
    if (changed === 0) return { ok: false, reason: "alreadyRecalled" };
  }
  await signal(deps, {
    type: "update",
    conversationId: message.conversationId,
    messageId,
  });
  return { ok: true };
}
