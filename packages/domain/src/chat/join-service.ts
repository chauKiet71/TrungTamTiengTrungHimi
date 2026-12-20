/**
 * [VI] Ghép nhiều tin (mục 6.3.4, G3-08): SĐT bị tách qua nhiều tin liên tiếp (ví dụ "0912" → "345" → "678") được phát
 *      hiện bằng cách ghép tối đa 5 tin văn bản gần nhất của cùng người gửi trong 10 phút, rồi che lại phần số ở mọi tin
 *      liên quan và gắn cờ PHONE_MASKED. Chạy trong transaction gửi tin.
 *      - Ghép trên bản đã che của từng tin (không giải mã bản gốc) nên không bao giờ làm lộ lại phần đã che trước đó.
 *      - Tin đã thu hồi, ảnh/file và tin quá 10 phút không tính.
 * [EN] Multi-message join (section 6.3.4, G3-08): a phone split across consecutive messages (e.g. "0912" → "345" →
 *      "678") is caught by joining the sender's last 5 text messages within 10 minutes, then the digit part of every
 *      involved message is re-masked and flagged PHONE_MASKED. Runs inside the send transaction.
 *      - Joins the already-masked bodies (originals are never decrypted), so nothing masked earlier can resurface.
 *      - Recalled messages, images/files and messages older than 10 minutes are left out.
 * @req 6.3, 6.5
 */
import { detectAcross } from "@ttt/contact-guard";
import type { TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import { CHAT_LIMITS, mergeFlags } from "./rules";

/** [VI] Tin vừa che lại do ghép. / [EN] A message re-masked by the join. */
export interface RemaskedMessage {
  id: string;
  body: string;
}

/**
 * [VI] Ghép các tin gần đây của người gửi, che lại SĐT bị tách và trả về các tin đã đổi (để báo realtime "update").
 * [EN] Joins the sender's recent messages, re-masks a split phone and returns the changed messages (for an
 *      "update" realtime signal).
 * @req 6.3, 6.5
 */
export async function joinSplitContacts(
  tx: TxClient,
  input: { conversationId: string; senderId: string; now: Date },
): Promise<RemaskedMessage[]> {
  const since = new Date(input.now.getTime() - CHAT_LIMITS.joinWindowMinutes * 60_000);
  const recent = await repo.recentBySender(
    tx,
    input.conversationId,
    input.senderId,
    since,
    CHAT_LIMITS.joinCount,
  );
  if (recent.length < 2) return [];
  const ordered = [...recent].reverse();
  const result = detectAcross(ordered.map((row) => row.body));
  if (!result.matched) return [];
  const changed: RemaskedMessage[] = [];
  for (const index of result.messages) {
    const row = ordered[index];
    const body = result.texts[index];
    if (!row || body === undefined) continue;
    const flags = mergeFlags(row.flags, ["PHONE_MASKED"]);
    if (body === row.body && flags.length === row.flags.length) continue;
    await repo.remaskMessage(tx, row.id, { body, flags, at: input.now });
    changed.push({ id: row.id, body });
  }
  return changed;
}
