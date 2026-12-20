/**
 * [VI] Bước 1 của pipeline (mục 6.3.1): chuẩn hóa văn bản để nhận ra số điện thoại viết lách. Hai lớp:
 *      - Lớp chữ (`normalizeText`): NFKC từng cụm ký tự, xóa ký tự vô hình (zero-width, ZWJ/ZWNJ, soft hyphen) và dấu
 *        kết hợp thừa, đưa chữ số Unicode (full-width, chữ toán học, khoanh tròn, chỉ số trên, keycap, Ả Rập, Thái) về
 *        0–9. Dùng cho email, link, ID.
 *      - Lớp số (`toDigitText`): thêm việc đổi chữ Hán chỉ số (零〇一二…, 壹贰叁…, 幺 = 1, 两 = 2) và từ chỉ số tiếng
 *        Việt có/không dấu, tiếng Anh, pinyin có/không thanh điệu thành chữ số. Từ chỉ hàng (十, mười, trăm, nghìn…)
 *        đánh dấu là "chặn" vì đó là cách đọc số lượng, không phải đọc từng chữ số.
 *      Mỗi đơn vị UTF-16 của văn bản đã chuẩn hóa giữ vị trí bắt đầu/kết thúc trong văn bản gốc, để che đúng đoạn.
 *      Chữ cái giống số (O→0, l→1…) chỉ map ở bước trích chuỗi số (extract.ts), khi chuỗi đủ 6 chữ số.
 * [EN] Step 1 of the pipeline (section 6.3.1): normalise text so evasive phone numbers become visible. Two layers:
 *      - Text layer (`normalizeText`): NFKC per character cluster, drop invisible characters (zero-width, ZWJ/ZWNJ,
 *        soft hyphen) and stray combining marks, map Unicode digits (full-width, mathematical, circled, superscript,
 *        keycap, Arabic-Indic, Thai) to 0–9. Used for emails, links, IDs.
 *      - Digit layer (`toDigitText`): also turns Chinese numerals (零〇一二…, 壹贰叁…, 幺 = 1, 两 = 2) and number
 *        words in Vietnamese with/without accents, English and pinyin with/without tones into digits. Magnitude words
 *        (十, mười, trăm, nghìn…) are marked as "barriers" because they read a quantity, not digit by digit.
 *      Every UTF-16 unit of the normalised text keeps its start/end offset in the original, so masking hits the
 *      right span. Look-alike letters (O→0, l→1…) are mapped only in the run extraction step (extract.ts), when the
 *      run has at least 6 digits.
 * @req 6, 6.1
 * @see requirements 6.2 (evasions 1-12), 6.3 step 1
 */

/** [VI] Văn bản đã chuẩn hóa kèm vị trí gốc của từng đơn vị UTF-16. / [EN] Normalised text with original offsets per UTF-16 unit. */
export interface Normalized {
  /** [VI] Văn bản sau chuẩn hóa. / [EN] The normalised text. */
  text: string;
  /** [VI] Vị trí bắt đầu trong văn bản gốc của từng đơn vị. / [EN] Original start offset of each unit. */
  starts: number[];
  /** [VI] Vị trí kết thúc (không tính) trong văn bản gốc. / [EN] Original end offset (exclusive) of each unit. */
  ends: number[];
}

/** [VI] Lớp số: văn bản đã đổi từ chỉ số thành chữ số, kèm cờ chặn. / [EN] Digit layer: number words turned into digits, plus barrier flags. */
export interface DigitText extends Normalized {
  /** [VI] Đơn vị thuộc từ chỉ hàng (十, mười, trăm…), cắt chuỗi số. / [EN] Units of a magnitude word (十, mười, trăm…) that break a digit run. */
  barrier: boolean[];
}

// [VI] Ký tự định dạng vô hình (Cf: ZWSP, ZWJ, ZWNJ, soft hyphen, BOM, dấu hướng chữ) và ký tự lấp chỗ Hangul.
// [EN] Invisible format characters (Cf: ZWSP, ZWJ, ZWNJ, soft hyphen, BOM, bidi marks) and Hangul fillers.
const INVISIBLE = /^[\p{Cf}\u115F\u1160\u3164\uFFA0]$/u;
const MARK = /^\p{M}$/u;
const MARKS = /\p{M}/gu;

