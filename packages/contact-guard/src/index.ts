/**
 * [VI] Bộ che thông tin liên lạc, thuần TypeScript, không phụ thuộc DB. Pipeline normalize → extract → detect → mask
 *      (mục 6.3), xử lý các cách lách 1–15 và 19–22 của mục 6.2, không che nhầm ngày, giờ, tiền, điểm, số bài (6.4).
 *      - `guardText`: API đầy đủ cho chat (G3-06..12): văn bản đã che + cờ `PHONE_MASKED`, `CONTACT_MASKED`,
 *        `SUSPICIOUS` (mục 6.5).
 *      - `maskContacts`: API cũ (G2-08, tài liệu, phòng gọi) giữ nguyên chữ ký, nay chạy bằng pipeline mới.
 *      - `detectAcross`: kiểm SĐT bị tách qua nhiều tin nhắn (cách lách 13), dùng cho bộ đệm ở G3-08.
 * [EN] Contact-info masking, pure TypeScript with no DB dependency. Pipeline normalize → extract → detect → mask
 *      (section 6.3), handling evasions 1–15 and 19–22 of section 6.2 without masking dates, times, money, scores or
 *      lesson numbers (6.4).
 *      - `guardText`: the full chat API (G3-06..12): masked text + flags `PHONE_MASKED`, `CONTACT_MASKED`,
 *        `SUSPICIOUS` (section 6.5).
 *      - `maskContacts`: the older API (G2-08, materials, call rooms) with an unchanged signature, now backed by the
 *        new pipeline.
 *      - `detectAcross`: checks a phone split across several messages (evasion 13), for the G3-08 buffer.
 * @req 6, 6.1
 * @see requirements 6.2, 6.3, 6.4, 6.5
 */
import { analyzeText, type GuardFlag } from "./detect";
import { applyReplacements } from "./mask";

export { HIDDEN_LINK, MASK_STARS } from "./mask";
export { analyzeText, detectAcross } from "./detect";
export type { AcrossResult, Analysis, Detection, DetectionKind, GuardFlag } from "./detect";

/** [VI] Kết quả che của API cũ. / [EN] Masking result of the older API. */
export interface MaskResult {
  /** [VI] Văn bản sau khi che. / [EN] The text after masking. */
  text: string;
  /** [VI] Có chỗ nào bị che không. / [EN] Whether anything was masked. */
  masked: boolean;
}

/** [VI] Kết quả kiểm một tin nhắn hay một trường chữ. / [EN] Result of guarding a message or text field. */
export interface GuardResult extends MaskResult {
  /** [VI] Cờ của tin (không trùng, theo thứ tự cố định). / [EN] The message flags (unique, fixed order). */
  flags: GuardFlag[];
}

const FLAG_ORDER: readonly GuardFlag[] = ["PHONE_MASKED", "CONTACT_MASKED", "SUSPICIOUS"];

/**
 * [VI] Kiểm và che thông tin liên lạc trong một đoạn chữ (tin nhắn, tên hiển thị, bio, tên nhóm, tên file…). Trả về
 *      văn bản đã che theo mục 6.1, `masked` và các cờ: `PHONE_MASKED` khi che SĐT, `CONTACT_MASKED` khi che email,
 *      `@tên`, ID, link; `SUSPICIOUS` khi có dấu hiệu nghi ngờ nhưng không che.
 * [EN] Guards a text (message, display name, bio, group name, file name…). Returns the text masked per section 6.1,
 *      `masked`, and the flags: `PHONE_MASKED` when a phone is masked, `CONTACT_MASKED` for emails, `@handles`, IDs,
 *      links; `SUSPICIOUS` for suspicious signs that are not masked.
 * @req 6, 6.1
 */
export function guardText(input: string): GuardResult {
  const { detections, suspicious } = analyzeText(input);
  const found = new Set<GuardFlag>(detections.map((d) => d.flag));
  if (suspicious) found.add("SUSPICIOUS");
  return {
    text: applyReplacements(input, detections),
    masked: detections.length > 0,
    flags: FLAG_ORDER.filter((flag) => found.has(flag)),
  };
}

/**
 * [VI] Che thông tin liên lạc trong một đoạn chữ theo mục 6.1: SĐT thành 3 số đầu + 8 sao + 2 số cuối, email thành 2
 *      ký tự đầu + 8 sao + tên miền, `@tên`/ID thành 2 ký tự đầu + 8 sao, link liên lạc thành "[liên kết liên lạc đã
 *      bị ẩn]". Chữ khác giữ nguyên. Giữ chữ ký cũ cho nơi gọi ở G2-08; bên trong dùng `guardText`.
 * [EN] Masks contact details in a text per section 6.1: phones become the first 3 digits + 8 stars + the last 2,
 *      emails the first 2 characters + 8 stars + the domain, `@handles`/IDs the first 2 characters + 8 stars, contact
 *      links "[liên kết liên lạc đã bị ẩn]". Other text is unchanged. Keeps the G2-08 signature; delegates to
 *      `guardText`.
 * @req 6, 6.1
 */
export function maskContacts(input: string): MaskResult {
  const { text, masked } = guardText(input);
  return { text, masked };
}

/**
 * [VI] Che liên lạc trong chữ hồ sơ hiện cho người khác (cách lách 21, G3-11): tên hiển thị, bio, tên nhóm, tên file,
 *      chú thích ảnh, tên và mô tả tài liệu. Cùng quy tắc mục 6.1 với tin nhắn; trả về chữ đã che.
 * [EN] Masks contacts in profile text shown to others (evasion 21, G3-11): display names, bios, group names, file
 *      names, photo captions, material titles and descriptions. Same section 6.1 rules as messages; returns the masked
 *      text.
 * @req 6.1
 */
export function maskProfileText(input: string): string {
  return guardText(input).text;
}

/**
 * [VI] Chuẩn hóa một chuỗi số về dạng số điện thoại Việt Nam bắt đầu bằng 0, hoặc null nếu không giống số điện thoại
 *      (ví dụ số tiền "3.000.000", năm, mã lớp).
 * [EN] Normalises a digit run to a Vietnamese phone number starting with 0, or null when it does not look like one
 *      (e.g. an amount "3.000.000", a year, a class code).
 * @req 6.1
 */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/\D/gu, "");
  if (digits.startsWith("0084")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("84") && (digits.length === 11 || digits.length === 12)) {
    digits = `0${digits.slice(2)}`;
  }
  if (!digits.startsWith("0")) return null;
  return digits.length >= 10 && digits.length <= 11 ? digits : null;
}
