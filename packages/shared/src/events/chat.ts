/**
 * [VI] Hợp đồng sự kiện của module chat (ADR-0003, G3-12). Payload chỉ có mã, cờ dạng boolean và thời điểm; không bao
 *      giờ có nội dung tin (ADR-0003 mục 6). Mọi schema đều `.strict()`.
 * [EN] Event contracts of the chat module (ADR-0003, G3-12). Payloads carry ids, boolean flags and a timestamp only;
 *      never message content (ADR-0003 section 6). Every schema is `.strict()`.
 * @req 6.3, 6.5
 * @see ADR-0003
 */
import { z } from "zod";

/**
 * [VI] Một tin bị gắn cờ (mục 6.5): che SĐT, che liên lạc khác, đáng ngờ, OCR trúng, hoặc bị che lại khi ghép nhiều tin.
 *      Cờ là boolean riêng (payload sự kiện không chứa mảng).
 * [EN] A message was flagged (section 6.5): phone masked, other contact masked, suspicious, OCR hit, or re-masked by a
 *      multi-message join. Flags are separate booleans (event payloads carry no arrays).
 */
export const MessageFlaggedV1 = z.strictObject({
  messageId: z.uuid(),
  conversationId: z.uuid(),
  senderUserId: z.uuid(),
  phoneMasked: z.boolean(),
  contactMasked: z.boolean(),
  suspicious: z.boolean(),
  ocrHit: z.boolean(),
  joined: z.boolean(),
  flaggedAt: z.iso.datetime(),
});
