/**
 * [VI] Hợp đồng sự kiện của module scans (G5-01, mục 6.3.6). Payload chỉ có ID và enum: văn bản trích từ ảnh/file
 *      không bao giờ đi theo sự kiện (ADR-0003 mục 6). Mọi schema đều `.strict()`.
 * [EN] Event contracts of the scans module (G5-01, section 6.3.6). Payloads carry only IDs and enums: text taken
 *      from an image or file never travels with an event (ADR-0003 section 6). Every schema is `.strict()`.
 * @req 6.3.6, 11
 * @see ADR-0003
 */
import { z } from "zod";

const Id = z.uuid();

/**
 * [VI] Loại đối tượng được quét: ảnh đại diện và ảnh/tệp gửi trong chat (G5-04).
 * [EN] Kinds of scanned subjects: avatars and images/files sent in chat (G5-04).
 */
export const SCAN_SUBJECTS = ["profilePhoto", "chatMessage"] as const;

/** [VI] Kết luận của một lần quét. / [EN] The verdict of one scan. */
export const SCAN_VERDICTS = ["clean", "hit", "failed"] as const;

/**
 * [VI] Loại phát hiện: SĐT, email, `@tên`/ID, link liên lạc, liên lạc mã hóa (Base64/hex), mã QR, liên lạc trong tên
 *      file, file không đọc được chữ.
 * [EN] Finding kinds: phone, email, handle/ID, contact link, encoded contact (Base64/hex), QR code, contact in the file
 *      name, file without readable text.
 */
export const SCAN_FINDINGS = [
  "phone",
  "email",
  "handle",
  "link",
  "encoded",
  "qr",
  "file_name",
  "unreadable",
] as const;

/** [VI] Đã quét xong một file. / [EN] A file finished scanning. */
export const ScanCompletedV1 = z.strictObject({
  scanId: Id,
  subjectType: z.enum(SCAN_SUBJECTS),
  subjectId: Id,
  verdict: z.enum(SCAN_VERDICTS),
  findings: z.array(z.enum(SCAN_FINDINGS)).max(SCAN_FINDINGS.length),
});