// [VI] Mã của chữ số 0 ở các hệ chữ số mà NFKC không đổi (Ả Rập, Ba Tư, Devanagari, Thái, Lào, Myanmar, Khmer…).
// [EN] Code point of digit zero in digit sets NFKC leaves alone (Arabic-Indic, Persian, Devanagari, Thai, Lao…).
const DIGIT_ZEROS: readonly number[] = [
  0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66,
  0x0de6, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x1090, 0x17e0, 0x1810, 0x1946, 0x19d0, 0xa8d0, 0xa900,
  0xff10,
];

/**
 * [VI] Chữ số 0–9 của một code point không phải ASCII mà NFKC bỏ sót (chữ số Ả Rập/Thái, số khoanh tròn đen hay đôi),
 *      hoặc null.
 * [EN] The 0–9 digit for a non-ASCII code point that NFKC leaves alone (Arabic/Thai digits, negative or double
 *      circled digits), or null.
 * @req 6.1
 */
export function unicodeDigit(cp: number): string | null {
  if (cp === 0x24ff || cp === 0x1f10b || cp === 0x1f10c) return "0";
  if (cp >= 0x24f5 && cp <= 0x24fd) return String(cp - 0x24f4);
  if (cp >= 0x2776 && cp <= 0x277e) return String(cp - 0x2775);
  if (cp >= 0x2780 && cp <= 0x2788) return String(cp - 0x277f);
  if (cp >= 0x278a && cp <= 0x2792) return String(cp - 0x2789);
  for (const zero of DIGIT_ZEROS) {
    if (cp >= zero && cp <= zero + 9) return String(cp - zero);
  }
  return null;
}

/**
 * [VI] Lớp chữ: NFKC theo từng cụm (ký tự gốc + dấu kết hợp đi sau), bỏ ký tự vô hình và dấu thừa, đổi chữ số Unicode
 *      về 0–9. Không đổi hoa/thường. Giữ vị trí gốc của từng đơn vị.
 * [EN] Text layer: NFKC per cluster (base character + following combining marks), drop invisible characters and
 *      leftover marks, map Unicode digits to 0–9. Case is preserved. Keeps the original offset of every unit.
 * @req 6, 6.1
 */
export function normalizeText(input: string): Normalized {
  const parts: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let i = 0;
  while (i < input.length) {
    const start = i;
    const first = String.fromCodePoint(input.codePointAt(i) ?? 0);
    i += first.length;
    // [VI] Ký tự vô hình hoặc dấu kết hợp đứng lẻ: bỏ. / [EN] Invisible characters or orphan marks are dropped.
    if (INVISIBLE.test(first) || MARK.test(first)) continue;
    let cluster = first;
    while (i < input.length) {
      const next = String.fromCodePoint(input.codePointAt(i) ?? 0);
      if (MARK.test(next)) cluster += next;
      else if (!INVISIBLE.test(next)) break;
      i += next.length;
    }
    // [VI] NFKC ghép dấu tiếng Việt vào chữ; dấu nào còn sót (keycap, dấu chồng) thì xóa.
    // [EN] NFKC composes Vietnamese diacritics; any mark left over (keycap, stacked marks) is removed.
    const folded = cluster.normalize("NFKC").replace(MARKS, "");
    for (const char of folded) {
      const mapped = unicodeDigit(char.codePointAt(0) ?? 0) ?? char;
      parts.push(mapped);
      for (let unit = 0; unit < mapped.length; unit += 1) {
        starts.push(start);
        ends.push(i);
      }
    }
  }
  return { text: parts.join(""), starts, ends };
}

// [VI] Chữ Hán chỉ số (thường, viết hoa kế toán, phồn thể), 幺 = 1 khi đọc số điện thoại, 两 = 2.
// [EN] Chinese numerals (common, financial, traditional), 幺 = 1 when reading phone numbers, 两 = 2.
const HAN_DIGITS: Readonly<Record<string, string>> = {
  零: "0",
  〇: "0",
  一: "1",
  壹: "1",
  弌: "1",
  幺: "1",
  二: "2",
  贰: "2",
  貳: "2",
  弍: "2",
  两: "2",
  兩: "2",
  三: "3",
  叁: "3",
  參: "3",
  弎: "3",
  四: "4",
  肆: "4",
  五: "5",
  伍: "5",
  六: "6",
  陆: "6",
  陸: "6",
  七: "7",
  柒: "7",
  八: "8",
  捌: "8",
  九: "9",
  玖: "9",
};

