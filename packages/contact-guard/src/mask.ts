/**
 * [VI] Dạng che theo mục 6.1 và bước thay đoạn đã che vào văn bản gốc. SĐT: 3 số đầu + 8 sao + 2 số cuối. Email: 2 ký
 *      tự đầu + 8 sao + tên miền. `@tên`/ID: 2 ký tự đầu + 8 sao (giữ `@`). Link liên lạc: "[liên kết liên lạc đã bị
 *      ẩn]". Số sao cố định để không lộ độ dài.
 * [EN] Masked forms from section 6.1 and the step that splices masked spans into the original text. Phone: first 3
 *      digits + 8 stars + last 2. Email: first 2 characters + 8 stars + domain. `@handle`/ID: first 2 characters + 8
 *      stars (the `@` is kept). Contact link: "[liên kết liên lạc đã bị ẩn]". The star count is fixed so the length
 *      never leaks.
 * @req 6, 6.1
 */

/** [VI] Số dấu sao cố định để không lộ độ dài. / [EN] A fixed number of stars so the length never leaks. */
export const MASK_STARS = "********";

/** [VI] Chữ thay cho link liên lạc. / [EN] Replacement text for contact links. */
export const HIDDEN_LINK = "[liên kết liên lạc đã bị ẩn]";

/** [VI] Một đoạn của văn bản gốc cần thay bằng chữ khác. / [EN] A span of the original text to be replaced. */
export interface Replacement {
  /** [VI] Vị trí bắt đầu (UTF-16) trong văn bản gốc. / [EN] Start offset (UTF-16) in the original text. */
  start: number;
  /** [VI] Vị trí kết thúc, không tính. / [EN] End offset, exclusive. */
  end: number;
  /** [VI] Chữ thay vào. / [EN] The replacement text. */
  text: string;
}

// [VI] Lấy n ký tự đầu theo code point, không cắt đôi cặp surrogate. / [EN] First n code points, never splitting a surrogate pair.
function head(value: string, count: number): string {
  return Array.from(value).slice(0, count).join("");
}

/**
 * [VI] Dạng che của SĐT đã chuẩn hóa: 3 số đầu + 8 sao + 2 số cuối, ví dụ `091********78`.
 * [EN] Masked form of a normalised phone: first 3 digits + 8 stars + last 2, e.g. `091********78`.
 * @req 6.1
 */
export function maskPhoneValue(digits: string): string {
  return `${digits.slice(0, 3)}${MASK_STARS}${digits.slice(-2)}`;
}

/**
 * [VI] Dạng che của email: 2 ký tự đầu của phần trước @ + 8 sao + `@` + tên miền, ví dụ `ng********@gmail.com`.
 * [EN] Masked form of an email: first 2 characters of the local part + 8 stars + `@` + domain, e.g.
 *      `ng********@gmail.com`.
 * @req 6.1
 */
export function maskEmailValue(local: string, domain: string): string {
  return `${head(local, 2)}${MASK_STARS}@${domain}`;
}

/**
 * [VI] Dạng che của `@tên` hoặc ID: 2 ký tự đầu + 8 sao, giữ `@` nếu có, ví dụ `@la********`.
 * [EN] Masked form of an `@handle` or ID: first 2 characters + 8 stars, keeping a leading `@`, e.g. `@la********`.
 * @req 6.1
 */
export function maskHandleValue(id: string): string {
  const at = id.startsWith("@") ? "@" : "";
  return `${at}${head(id.slice(at.length), 2)}${MASK_STARS}`;
}

/**
 * [VI] Thay các đoạn (không chồng nhau) vào văn bản gốc, giữ nguyên phần còn lại.
 * [EN] Splices non-overlapping replacements into the original text, leaving the rest unchanged.
 * @req 6.1
 */
export function applyReplacements(input: string, replacements: readonly Replacement[]): string {
  const sorted = [...replacements].sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = 0;
  for (const item of sorted) {
    if (item.start < cursor) continue;
    out += input.slice(cursor, item.start) + item.text;
    cursor = item.end;
  }
  return out + input.slice(cursor);
}
