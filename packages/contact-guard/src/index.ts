/**
 * [VI] Bộ che thông tin liên lạc, thuần TypeScript, không phụ thuộc DB. Pipeline normalize → extract → detect → mask.
 *      G2-08 thêm bản cơ bản `maskContacts` (mục 6.1) cho tên và mô tả tài liệu: số điện thoại có dấu phân cách hoặc
 *      đầu số quốc tế (cách lách 1, 2 ở mục 6.2), email, `@tên`, link mạng xã hội/nhắn tin. G3-01..03 thay ruột bằng
 *      pipeline đầy đủ (số bằng chữ Việt/Anh/pinyin, chữ Hán...) nhưng giữ nguyên chữ ký hàm để nơi gọi không phải sửa.
 * [EN] Contact-info masking, pure TypeScript with no DB dependency. Pipeline normalize → extract → detect → mask.
 *      G2-08 adds a basic `maskContacts` (section 6.1) for material titles and descriptions: phone numbers with
 *      separators or an international prefix (evasions 1 and 2 in section 6.2), emails, `@handles`, social/messaging
 *      links. G3-01..03 replace the internals with the full pipeline (spelled-out digits, Chinese numerals...) while
 *      keeping this signature so callers need no change.
 * @req 6, 6.1
 */

/** [VI] Số dấu sao cố định để không lộ độ dài. / [EN] A fixed number of stars so the length never leaks. */
export const MASK_STARS = "********";

/** [VI] Chữ thay cho link liên lạc. / [EN] Replacement text for contact links. */
export const HIDDEN_LINK = "[liên kết liên lạc đã bị ẩn]";

/** [VI] Kết quả che. / [EN] Masking result. */
export interface MaskResult {
  /** [VI] Văn bản sau khi che. / [EN] The text after masking. */
  text: string;
  /** [VI] Có chỗ nào bị che không. / [EN] Whether anything was masked. */
  masked: boolean;
}

const LINK =
  /(?:https?:\/\/)?(?:www\.)?(?:chat\.zalo\.me|zalo\.me|facebook\.com|fb\.com|fb\.me|m\.me|messenger\.com|t\.me|telegram\.me|instagram\.com|instagr\.am|tiktok\.com|wa\.me|whatsapp\.com|line\.me|weixin\.qq\.com|wechat\.com|qq\.com)(?:\/\S*)?/giu;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;
// [VI] Không bắt "@miền" của email đã che (đứng sau dấu sao). / [EN] Skip a masked email's "@domain" (after a star).
const HANDLE = /(?<![\p{L}\p{N}*])@[\p{L}\p{N}_.]{3,}/gu;
// [VI] Chuỗi có ít nhất 8 chữ số, xen dấu cách, chấm, gạch, ngoặc; có thể bắt đầu bằng "+".
// [EN] A run of at least 8 digits mixed with spaces, dots, dashes, brackets; may start with "+".
const PHONE_CANDIDATE = /\+?\(?\d[\d\s.\-()]{6,}\d/gu;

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

/**
 * [VI] Che thông tin liên lạc trong một đoạn chữ theo mục 6.1: SĐT thành 3 số đầu + 8 sao + 2 số cuối, email thành 2
 *      ký tự đầu + 8 sao + tên miền, `@tên` thành 2 ký tự đầu + 8 sao, link liên lạc thành "[liên kết liên lạc đã bị
 *      ẩn]". Chữ khác giữ nguyên.
 * [EN] Masks contact details in a text per section 6.1: phones become the first 3 digits + 8 stars + the last 2,
 *      emails the first 2 characters + 8 stars + the domain, `@handles` the first 2 characters + 8 stars, contact links
 *      "[liên kết liên lạc đã bị ẩn]". Other text is unchanged.
 * @req 6, 6.1
 */
export function maskContacts(input: string): MaskResult {
  let masked = false;
  let text = input.replace(LINK, () => {
    masked = true;
    return HIDDEN_LINK;
  });
  text = text.replace(EMAIL, (email) => {
    masked = true;
    const at = email.indexOf("@");
    return `${email.slice(0, Math.min(2, at))}${MASK_STARS}${email.slice(at)}`;
  });
  text = text.replace(HANDLE, (handle) => {
    masked = true;
    return `@${handle.slice(1, 3)}${MASK_STARS}`;
  });
  text = text.replace(PHONE_CANDIDATE, (raw) => {
    const result = maskPhonesIn(raw);
    if (result !== raw) masked = true;
    return result;
  });
  return { text, masked };
}

/**
 * [VI] Che SĐT trong một cụm số. Cụm có thể dính số khác ở đầu/cuối ("bài 1 0912345678"), nên thử mọi đoạn con bắt
 *      đầu và kết thúc ở ranh giới nhóm số, lấy đoạn dài nhất là SĐT, rồi xét tiếp phần còn lại.
 * [EN] Masks phones inside a digit cluster. The cluster may carry other numbers at either end ("bài 1 0912345678"),
 *      so every sub-range starting and ending on digit-group boundaries is tried, the longest phone wins, then the
 *      rest is scanned.
 */
function maskPhonesIn(raw: string): string {
  const groups = [...raw.matchAll(/\d+/gu)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
  for (let first = 0; first < groups.length; first += 1) {
    for (let last = groups.length - 1; last >= first; last -= 1) {
      const from = groups[first]?.start ?? 0;
      const to = groups[last]?.end ?? 0;
      // [VI] Giữ dấu "+" hoặc "(" ngay trước nhóm đầu. / [EN] Keep a "+" or "(" right before the first group.
      const lead = /[+(]*$/u.exec(raw.slice(0, from))?.[0] ?? "";
      const phone = normalizePhone(raw.slice(from - lead.length, to));
      if (!phone) continue;
      const masked = `${phone.slice(0, 3)}${MASK_STARS}${phone.slice(-2)}`;
      return `${raw.slice(0, from - lead.length)}${masked}${maskPhonesIn(raw.slice(to))}`;
    }
  }
  return raw;
}
