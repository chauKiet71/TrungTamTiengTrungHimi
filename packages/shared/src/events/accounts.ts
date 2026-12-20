/**
 * [VI] Hợp đồng sự kiện của module accounts (ADR-0003, G2-13). Payload chỉ có ID và enum: lý do từ chối ảnh do người
 *      duyệt gõ tay nên không đi theo sự kiện (ADR-0003 mục 6). Mọi schema đều `.strict()`.
 * [EN] Event contracts of the accounts module (ADR-0003, G2-13). Payloads carry only IDs and enums: the reviewer's typed
 *      reject reason never travels with the event (ADR-0003 section 6). Every schema is `.strict()`.
 * @req 6.1, 11
 * @see ADR-0003
 */
import { z } from "zod";

const Id = z.uuid();

/** [VI] Kết quả duyệt ảnh đại diện. / [EN] Avatar review outcomes. */
export const PHOTO_DECISIONS = ["approved", "rejected"] as const;

/** [VI] Chủ TT/Giáo vụ vừa duyệt hoặc từ chối một ảnh đại diện. / [EN] An admin approved or rejected an avatar. */
export const ProfilePhotoReviewedV1 = z.strictObject({
  photoId: Id,
  userId: Id,
  decision: z.enum(PHOTO_DECISIONS),
});

/**
 * [VI] HV/GV vừa gửi ảnh đại diện mới, ảnh cần quét OCR/QR (G5-04). Ảnh admin tự duyệt nên không phát.
 * [EN] A student/teacher submitted a new avatar that needs an OCR/QR scan (G5-04). Admin photos are auto-approved, so
 *      they emit nothing.
 */
export const ProfilePhotoSubmittedV1 = z.strictObject({
  photoId: Id,
  userId: Id,
});