// [VI] Chữ Hán chỉ hàng (mười, trăm, nghìn, vạn, trăm triệu): cắt chuỗi số. / [EN] Chinese magnitude characters: break a run.
const HAN_BARRIERS = new Set<string>(Array.from("十拾百佰千仟万萬亿億兆"));

/**
 * [VI] Từ chỉ số → chữ số: tiếng Việt có và không dấu (không/ko, linh/lẻ = 0, mốt, tư, lăm, bẩy…), tiếng Anh (zero,
 *      oh, one…), pinyin có và không thanh điệu (ling, yi/yao, er/liang…). `ba` không dấu là 3 (tiếng Việt); pinyin
 *      `bā` có thanh là 8.
 * [EN] Number word → digit: Vietnamese with and without accents (không/ko, linh/lẻ = 0, mốt, tư, lăm, bẩy…),
 *      English (zero, oh, one…), pinyin with and without tones (ling, yi/yao, er/liang…). Toneless `ba` is 3
 *      (Vietnamese); toned pinyin `bā` is 8.
 */
export const WORD_DIGITS: Readonly<Record<string, string>> = {
  // [VI] Tiếng Việt. / [EN] Vietnamese.
  không: "0",
  khong: "0",
  ko: "0",
  linh: "0",
  lẻ: "0",
  le: "0",
  một: "1",
  mot: "1",
  mốt: "1",
  hai: "2",
  ba: "3",
  bốn: "4",
  bon: "4",
  tư: "4",
  tu: "4",
  năm: "5",
  nam: "5",
  lăm: "5",
  lam: "5",
  sáu: "6",
  sau: "6",
  bảy: "7",
  bẩy: "7",
  bay: "7",
  tám: "8",
  tam: "8",
  chín: "9",
  chin: "9",
  // [VI] Tiếng Anh. / [EN] English.
  zero: "0",
  oh: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  // [VI] Pinyin không và có thanh điệu (yī đổi thanh thành yí/yì). / [EN] Pinyin without and with tones (yī sandhi yí/yì).
  ling: "0",
  líng: "0",
  yi: "1",
  yī: "1",
  yí: "1",
  yì: "1",
  yao: "1",
  yāo: "1",
  er: "2",
  èr: "2",
  liang: "2",
  liǎng: "2",
  san: "3",
  sān: "3",
  si: "4",
  sì: "4",
  wu: "5",
  wǔ: "5",
  liu: "6",
  liù: "6",
  qi: "7",
  qī: "7",
  bā: "8",
  jiu: "9",
  jiǔ: "9",
};

// [VI] Từ chỉ hàng (mười, trăm, nghìn, triệu, tỷ; ten, hundred; shí, bǎi, qiān, wàn): cắt chuỗi số.
// [EN] Magnitude words (tens, hundreds, thousands, millions; Vietnamese, English, pinyin): break a run.
const BARRIER_WORDS = new Set<string>([
  "mười",
  "mươi",
  "muoi",
  "trăm",
  "nghìn",
  "nghin",
  "ngàn",
  "triệu",
  "trieu",
  "tỷ",
  "tỉ",
  "chục",
  "chuc",
  "ten",
  "hundred",
  "thousand",
  "million",
  "billion",
  "shí",
  "shi",
  "bǎi",
  "qiān",
  "wàn",
]);

// [VI] Các từ ASCII dùng để tách một chuỗi viết liền ("khongchinmot"). / [EN] ASCII words used to split a glued token.
const ASCII_WORDS = Object.keys(WORD_DIGITS)
  .filter((word) => /^[a-z]+$/.test(word))
  .sort((a, b) => b.length - a.length);

interface Piece {
  from: number;
  to: number;
  digit: string;
}

/**
 * [VI] Tách một từ ASCII viết liền thành các từ chỉ số ("khongchinmothai" → 0,9,1,2). Chỉ nhận khi có từ 3 mảnh trở
 *      lên, để từ thường như "tuba" không bị coi là số.
 * [EN] Splits a glued ASCII token into number words ("khongchinmothai" → 0,9,1,2). Only accepted with 3 or more
 *      pieces, so ordinary words like "tuba" are not read as numbers.
 * @req 6.1
 */
