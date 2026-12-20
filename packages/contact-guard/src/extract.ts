/**
 * [VI] Bước 2 của pipeline (mục 6.3.2): trích chuỗi số từ lớp số. Hai chữ số thuộc cùng chuỗi khi giữa chúng có tối đa
 *      3 ký tự khác (dấu cách, dấu chấm, chữ chen, emoji, xuống dòng), không có từ chỉ hàng và không có đoạn được bảo
 *      vệ. Đoạn được bảo vệ (mục 6.4) là ngày, giờ, tiền, điểm, số trang/bài, mã HV, ISBN: các chữ số trong đó không
 *      tham gia chuỗi, trừ khi chính chúng là một SĐT. Mỗi chữ số giữ vị trí trong lớp số để quy về văn bản gốc.
 * [EN] Step 2 of the pipeline (section 6.3.2): extract digit runs from the digit layer. Two digits belong to the same
 *      run when at most 3 other characters sit between them (spaces, dots, filler letters, emoji, line breaks), with
 *      no magnitude word and no protected span in between. Protected spans (section 6.4) are dates, times, money,
 *      scores, page/lesson numbers, student codes, ISBNs: their digits never join a run, unless they form a phone
 *      number themselves. Each digit keeps its digit-layer index so it maps back to the original text.
 * @req 6, 6.1
 * @see requirements 6.3 step 2, 6.4
 */
import { LOOKALIKE_DIGITS, type DigitText } from "./normalize";

/** [VI] Số ký tự xen tối đa giữa hai chữ số cùng chuỗi. / [EN] Max characters between two digits of the same run. */
export const MAX_GAP = 3;

/** [VI] Một chuỗi số trích được. / [EN] An extracted digit run. */
export interface DigitRun {
  /** [VI] Các chữ số 0–9 của chuỗi. / [EN] The run's 0–9 digits. */
  digits: string;
  /** [VI] Vị trí trong lớp số của từng chữ số. / [EN] Digit-layer index of each digit. */
  at: number[];
  /** [VI] Các nhóm chữ số liền nhau, theo chỉ số chữ số [from, to). / [EN] Groups of adjacent digits, as digit index ranges [from, to). */
  groups: Array<{ from: number; to: number }>;
  /** [VI] Chữ xen giữa nhóm k và k+1. / [EN] Text between group k and k+1. */
  seps: string[];
}

const MOBILE = /^(?:0084|84|0)([35789]\d{8})$/;
const LANDLINE = /^(?:0084|84|0)(2\d{9})$/;

/**
 * [VI] Chuỗi chữ số có phải SĐT Việt Nam không: di động `(0|84|0084)` + `3|5|7|8|9` + 8 số, cố định `02x` + 8 số.
 *      Trả về dạng bắt đầu bằng 0, hoặc null.
 * [EN] Whether a digit string is a Vietnamese phone: mobile `(0|84|0084)` + `3|5|7|8|9` + 8 digits, landline `02x` +
 *      8 digits. Returns the form starting with 0, or null.
 * @req 6, 6.1
 */
export function strictPhone(digits: string): string | null {
  const match = MOBILE.exec(digits) ?? LANDLINE.exec(digits);
  return match ? `0${match[1] ?? ""}` : null;
}

const validDay = (value: string | undefined): boolean => {
  const day = Number(value);
  return day >= 1 && day <= 31;
};
const validMonth = (value: string | undefined): boolean => {
  const month = Number(value);
  return month >= 1 && month <= 12;
};

interface ProtectRule {
  re: RegExp;
  ok?: (match: RegExpExecArray) => boolean;
}

