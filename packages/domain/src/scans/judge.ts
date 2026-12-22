/**
 * [VI] Chấm kết quả quét (6.3.6): nhận các đoạn chữ trích từ ảnh/file (OCR, nội dung QR, chữ trong PDF/Word/Excel,
 *      tên file) và cho kết luận `clean` hoặc `hit` kèm loại phát hiện. Phần nhận diện liên lạc dùng chung bộ phát hiện
 *      của chat (`analyzeText` của `@ttt/contact-guard`, G3-01..03), nên chữ trong ảnh/file bị bắt đúng như tin nhắn
 *      chữ. Dấu hiệu nghi ngờ (SUSPICIOUS) không tính là phát hiện, giống chat chỉ gắn cờ mà không che. Mã QR nào cũng là phát hiện (mã QR Zalo/WeChat có thể mã hóa liên lạc ở dạng không đọc ra được), để Chủ
 *      TT xem tận mắt. Thuần TypeScript, không đụng DB hay thư viện OCR.
 * [EN] Judges a scan (6.3.6): takes the text pieces pulled from an image or file (OCR, QR payloads, PDF/Word/Excel
 *      text, the file name) and returns `clean` or `hit` with the finding kinds. Contact detection shares chat's detector
 *      (`analyzeText` from `@ttt/contact-guard`, G3-01..03), so text in images/files is caught exactly like chat text.
 *      Suspicious signs alone are not findings, as chat only flags them without masking. Any QR code counts as a finding (Zalo/WeChat QR codes may encode contacts in unreadable forms), so
 *      the owner sees it in person. Pure TypeScript: no DB, no OCR library.
 * @req 6.3.6, 6.1
 */
import { analyzeText, type DetectionKind } from "@ttt/contact-guard";
import type { SCAN_FINDINGS } from "@ttt/shared/events";

/** [VI] Một loại phát hiện. / [EN] One finding kind. */
export type ScanFinding = (typeof SCAN_FINDINGS)[number];

/** [VI] Nguồn của một đoạn chữ trích ra. / [EN] Where an extracted piece of text came from. */
export type ScanSource = "ocr" | "qr" | "document" | "file_name";

/** [VI] Một đoạn chữ trích từ file. / [EN] One piece of text taken from a file. */
export interface ScanPart {
  source: ScanSource;
  text: string;
}

/** [VI] Kết quả trích chữ của bộ máy quét. / [EN] What the scan engine extracted. */
export interface ScanExtract {
  parts: ScanPart[];
  /**
   * [VI] File có nội dung mà không đọc được chữ nào (ví dụ PDF chỉ có ảnh quét). / [EN] The file has content but no
   *      readable text (e.g. an image-only PDF).
   */
  unreadable?: boolean;
}

/** [VI] Kết luận chấm. / [EN] The judged outcome. */
export interface ScanJudgement {
  verdict: "clean" | "hit";
  findings: ScanFinding[];
}

/** [VI] Loại phát hiện của contact-guard → loại phát hiện của bộ quét. / [EN] contact-guard kinds → scan findings. */
const KIND_FINDING: Readonly<Record<DetectionKind, ScanFinding>> = {
  phone: "phone",
  email: "email",
  handle: "handle",
  id: "handle",
  link: "link",
  encoded: "encoded",
};

const ORDER: readonly ScanFinding[] = [
  "phone",
  "email",
  "handle",
  "link",
  "encoded",
  "qr",
  "file_name",
  "unreadable",
];

/**
 * [VI] Loại liên lạc có trong một đoạn chữ, theo bộ phát hiện của contact-guard.
 * [EN] The contact kinds in one piece of text, per contact-guard's detector.
 * @req 6.1, 6.3.6
 */
export function contactKinds(text: string): ScanFinding[] {
  const kinds = new Set(analyzeText(text).detections.map((found) => KIND_FINDING[found.kind]));
  return ORDER.filter((kind) => kinds.has(kind));
}

/**
 * [VI] Chấm các đoạn chữ: liên lạc trong tên file ghi thêm `file_name`, mã QR nào cũng ghi `qr`, file không đọc được
 *      chữ ghi `unreadable`. Có bất kỳ phát hiện nào thì `hit`.
 * [EN] Judges the pieces: a contact in the file name also gives `file_name`, any QR code gives `qr`, a file without
 *      readable text gives `unreadable`. Any finding means `hit`.
 * @req 6.3.6
 */
export function judgeScan(extract: ScanExtract): ScanJudgement {
  const found = new Set<ScanFinding>();
  for (const part of extract.parts) {
    if (part.source === "qr") found.add("qr");
    const kinds = contactKinds(part.text);
    if (kinds.length > 0 && part.source === "file_name") found.add("file_name");
    for (const kind of kinds) found.add(kind);
  }
  if (extract.unreadable === true) found.add("unreadable");
  const findings = ORDER.filter((kind) => found.has(kind));
  return { verdict: findings.length > 0 ? "hit" : "clean", findings };
}
