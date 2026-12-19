/**
 * [VI] Luật chung cho file giấy tờ tải lên (scan phiếu đồng ý G1-10, hợp đồng và bằng cấp GV G2-02): chỉ nhận PDF, JPEG,
 *      PNG, WebP tới 10 MB, xét loại file theo các byte đầu chứ không tin đuôi file hay loại trình duyệt gửi.
 * [EN] Shared rules for uploaded documents (consent scans G1-10, teacher contracts and certificates G2-02): only PDF,
 *      JPEG, PNG or WebP up to 10 MB, with the type judged by the first bytes, never by the extension or the type the
 *      browser sends.
 * @req 3A, 3C, 9
 */

/** [VI] Dung lượng tối đa của một file giấy tờ. / [EN] Maximum size of one document file. */
export const MAX_SCAN_BYTES = 10 * 1024 * 1024;

/** [VI] Loại file giấy tờ nhận được. / [EN] Accepted document file types. */
export type ScanType = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";

/** [VI] Đuôi file theo loại. / [EN] File extension per type. */
export const SCAN_EXTENSION: Record<ScanType, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

/**
 * [VI] Nhận loại file theo các byte đầu (PDF, JPEG, PNG, WebP). Đuôi file hay loại trình duyệt gửi đều có thể giả.
 * [EN] Detects the file type from its first bytes (PDF, JPEG, PNG, WebP). Extensions and browser-sent types can lie.
 * @req 3A, 3C, 9
 */
export function sniffScanType(bytes: Uint8Array): ScanType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }
  return null;
}

/** [VI] Kiểm một file tải lên. / [EN] Checks one uploaded file. */
export type DocumentCheck =
  | { ok: true; type: ScanType; extension: string }
  | { ok: false; reason: "file_missing" | "file_too_large" | "file_type" };

/**
 * [VI] Kiểm file giấy tờ: có nội dung, không quá 10 MB, đúng loại. / [EN] Checks a document: not empty, ≤ 10 MB, allowed type.
 * @req 3A, 3C, 9
 */
export function checkDocument(file: Uint8Array | null): DocumentCheck {
  if (!file || file.byteLength === 0) return { ok: false, reason: "file_missing" };
  if (file.byteLength > MAX_SCAN_BYTES) return { ok: false, reason: "file_too_large" };
  const type = sniffScanType(file);
  if (!type) return { ok: false, reason: "file_type" };
  return { ok: true, type, extension: SCAN_EXTENSION[type] };
}