// [VI] Các dạng không được che (mục 6.4). Chạy trên lớp số nên "năm" đã thành "5", còn "trang", "bài" giữ nguyên.
// [EN] Shapes that must not be masked (section 6.4). They run on the digit layer, where "năm" is already "5" while
//      "trang", "bài" are unchanged.
const PROTECT_RULES: readonly ProtectRule[] = [
  // [VI] ISBN có tiền tố. / [EN] ISBN with its prefix.
  { re: /ISBN(?:-?1[03])?[:：]?\s*[\dXx](?:[\s-]?[\dXx]){9,16}/giu },
  // [VI] Mã có tiền tố chữ hoa: HV000123, GV0012, LOP2026. / [EN] Codes with an uppercase prefix: HV000123, GV0012.
  { re: /(?<![\p{L}\p{N}])\p{Lu}{2,5}[-_]?\d{3,}(?!\p{N})/gu },
  // [VI] Ngày yyyy-mm-dd. / [EN] Dates yyyy-mm-dd.
  {
    re: /(?<!\d)(?:19|20)\d{2}([-/.])(\d{1,2})\1(\d{1,2})(?!\d)(?![-/.]\d)/gu,
    ok: (m) => validMonth(m[2]) && validDay(m[3]),
  },
  // [VI] Ngày dd/mm/yyyy, dd/mm/yy, dd/mm (cả dấu - và .). / [EN] Dates dd/mm/yyyy, dd/mm/yy, dd/mm (also - and .).
  {
    re: /(?<!\d)(?<!\d[-/.])(\d{1,2})([-/.])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?!\d)(?![-/.]\d)/gu,
    ok: (m) => validDay(m[1]) && validMonth(m[3]),
  },
  // [VI] Tháng/năm: 12/2026. / [EN] Month/year: 12/2026.
  {
    re: /(?<!\d)(?<!\d[-/.])(\d{1,2})[-/.](?:19|20)\d{2}(?!\d)(?![-/.]\d)/gu,
    ok: (m) => validMonth(m[1]),
  },
  // [VI] Giờ 19:30, 9h30, 19:30:00. / [EN] Times 19:30, 9h30, 19:30:00.
  { re: /(?<!\d)(?<!\d[:.])(?:[01]?\d|2[0-4])\s?[:hHgG]\s?[0-5]\d(?::[0-5]\d)?(?!\d)/gu },
  // [VI] Giờ 7h, 21g, 8 giờ. / [EN] Times 7h, 21g, 8 giờ.
  { re: /(?<!\d)(?:[01]?\d|2[0-4])\s?(?:h|g|giờ)(?![\p{L}\p{N}])/giu },
  // [VI] Số đi với lượng từ tiếng Trung: 8点, 3月, 2026年, 12号, 5个. / [EN] Numbers with Chinese measure words.
  {
    re: /\d+(?:年|月|日|号|號|点|點|分|秒|岁|歲|个|個|块|塊|元|本|页|頁|课|課|次|天|位|口|张|張|件|周|週|星期|节|節|层|層|楼|樓)/gu,
  },
  // [VI] Tiền nhóm nghìn: 1.500.000, 1,500,000. / [EN] Grouped money: 1.500.000, 1,500,000.
  { re: /(?<![\d.,])[1-9]\d{0,2}(?:[.,]\d{3})+(?!\d)(?![.,]\d)/gu },
  // [VI] Số kèm đơn vị: 1,5tr, 1tr5, 500k, 3 triệu, 200đ, 50%, 9 điểm. / [EN] Numbers with a unit.
  {
    re: /(?<![\d.,])\d+(?:[.,]\d+)?\s?(?:đồng|vnđ|vnd|đ|₫|k|tr|triệu|nghìn|ngàn|tỷ|tỉ|usd|\$|%|元|块|塊|điểm|tuổi)(?:\d(?!\d))?(?![\p{L}])/giu,
  },
  // [VI] Số tròn nghìn bắt đầu bằng 1–9: 1500000. / [EN] Round thousands starting with 1–9: 1500000.
  { re: /(?<![\d.,])[1-9]\d*000(?!\d)/gu },
  // [VI] Ký hiệu tiền đứng trước. / [EN] Currency sign in front.
  { re: /[$¥￥]\s?\d+(?:[.,]\d+)*/gu },
  // [VI] Điểm hoặc phân số: 210/300, 8,5/10. / [EN] Scores or fractions: 210/300, 8,5/10.
  { re: /(?<![\d/.,])\d{1,3}(?:[.,]\d{1,2})?\/\d{1,3}(?!\d)(?!\/\d)/gu },
  // [VI] Số trang, bài, câu, lớp, phòng, buổi, thứ…, kể cả danh sách "bài 1, 2, 3". Không bắt đầu bằng 0.
  // [EN] Page, lesson, question, class, room, session, weekday numbers…, lists like "bài 1, 2, 3" too. No leading 0.
  {
    re: /(?<![\p{L}])(?:trang|tr\.|bài|câu|lớp|phòng|tầng|khóa|khoá|kỳ|kì|tuần|buổi|chương|phần|mục|tập|quyển|cấp|level|unit|lesson|page|p\.|hsk|thứ|ngày|tháng|lần|第)\s*[1-9]\d{0,3}(?:\s*(?:[-–~,]|và|đến|tới)\s*[1-9]\d{0,3})*(?!\d)/giu,
  },
];

