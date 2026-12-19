/**
 * [VI] Luật thuần của tài liệu học tập (3H, G2-08):
 *      - Loại file nhận: PDF, ảnh JPG/PNG/WebP, Word/Excel/PowerPoint (DOCX/XLSX/PPTX), âm thanh MP3/M4A cho bài
 *        nghe; tối đa 20 MB. Loại file xét theo các byte đầu (Office và M4A xét thêm đuôi vì cùng vỏ ZIP/MP4).
 *      - Tên bắt buộc (≤120 ký tự), mô tả không bắt buộc (≤500).
 *      - Lớp đang tuyển/đang học: xem và tải lên được. Lớp đã kết thúc: chỉ xem, trong 90 ngày từ ngày kết thúc
 *        (mục 5). Lớp đã hủy hoặc quá 90 ngày: thành viên không xem được nữa.
 * [EN] Pure rules for learning materials (3H, G2-08):
 *      - Accepted files: PDF, JPG/PNG/WebP images, Word/Excel/PowerPoint (DOCX/XLSX/PPTX), MP3/M4A audio for
 *        listening; up to 20 MB. The type is judged by the first bytes (Office and M4A also check the extension, as
 *        they share ZIP/MP4 containers).
 *      - Title required (≤120 chars), description optional (≤500).
 *      - Recruiting/active classes: view and upload. Ended classes: view only, for 90 days after the end day
 *        (section 5). Cancelled classes or past 90 days: members can no longer view.
 * @req 3H, 5, 9
 */
import { sniffScanType } from "../kernel/documents";

/** [VI] Giới hạn. / [EN] Limits. */
export const MATERIAL_LIMITS = {
  maxBytes: 20 * 1024 * 1024,
  titleMax: 120,
  descriptionMax: 500,
  fileNameMax: 120,
  /** [VI] Số ngày còn xem được sau khi lớp kết thúc. / [EN] Days still viewable after the class ends. */
  keepDays: 90,
  /** [VI] Số lớp tối đa trên trang tổng hợp. / [EN] Max classes on the overview page. */
  maxClasses: 100,
} as const;

/** [VI] Nhóm file để chọn biểu tượng. / [EN] File groups for icons. */
export type MaterialKind = "pdf" | "image" | "doc" | "sheet" | "slides" | "audio";

/** [VI] Loại file nhận: kiểu MIME → đuôi và nhóm. / [EN] Accepted types: MIME → extension and group. */
export const MATERIAL_TYPES = {
  "application/pdf": { extension: "pdf", kind: "pdf" },
  "image/jpeg": { extension: "jpg", kind: "image" },
  "image/png": { extension: "png", kind: "image" },
  "image/webp": { extension: "webp", kind: "image" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    extension: "docx",
    kind: "doc",
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    extension: "xlsx",
    kind: "sheet",
  },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    extension: "pptx",
    kind: "slides",
  },
  "audio/mpeg": { extension: "mp3", kind: "audio" },
  "audio/mp4": { extension: "m4a", kind: "audio" },
} as const satisfies Record<string, { extension: string; kind: MaterialKind }>;

/** [VI] Kiểu MIME nhận được. / [EN] Accepted MIME type. */
export type MaterialType = keyof typeof MATERIAL_TYPES;

/** [VI] Chuỗi `accept` cho ô chọn file. / [EN] The file input's `accept` string. */
export const MATERIAL_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.mp3,.m4a";

const OFFICE_BY_EXTENSION: Record<string, MaterialType> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

/**
 * [VI] Đuôi file (chữ thường, không dấu chấm), rỗng nếu không có. / [EN] Lower-case extension without the dot.
 * @req 3H
 */
export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

/**
 * [VI] Nhận loại file theo nội dung: PDF/ảnh theo chữ ký; ZIP + đuôi docx/xlsx/pptx; MP3 theo thẻ ID3 hoặc khung MPEG;
 *      M4A theo hộp "ftyp" + đuôi m4a. Không tin loại trình duyệt gửi.
 * [EN] Detects the type from content: PDF/images by signature; ZIP + docx/xlsx/pptx extension; MP3 by ID3 tag or MPEG
 *      frame; M4A by the "ftyp" box + m4a extension. Never trusts the browser-sent type.
 * @req 3H, 9
 */
export function sniffMaterial(bytes: Uint8Array, fileName: string): MaterialType | null {
  const scan = sniffScanType(bytes);
  if (scan) return scan;
  const extension = extensionOf(fileName);
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return OFFICE_BY_EXTENSION[extension] ?? null;
  if (startsWith(bytes, [0x49, 0x44, 0x33])) return "audio/mpeg";
  const first = bytes[0];
  const second = bytes[1];
  if (first === 0xff && second !== undefined && (second & 0xe0) === 0xe0) return "audio/mpeg";
  if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4) && extension === "m4a") return "audio/mp4";
  return null;
}

