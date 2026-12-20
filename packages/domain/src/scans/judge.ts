/**
 * [VI] Chấm kết quả quét (6.3.6): nhận các đoạn chữ trích từ ảnh/file (OCR, nội dung QR, chữ trong PDF/Word/Excel,
 *      tên file) và cho kết luận `clean` hoặc `hit` kèm loại phát hiện. Phần nhận diện liên lạc gọi đúng API hiện có
 *      của `@ttt/contact-guard` (`maskContacts`); G3-01..03 nâng cấp ruột bộ che thì bộ quét tự mạnh lên, không phải
 *      sửa ở đây. Mã QR nào cũng là phát hiện (mã QR Zalo/WeChat có thể mã hóa liên lạc ở dạng không đọc ra được), để Chủ
 *      TT xem tận mắt. Thuần TypeScript, không đụng DB hay thư viện OCR.
 * [EN] Judges a scan (6.3.6): takes the text pieces pulled from an image or file (OCR, QR payloads, PDF/Word/Excel
 *      text, the file name) and returns `clean` or `hit` with the finding kinds. Contact detection calls the existing
 *      `@ttt/contact-guard` API (`maskContacts`), so when G3-01..03 upgrade the masker the scanner gets stronger with no
 *      change here. Any QR code counts as a finding (Zalo/WeChat QR codes may encode contacts in unreadable forms), so
 *      the owner sees it in person. Pure TypeScript: no DB, no OCR library.
 * @req 6.3.6, 6.1
 */
import { HIDDEN_LINK, MASK_STARS, maskContacts } from "@ttt/contact-guard";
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

const STARS = String(MASK_STARS.length);
const PHONE_MASK = new RegExp(String.raw`\d{3}\*{${STARS}}\d{2}`, "u");
const EMAIL_MASK = new RegExp(String.raw`\*{${STARS}}@`, "u");
const HANDLE_MASK = new RegExp(String.raw`@[^\s*]{0,2}\*{${STARS}}(?!@)`, "u");

const ORDER: readonly ScanFinding[] = [
  "phone",
  "email",
  "handle",
  "link",
  "qr",
  "file_name",
  "unreadable",
];

/**
 * [VI] Loại liên lạc có trong một đoạn chữ, đọc từ dạng đã che của `maskContacts`.
 * [EN] The contact kinds in one piece of text, read off `maskContacts`'s masked output.
 * @req 6.1, 6.3.6
 */
export function contactKinds(text: string): ScanFinding[] {
  const result = maskContacts(text);
  if (!result.masked) return [];
  const kinds: ScanFinding[] = [];
  if (PHONE_MASK.test(result.text)) kinds.push("phone");
  if (EMAIL_MASK.test(result.text)) kinds.push("email");
  if (HANDLE_MASK.test(result.text)) kinds.push("handle");
  if (result.text.includes(HIDDEN_LINK)) kinds.push("link");
  // [VI] Bộ che đã che mà không rõ loại (bản G3 có thể thêm dạng mới): vẫn là liên lạc.
  // [EN] Masked but of an unknown kind (G3 may add new forms): still a contact.
  if (kinds.length === 0) kinds.push("handle");
  return kinds;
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