export function splitNumberWords(
  token: string,
): Array<{ from: number; to: number; digit: string }> | null {
  if (!/^[a-z]+$/.test(token) || token.length < 6) return null;
  const walk = (at: number): Piece[] | null => {
    if (at === token.length) return [];
    for (const word of ASCII_WORDS) {
      if (!token.startsWith(word, at)) continue;
      const rest = walk(at + word.length);
      if (rest)
        return [{ from: at, to: at + word.length, digit: WORD_DIGITS[word] ?? "" }, ...rest];
    }
    return null;
  };
  const pieces = walk(0);
  return pieces && pieces.length >= 3 ? pieces : null;
}

const HAN = /^\p{Script=Han}$/u;
const WORD_CHAR = /^\p{L}$/u;

/**
 * [VI] Lớp số: từ lớp chữ, đổi chữ Hán chỉ số và từ chỉ số thành chữ số (mỗi từ thành một chữ số, giữ vị trí gốc của
 *      cả từ), đánh dấu từ chỉ hàng là chặn. Ký tự khác giữ nguyên.
 * [EN] Digit layer: from the text layer, turn Chinese numerals and number words into digits (each word becomes one
 *      digit keeping the whole word's original span) and mark magnitude words as barriers. Other characters are
 *      unchanged.
 * @req 6, 6.1
 */
export function toDigitText(source: Normalized): DigitText {
  const parts: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  const barrier: boolean[] = [];
  const text = source.text;
  const push = (value: string, from: number, to: number, isBarrier: boolean): void => {
    parts.push(value);
    for (let unit = 0; unit < value.length; unit += 1) {
      starts.push(source.starts[from] ?? 0);
      ends.push(source.ends[to - 1] ?? 0);
      barrier.push(isBarrier);
    }
  };
  // [VI] Chép nguyên từng đơn vị, mỗi đơn vị giữ vị trí gốc riêng. / [EN] Copy units verbatim, each with its own span.
  const copy = (from: number, to: number, isBarrier: boolean): void => {
    for (let unit = from; unit < to; unit += 1) push(text.charAt(unit), unit, unit + 1, isBarrier);
  };
  let i = 0;
  while (i < text.length) {
    const char = String.fromCodePoint(text.codePointAt(i) ?? 0);
    const han = HAN_DIGITS[char];
    if (han !== undefined) {
      push(han, i, i + char.length, false);
      i += char.length;
      continue;
    }
    if (HAN.test(char) || !WORD_CHAR.test(char)) {
      copy(i, i + char.length, HAN_BARRIERS.has(char));
      i += char.length;
      continue;
    }
    // [VI] Gom một từ: chuỗi chữ cái liền nhau, không gồm chữ Hán. / [EN] Gather a word: consecutive letters, no Han.
    let j = i + char.length;
    while (j < text.length) {
      const next = String.fromCodePoint(text.codePointAt(j) ?? 0);
      if (!WORD_CHAR.test(next) || HAN.test(next) || HAN_DIGITS[next] !== undefined) break;
      j += next.length;
    }
    const token = text.slice(i, j);
    const lower = token.toLowerCase();
    const digit = WORD_DIGITS[lower];
    if (digit !== undefined) {
      push(digit, i, j, false);
    } else if (BARRIER_WORDS.has(lower)) {
      copy(i, j, true);
    } else {
      const pieces = lower.length === token.length ? splitNumberWords(lower) : null;
      if (pieces) {
        for (const piece of pieces) push(piece.digit, i + piece.from, i + piece.to, false);
      } else {
        copy(i, j, false);
      }
    }
    i = j;
  }
  return { text: parts.join(""), starts, ends, barrier };
}

/**
 * [VI] Chữ cái giống số (mục 6.2 cách 9): `O`/`o` = 0, `l`/`I` = 1, `Z` = 2, `S` = 5, `B` = 8, `g`/`q` = 9. Chỉ dùng
 *      trong chuỗi có từ 6 chữ số trở lên.
 * [EN] Look-alike letters (section 6.2 evasion 9): `O`/`o` = 0, `l`/`I` = 1, `Z` = 2, `S` = 5, `B` = 8, `g`/`q` = 9.
 *      Only used inside runs of 6 or more digits.
 */
export const LOOKALIKE_DIGITS: Readonly<Record<string, string>> = {
  O: "0",
  o: "0",
  l: "1",
  I: "1",
  Z: "2",
  S: "5",
  B: "8",
  g: "9",
  q: "9",
};