/** [VI] Kết quả kiểm file. / [EN] File check result. */
export type MaterialFileCheck =
  | { ok: true; type: MaterialType; extension: string; kind: MaterialKind }
  | { ok: false; reason: "file_missing" | "file_too_large" | "file_type" };

/**
 * [VI] Kiểm file tài liệu: có nội dung, ≤20 MB, đúng loại. / [EN] Checks a material file: non-empty, ≤20 MB, allowed.
 * @req 3H, 9
 */
export function checkMaterialFile(bytes: Uint8Array | null, fileName: string): MaterialFileCheck {
  if (!bytes || bytes.byteLength === 0) return { ok: false, reason: "file_missing" };
  if (bytes.byteLength > MATERIAL_LIMITS.maxBytes) return { ok: false, reason: "file_too_large" };
  const type = sniffMaterial(bytes, fileName);
  if (!type) return { ok: false, reason: "file_type" };
  return { ok: true, type, ...MATERIAL_TYPES[type] };
}

/**
 * [VI] Nhóm của một kiểu MIME (kiểu lạ coi như PDF). / [EN] The group of a MIME type (unknown types count as PDF).
 * @req 3H
 */
export function materialKindOf(contentType: string): MaterialKind {
  return contentType in MATERIAL_TYPES ? MATERIAL_TYPES[contentType as MaterialType].kind : "pdf";
}

/**
 * [VI] Tên file gọn để lưu: bỏ đường dẫn và ký tự điều khiển, gộp khoảng trắng, cắt còn 120 ký tự nhưng giữ đuôi
 *      đúng với loại file thật.
 * [EN] A tidy stored file name: drop paths and control characters, collapse spaces, cut to 120 chars while keeping
 *      the extension that matches the real type.
 * @req 3H
 */
export function tidyFileName(raw: string, extension: string): string {
  const base = (raw.split(/[\\/]/u).pop() ?? "")
    .replace(/\p{Cc}/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  const stem = (
    base.toLowerCase().endsWith(`.${extension}`)
      ? base.slice(0, -(extension.length + 1))
      : base.replace(/\.[^.]*$/u, "")
  ).trim();
  const short = (stem || "tai-lieu").slice(0, MATERIAL_LIMITS.fileNameMax - extension.length - 1);
  return `${short}.${extension}`;
}

/** [VI] Lỗi một ô. / [EN] A field issue. */
export type MaterialFieldIssue = "required" | "too_long";

/** [VI] Dữ liệu tên, mô tả đã kiểm. / [EN] Checked title and description. */
export interface MaterialText {
  title: string;
  description: string | null;
}

/**
 * [VI] Kiểm tên (bắt buộc) và mô tả (không bắt buộc). / [EN] Checks the title (required) and description (optional).
 * @req 3H
 */
export function parseMaterialText(input: {
  title: string;
  description: string;
}):
  | { ok: true; value: MaterialText }
  | { ok: false; errors: Partial<Record<"title" | "description", MaterialFieldIssue>> } {
  const title = input.title.replace(/\s+/gu, " ").trim();
  const description = input.description.trim();
  const errors: Partial<Record<"title" | "description", MaterialFieldIssue>> = {};
  if (!title) errors.title = "required";
  else if (title.length > MATERIAL_LIMITS.titleMax) errors.title = "too_long";
  if (description.length > MATERIAL_LIMITS.descriptionMax) errors.description = "too_long";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { title, description: description || null } };
}

/** [VI] Trạng thái lớp nhìn từ phía tài liệu. / [EN] A class's state as far as materials go. */
export type MaterialAccess = "open" | "readonly" | "closed";

/**
 * [VI] Hạn cuối còn xem tài liệu của lớp đã kết thúc (ngày kết thúc + 90 ngày), null với lớp chưa kết thúc.
 * [EN] The last viewing day for an ended class (end day + 90 days); null for classes not ended.
 * @req 5
 */
export function readableUntil(facts: { status: string; endedOn: Date | null }): Date | null {
  if (facts.status !== "ENDED" || !facts.endedOn) return null;
  return new Date(facts.endedOn.getTime() + MATERIAL_LIMITS.keepDays * 86_400_000);
}

/**
 * [VI] Lớp còn mở (xem + tải lên), chỉ xem (đã kết thúc ≤90 ngày), hay đóng (đã hủy, quá 90 ngày). `today` là ngày
 *      theo giờ VN dạng Date 00:00 UTC.
 * [EN] Whether a class is open (view + upload), read-only (ended ≤ 90 days) or closed (cancelled, past 90 days).
 *      `today` is the Vietnam calendar day as a 00:00 UTC Date.
 * @req 3H, 5
 */
export function materialAccess(
  facts: { status: string; endedOn: Date | null },
  today: Date,
): MaterialAccess {
  if (facts.status === "RECRUITING" || facts.status === "ACTIVE") return "open";
  const until = readableUntil(facts);
  return until && today.getTime() <= until.getTime() ? "readonly" : "closed";
}