/**
 * [VI] Đánh dấu các đơn vị của lớp số thuộc đoạn được bảo vệ (ngày, giờ, tiền, điểm, số trang/bài, mã HV, ISBN). Đoạn
 *      nào mà chính chữ số của nó là SĐT thì không bảo vệ (ví dụ "84.912.345.678").
 * [EN] Marks digit-layer units inside protected spans (dates, times, money, scores, page/lesson numbers, student
 *      codes, ISBNs). A span whose own digits form a phone number is not protected (e.g. "84.912.345.678").
 * @req 6, 6.1
 */
export function protectedUnits(source: DigitText): boolean[] {
  const marks = new Array<boolean>(source.text.length).fill(false);
  for (const rule of PROTECT_RULES) {
    rule.re.lastIndex = 0;
    for (const match of source.text.matchAll(rule.re)) {
      if (rule.ok && !rule.ok(match)) continue;
      if (strictPhone(match[0].replace(/\D/gu, ""))) continue;
      marks.fill(true, match.index, match.index + match[0].length);
    }
  }
  return marks;
}

// [VI] Đánh dấu đơn vị nằm trong một "từ" (chữ cái + chữ số liền nhau) có chữ số thật, nơi chữ cái giống số được map.
// [EN] Marks units inside a "word" (adjacent letters + digits) that holds a real digit, where look-alikes may map.
function lookalikeEligible(text: string): boolean[] {
  const marks = new Array<boolean>(text.length).fill(false);
  for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (/\d/u.test(match[0])) marks.fill(true, match.index, match.index + match[0].length);
  }
  return marks;
}

/** [VI] Tùy chọn trích chuỗi số. / [EN] Run extraction options. */
export interface ExtractOptions {
  /** [VI] Đơn vị được bảo vệ (từ `protectedUnits`). / [EN] Protected units (from `protectedUnits`). */
  protect?: readonly boolean[];
  /** [VI] Coi chữ cái giống số là chữ số. / [EN] Treat look-alike letters as digits. */
  lookalikes?: boolean;
}

/**
 * [VI] Trích các chuỗi số: chữ số cách nhau tối đa 3 ký tự (đếm theo code point), cắt ở từ chỉ hàng và đoạn được bảo
 *      vệ. Với `lookalikes`, chữ cái giống số nằm trong từ có chữ số thật được tính là chữ số; chỉ giữ chuỗi có từ 6
 *      chữ số trở lên.
 * [EN] Extracts digit runs: digits at most 3 characters apart (counted in code points), broken by magnitude words and
 *      protected spans. With `lookalikes`, look-alike letters inside a word holding a real digit count as digits;
 *      only runs of 6 or more digits are kept then.
 * @req 6, 6.1
 */
export function extractRuns(source: DigitText, options: ExtractOptions = {}): DigitRun[] {
  const { text, barrier } = source;
  const protect = options.protect;
  const eligible = options.lookalikes ? lookalikeEligible(text) : null;
  const runs: DigitRun[] = [];
  let current: DigitRun | null = null;
  let gap = 0;
  let broken = false;
  let lastDigitEnd = 0;

  const finish = (): void => {
    if (current && (!eligible || current.digits.length >= 6)) runs.push(current);
    current = null;
  };

  let i = 0;
  while (i < text.length) {
    const char = String.fromCodePoint(text.codePointAt(i) ?? 0);
    const isProtected = protect?.[i] === true;
    let digit: string | null = null;
    if (!isProtected) {
      if (char >= "0" && char <= "9") digit = char;
      else if (eligible?.[i] === true) digit = LOOKALIKE_DIGITS[char] ?? null;
    }
    if (digit !== null) {
      if (current !== null && gap <= MAX_GAP && !broken) {
        const run: DigitRun = current;
        if (gap > 0) {
          run.seps.push(text.slice(lastDigitEnd, i));
          run.groups.push({ from: run.digits.length, to: run.digits.length + 1 });
        } else {
          const last = run.groups.at(-1);
          if (last) last.to += 1;
        }
        run.digits += digit;
        run.at.push(i);
      } else {
        finish();
        current = { digits: digit, at: [i], groups: [{ from: 0, to: 1 }], seps: [] };
      }
      gap = 0;
      broken = false;
      lastDigitEnd = i + 1;
    } else {
      gap += 1;
      if (isProtected || barrier[i] === true) broken = true;
    }
    i += char.length;
  }
  finish();
  return runs;
}
