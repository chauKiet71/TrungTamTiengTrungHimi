/**
 * [VI] Bước 3, 5, 7 của pipeline (mục 6.3): nhận diện thông tin liên lạc trên hai lớp đã chuẩn hóa và trả về các đoạn
 *      cần che (vị trí trong văn bản gốc + dạng che theo mục 6.1).
 *      - SĐT: di động `(0|84|+84|0084)` + `3|5|7|8|9` + 8 số, cố định `02x` + 8 số, kiểm cả chuỗi đảo ngược và chuỗi có
 *        chữ cái giống số; chuỗi 10–15 số khác (không phải ngày, giờ, tiền, dãy đếm) cũng bị che.
 *      - Email kể cả dạng viết `a còng`, `at`, `chấm`, `dot`, `[at]`; `@tên`; ID sau từ khóa liên lạc (zalo, fb, phây,
 *        微信号, QQ…); link mạng xã hội/nhắn tin và scheme `tel:`; chuỗi Base64/hex giải mã ra SĐT, email, link.
 *      - Cờ SUSPICIOUS (không che): từ 6 chữ số gần từ khóa như `số`, `gọi`, `zalo`, `电话`, hoặc cụm tên riêng sau
 *        `face`/`fb`/`phây`.
 *      Ngoài ra có `detectAcross` kiểm SĐT bị tách qua nhiều tin nhắn (mục 6.3.4, phần ghép bộ đệm làm ở G3-08).
 * [EN] Steps 3, 5, 7 of the pipeline (section 6.3): detect contact details on the two normalised layers and return
 *      the spans to mask (original offsets + the section 6.1 masked form).
 *      - Phones: mobile `(0|84|+84|0084)` + `3|5|7|8|9` + 8 digits, landline `02x` + 8 digits, also checked reversed
 *        and with look-alike letters; other 10–15 digit runs (not dates, times, money, counting sequences) are masked.
 *      - Emails incl. spelled forms `a còng`, `at`, `chấm`, `dot`, `[at]`; `@handles`; IDs after a contact keyword
 *        (zalo, fb, phây, 微信号, QQ…); social/messaging links and the `tel:` scheme; Base64/hex strings decoding to a
 *        phone, email or link.
 *      - SUSPICIOUS flag (not masked): 6+ digits near keywords like `số`, `gọi`, `zalo`, `电话`, or a proper-name
 *        phrase after `face`/`fb`/`phây`.
 *      Also `detectAcross` checks a phone split across several messages (section 6.3.4; buffering is G3-08).
 * @req 6, 6.1
 * @see requirements 6.2 (evasions 1-15, 19-22), 6.3 steps 3, 4, 5, 7, 6.4
 */
import { extractRuns, protectedUnits, strictPhone, type DigitRun } from "./extract";
import { HIDDEN_LINK, MASK_STARS, maskEmailValue, maskHandleValue, maskPhoneValue } from "./mask";
import { normalizeText, toDigitText, type DigitText, type Normalized } from "./normalize";

/** [VI] Cờ gắn cho tin nhắn (mục 6.5). / [EN] Message flags (section 6.5). */
export type GuardFlag = "PHONE_MASKED" | "CONTACT_MASKED" | "SUSPICIOUS";

/** [VI] Loại thông tin liên lạc tìm thấy. / [EN] Kind of contact detail found. */
export type DetectionKind = "phone" | "email" | "handle" | "id" | "link" | "encoded";

/** [VI] Một đoạn cần che trong văn bản gốc. / [EN] A span of the original text to mask. */
export interface Detection {
  /** [VI] Loại thông tin. / [EN] Kind of detail. */
  kind: DetectionKind;
  /** [VI] Vị trí bắt đầu trong văn bản gốc. / [EN] Start offset in the original text. */
  start: number;
  /** [VI] Vị trí kết thúc (không tính). / [EN] End offset (exclusive). */
  end: number;
  /** [VI] Dạng đã che thay vào. / [EN] Masked form to put in. */
  text: string;
  /** [VI] Cờ tương ứng. / [EN] Matching flag. */
  flag: "PHONE_MASKED" | "CONTACT_MASKED";
}

/** [VI] Kết quả phân tích một đoạn chữ. / [EN] Analysis result of one text. */
export interface Analysis {
  /** [VI] Các đoạn cần che, không chồng nhau. / [EN] Non-overlapping spans to mask. */
  detections: Detection[];
  /** [VI] Có dấu hiệu nghi ngờ (không che). / [EN] Suspicious signs (not masked). */
  suspicious: boolean;
}

interface Candidate extends Detection {
  priority: number;
}

// [VI] Thứ tự ưu tiên khi hai đoạn chồng nhau: link > mã hóa > email > SĐT > @tên > ID > chuỗi 10–15 số.
// [EN] Priority when two spans overlap: link > encoded > email > phone > handle > ID > generic 10–15 digit run.
const PRIORITY = { link: 0, encoded: 1, email: 2, phone: 3, handle: 4, id: 5, generic: 6 } as const;

// [VI] Vị trí gốc của đoạn [from, to) trong một lớp đã chuẩn hóa. / [EN] Original span of [from, to) in a layer.
function originalSpan(layer: Normalized, from: number, to: number): { start: number; end: number } {
  return { start: layer.starts[from] ?? 0, end: layer.ends[to - 1] ?? 0 };
}

// ---------------------------------------------------------------------------------------------------------------
// [VI] Số điện thoại. / [EN] Phone numbers.
// ---------------------------------------------------------------------------------------------------------------

interface DigitHit {
  from: number;
  to: number;
  phone: string;
}

// [VI] Tìm SĐT bắt đầu và kết thúc ở ranh giới nhóm số, lấy đoạn dài nhất rồi xét tiếp phần sau.
// [EN] Find phones starting and ending on group boundaries, longest first, then continue after it.
function hitsInGroups(
  digits: string,
  groups: ReadonlyArray<{ from: number; to: number }>,
): DigitHit[] {
  const hits: DigitHit[] = [];
  let first = 0;
  while (first < groups.length) {
    const from = groups[first]?.from ?? 0;
    let best: DigitHit | null = null;
    let bestLast = first;
    for (let last = first; last < groups.length; last += 1) {
      const to = groups[last]?.to ?? 0;
      if (to - from > 15) break;
      const phone = strictPhone(digits.slice(from, to));
      if (phone) {
        best = { from, to, phone };
        bestLast = last;
      }
    }
    if (best) {
      hits.push(best);
      first = bestLast + 1;
    } else {
      first += 1;
    }
  }
  return hits;
}

// [VI] Như trên nhưng đọc chuỗi theo chiều ngược (cách lách 14). / [EN] Same, reading the run backwards (evasion 14).
function reversedHits(run: DigitRun): DigitHit[] {
  const size = run.digits.length;
  const digits = Array.from(run.digits).reverse().join("");
  const groups = run.groups.map((g) => ({ from: size - g.to, to: size - g.from })).reverse();
  return hitsInGroups(digits, groups).map((hit) => ({
    from: size - hit.to,
    to: size - hit.from,
    phone: hit.phone,
  }));
}

// [VI] Dãy đếm, cấp số cộng, danh sách số nhỏ, danh sách năm, số tròn nghìn: không che theo luật 10–15 số.
// [EN] Counting sequences, arithmetic progressions, lists of small numbers, lists of years, round thousands: exempt
//      from the 10–15 digit rule.
function benignRun(run: DigitRun): boolean {
  const { digits, groups, seps } = run;
  let up = true;
  let down = true;
  for (let k = 1; k < digits.length; k += 1) {
    const prev = Number(digits[k - 1]);
    const cur = Number(digits[k]);
    if ((prev + 1) % 10 !== cur) up = false;
    if ((cur + 1) % 10 !== prev) down = false;
  }
  if (up || down) return true;
  const values = groups.map((g) => Number(digits.slice(g.from, g.to)));
  if (values.length >= 3) {
    const step = (values[1] ?? 0) - (values[0] ?? 0);
    if (values.every((value, k) => k === 0 || value - (values[k - 1] ?? 0) === step)) return true;
  }
  if (
    groups.length >= 5 &&
    groups.every((g) => g.to - g.from <= 2) &&
    seps.some((sep) => /[,;、，]/u.test(sep))
  ) {
    return true;
  }
  // [VI] Danh sách năm: "2024 2025 2026". / [EN] A list of years: "2024 2025 2026".
  const years = groups.filter((g) => /^(?:19|20)\d{2}$/u.test(digits.slice(g.from, g.to)));
  if (years.length >= 2 && groups.every((g) => g.to - g.from <= 4)) return true;
  return groups.length === 1 && /^[1-9]\d*000$/u.test(digits);
}

/** [VI] Một SĐT tìm thấy trên lớp số. / [EN] A phone found on the digit layer. */
interface PhoneMatch {
  at: number[];
  value: string;
  generic: boolean;
  fromB: number;
  toB: number;
}

// [VI] Đổi một đoạn chữ số của chuỗi thành SĐT tìm thấy, nới về trước để lấy dấu "+" hoặc "(" đứng sát.
// [EN] Turn a digit range of a run into a phone match, widening left to take an adjacent "+" or "(".
function toMatch(source: DigitText, run: DigitRun, hit: DigitHit, generic: boolean): PhoneMatch {
  const at = run.at.slice(hit.from, hit.to);
  let fromB = Math.min(...at);
  const toB = Math.max(...at) + 1;
  while (fromB > 0 && "+(".includes(source.text.charAt(fromB - 1))) fromB -= 1;
  return { at, value: hit.phone, generic, fromB, toB };
}

const overlapsAny = (match: PhoneMatch, others: readonly PhoneMatch[]): boolean =>
  others.some((other) => match.fromB < other.toB && other.fromB < match.toB);

/**
 * [VI] Tìm SĐT trên lớp số: chiều xuôi, chiều ngược, có chữ cái giống số (chuỗi ≥ 6 chữ số), và nếu `generic` thì cả
 *      chuỗi 10–15 số không thuộc dạng được miễn.
 * [EN] Finds phones on the digit layer: forward, reversed, with look-alike letters (runs of 6+ digits), and with
 *      `generic` also 10–15 digit runs that are not exempt.
 */
function phoneMatches(
  source: DigitText,
  protect: readonly boolean[],
  generic: boolean,
): PhoneMatch[] {
  const matches: PhoneMatch[] = [];
  for (const run of extractRuns(source, { protect })) {
    const forward = hitsInGroups(run.digits, run.groups).map((hit) =>
      toMatch(source, run, hit, false),
    );
    const backward = reversedHits(run)
      .map((hit) => toMatch(source, run, hit, false))
      .filter((match) => !overlapsAny(match, forward));
    matches.push(...forward, ...backward);
    const size = run.digits.length;
    if (generic && forward.length + backward.length === 0 && size >= 10 && size <= 15) {
      if (!benignRun(run)) {
        matches.push(toMatch(source, run, { from: 0, to: size, phone: run.digits }, true));
      }
    }
  }
  for (const run of extractRuns(source, { protect, lookalikes: true })) {
    for (const hit of hitsInGroups(run.digits, run.groups)) {
      const match = toMatch(source, run, hit, false);
      if (!overlapsAny(match, matches)) matches.push(match);
    }
  }
  return matches;
}

function phoneCandidates(source: DigitText, protect: readonly boolean[]): Candidate[] {
  return phoneMatches(source, protect, true).map((match) => ({
    kind: "phone",
    ...originalSpan(source, match.fromB, match.toB),
    text: maskPhoneValue(match.value),
    flag: "PHONE_MASKED",
    priority: match.generic ? PRIORITY.generic : PRIORITY.phone,
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// [VI] Link và scheme. / [EN] Links and schemes.
// ---------------------------------------------------------------------------------------------------------------

const LINK_DOMAINS = [
  "chat\\.zalo\\.me",
  "zalo\\.me",
  "zaloapp\\.com",
  "facebook\\.com",
  "fb\\.com",
  "fb\\.me",
  "fb\\.watch",
  "m\\.me",
  "messenger\\.com",
  "t\\.me",
  "telegram\\.me",
  "telegram\\.dog",
  "instagram\\.com",
  "instagr\\.am",
  "tiktok\\.com",
  "wa\\.me",
  "wa\\.link",
  "whatsapp\\.com",
  "line\\.me",
  "lin\\.ee",
  "weixin\\.qq\\.com",
  "wechat\\.com",
  "qq\\.com",
  "skype\\.com",
  "viber\\.com",
  "discord\\.gg",
  "discord\\.com",
  "snapchat\\.com",
  "kakao\\.com",
  "threads\\.net",
  "twitter\\.com",
  "x\\.com",
];
const LINK_RE = new RegExp(
  String.raw`(?<![\w.@-])(?:https?:\/\/)?(?:[\w-]+\.)*(?:${LINK_DOMAINS.join("|")})(?![\w-])(?:[\/?#]\S*)?`,
  "giu",
);
const PHONE_SCHEME_RE = /(?<!\p{L})(?:tel|callto|sms):\s*\+?[\d\s().-]*\d/giu;
const OTHER_SCHEME_RE =
  /(?<!\p{L})(?:mailto:\S+|(?:tg|whatsapp|viber|weixin|zalo|fb-messenger|line|skype):\/\/\S+)/giu;

function linkCandidates(source: Normalized): Candidate[] {
  const out: Candidate[] = [];
  const add = (re: RegExp, flag: Detection["flag"]): void => {
    for (const match of source.text.matchAll(re)) {
      // [VI] Bỏ dấu câu dính cuối link. / [EN] Drop trailing punctuation stuck to the link.
      const value = match[0].replace(/[.,;:!?)\]}'"]+$/u, "");
      out.push({
        kind: "link",
        ...originalSpan(source, match.index, match.index + value.length),
        text: HIDDEN_LINK,
        flag,
        priority: PRIORITY.link,
      });
    }
  };
  add(LINK_RE, "CONTACT_MASKED");
  add(PHONE_SCHEME_RE, "PHONE_MASKED");
  add(OTHER_SCHEME_RE, "CONTACT_MASKED");
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// [VI] Email và @tên. / [EN] Emails and @handles.
// ---------------------------------------------------------------------------------------------------------------

const AT_WORDS = String.raw`a\s*còng|a\s*cong|còng|a\s*móc|a\s*moc`;
const AT_FORM = String.raw`(?:@|\s+@\s+|\s*[(\[{]\s*(?:@|at|${AT_WORDS})\s*[)\]}]\s*|\s+(?:at|${AT_WORDS})\s+)`;
const DOT_FORM = String.raw`(?:\s*\.\s*|\s*[(\[{]\s*(?:\.|dot|chấm|cham)\s*[)\]}]\s*|\s+(?:dot|chấm|cham)\s+)`;
const LABEL = String.raw`[a-z0-9][a-z0-9-]*`;
const EMAIL_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}._%+-])([\p{L}\p{N}][\p{L}\p{N}._%+-]*)(${AT_FORM})(${LABEL}(?:${DOT_FORM}${LABEL})*)`,
  "giu",
);
const LABEL_STEP = new RegExp(String.raw`(${LABEL})(${DOT_FORM})?`, "iuy");
const TLDS = new Set<string>(
  "com net org edu gov vn cn io me info co biz us uk jp kr hk tw sg de fr ru in au ca app dev xyz online site".split(
    " ",
  ),
);
const PROVIDERS = new Set<string>(
  "gmail googlemail yahoo ymail hotmail outlook live msn icloud qq 163 126 sina sohu foxmail proton protonmail zoho aol gmx yandex".split(
    " ",
  ),
);

function emailCandidates(source: Normalized): Candidate[] {
  const out: Candidate[] = [];
  for (const match of source.text.matchAll(EMAIL_RE)) {
    const local = match[1] ?? "";
    const at = match[2] ?? "";
    const domainText = match[3] ?? "";
    const labels: Array<{ value: string; end: number }> = [];
    LABEL_STEP.lastIndex = 0;
    let step = LABEL_STEP.exec(domainText);
    while (step) {
      labels.push({
        value: (step[1] ?? "").toLowerCase(),
        end: step.index + (step[1] ?? "").length,
      });
      if (!step[2]) break;
      step = LABEL_STEP.exec(domainText);
    }
    // [VI] Giữ tới đuôi tên miền cuối cùng (.com, .vn…); không có thì nhận tên nhà cung cấp (gmail, yahoo…).
    // [EN] Keep up to the last known TLD (.com, .vn…); otherwise accept a known provider name (gmail, yahoo…).
    let keep = -1;
    labels.forEach((label, index) => {
      if (index >= 1 && TLDS.has(label.value)) keep = index;
    });
    const literal = at === "@";
    const englishAt = /^\s+at\s+$/iu.test(at);
    if (keep < 0 && !englishAt && PROVIDERS.has(labels[0]?.value ?? "")) keep = 0;
    const lastLabel = labels.at(-1)?.value ?? "";
    if (keep < 0 && literal && labels.length >= 2 && /^[a-z]{2,}$/u.test(lastLabel)) {
      keep = labels.length - 1;
    }
    const kept = labels[keep];
    if (!kept) continue;
    const domain = labels
      .slice(0, keep + 1)
      .map((label) => label.value)
      .join(".");
    const end = match.index + local.length + at.length + kept.end;
    out.push({
      kind: "email",
      ...originalSpan(source, match.index, end),
      text: maskEmailValue(local, domain),
      flag: "CONTACT_MASKED",
      priority: PRIORITY.email,
    });
  }
  return out;
}

const HANDLE_RE = /(?<![\p{L}\p{N}*._%+@-])@([\p{L}\p{N}_.]{3,})/gu;

function handleCandidates(source: Normalized): Candidate[] {
  const out: Candidate[] = [];
  for (const match of source.text.matchAll(HANDLE_RE)) {
    const core = (match[1] ?? "").replace(/\.+$/u, "");
    if (Array.from(core).length < 3) continue;
    out.push({
      kind: "handle",
      ...originalSpan(source, match.index, match.index + 1 + core.length),
      text: maskHandleValue(`@${core}`),
      flag: "CONTACT_MASKED",
      priority: PRIORITY.handle,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// [VI] ID sau từ khóa liên lạc. / [EN] IDs after a contact keyword.
// ---------------------------------------------------------------------------------------------------------------

const ID_KEYWORDS =
  "zalo|za\\s*lo|facebook|face|fb|phây|phay|phở\\s*bò|pho\\s*bo|telegram|tele|ig|insta|instagram|tiktok|tik\\s*tok|wechat|weixin|wx|vx|qq|line|skype|viber|whatsapp|kakaotalk|kakao|messenger|snapchat|discord";
const ID_KEYWORD_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${ID_KEYWORDS})(?![\p{L}\p{N}])|微信号|微信號|微信|微訊|扣扣`,
  "giu",
);
const ID_KEYWORD_WORDS = new Set<string>(ID_KEYWORDS.split("|").filter((w) => !w.includes("\\")));
const ID_WINDOW = 30;
const ID_TOKEN_RE = /@?[\p{L}\p{N}_.]+/gu;
// [VI] Một âm tiết tiếng Việt viết không dấu ("trung", "minh", "nguyen"): là chữ thường, không phải ID.
// [EN] A Vietnamese syllable written without accents ("trung", "minh", "nguyen"): ordinary text, not an ID.
const VI_SYLLABLE =
  /^(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdghklmnpqrstvx])?[aeiouy]{1,3}(?:ng|nh|ch|[cmnpt])?$/u;
const ID_STOPWORDS = new Set<string>(
  (
    "là của mình em anh chị cô thầy bạn tôi tớ lớp nhóm nha nhé nhá ạ ơi đi đó này kia đây không có được đc rồi " +
    "với cho ở tên tài khoản số sđt sdt gọi nhắn tìm kiếm kết hoặc hay và thì mà " +
    "id nick nickname acc account tk link user username name add addfriend inbox ib ibx call video chat group " +
    "search my me is the this that here there please pls plz ok oke okay hello hi at on in of and or contact " +
    "friend friends page official profile message number phone with your mine them they will have from about " +
    "class teacher student students online offline code scan qrcode thanks thank sorry also just only more " +
    "some what when where which who why how does dont cant not yes sure later today tomorrow tonight now"
  ).split(/\s+/u),
);

function idCandidates(source: Normalized): Candidate[] {
  const out: Candidate[] = [];
  const text = source.text;
  for (const keyword of text.matchAll(ID_KEYWORD_RE)) {
    const after = keyword.index + keyword[0].length;
    const token = new RegExp(ID_TOKEN_RE.source, "gu");
    token.lastIndex = after;
    for (let match = token.exec(text); match; match = token.exec(text)) {
      if (match.index > after + ID_WINDOW) break;
      const value = match[0].replace(/\.+$/u, "");
      const core = value.startsWith("@") ? value.slice(1) : value;
      const lower = core.toLowerCase();
      if (core.length === 0 || ID_STOPWORDS.has(lower) || ID_KEYWORD_WORDS.has(lower)) continue;
      // [VI] Chữ có dấu hoặc chữ Hán: lời nói bình thường, đọc tiếp. / [EN] Accented or Han words: plain speech, read on.
      if (!/^[A-Za-z0-9_.]+$/u.test(core)) continue;
      if (/^[a-z]+$/iu.test(core) && VI_SYLLABLE.test(lower)) continue;
      if (/^\d+$/u.test(core) ? core.length < 5 : core.length < 4) continue;
      out.push({
        kind: "id",
        ...originalSpan(source, match.index, match.index + value.length),
        text: maskHandleValue(value),
        flag: "CONTACT_MASKED",
        priority: PRIORITY.id,
      });
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// [VI] Base64 và hex. / [EN] Base64 and hex.
// ---------------------------------------------------------------------------------------------------------------

const B64_RE = /(?<![A-Za-z0-9+/=_-])[A-Za-z0-9+/_-]{12,}={0,2}(?![A-Za-z0-9+/=_-])/gu;
const HEX_RE = /(?<![A-Za-z0-9])(?:0x)?[0-9A-Fa-f]{12,}(?![A-Za-z0-9])/gu;
const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * [VI] Giải mã Base64 (cả biến thể URL `-_`, thiếu dấu `=`) thành byte, hoặc null nếu sai dạng.
 * [EN] Decodes Base64 (also the URL variant `-_`, missing `=` padding) into bytes, or null when malformed.
 * @req 6
 */
export function decodeBase64(value: string): Uint8Array | null {
  const clean = value.replace(/=+$/u, "").replace(/-/gu, "+").replace(/_/gu, "/");
  if (clean.length % 4 === 1) return null;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const index = B64_ALPHABET.indexOf(char);
    if (index < 0) return null;
    buffer = (buffer << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

/**
 * [VI] Giải mã chuỗi hex (có thể có tiền tố `0x`, độ dài chẵn) thành byte, hoặc null.
 * [EN] Decodes a hex string (optional `0x` prefix, even length) into bytes, or null.
 * @req 6
 */
export function decodeHex(value: string): Uint8Array | null {
  const clean = value.replace(/^0x/iu, "");
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/iu.test(clean)) return null;
  const bytes: number[] = [];
  for (let k = 0; k < clean.length; k += 2) bytes.push(parseInt(clean.slice(k, k + 2), 16));
  return Uint8Array.from(bytes);
}

// [VI] Byte → chữ UTF-8 in được, hoặc null nếu sai UTF-8 hay có ký tự điều khiển. / [EN] Bytes → printable UTF-8, else null.
function printableUtf8(bytes: Uint8Array | null): string | null {
  if (!bytes || bytes.length === 0) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return /^[^\p{C}]*$/u.test(text.replace(/[\n\r\t]/gu, "")) ? text : null;
  } catch {
    return null;
  }
}

function encodedCandidates(source: Normalized): Candidate[] {
  const out: Candidate[] = [];
  const tryDecode = (re: RegExp, decode: (value: string) => Uint8Array | null): void => {
    for (const match of source.text.matchAll(re)) {
      const decoded = printableUtf8(decode(match[0]));
      if (!decoded) continue;
      const inner = analyzeText(decoded, false).detections.filter(
        (d) => d.kind === "phone" || d.kind === "email" || d.kind === "link",
      );
      if (inner.length === 0) continue;
      out.push({
        kind: "encoded",
        ...originalSpan(source, match.index, match.index + match[0].length),
        text: inner.map((d) => d.text).join(" "),
        flag: inner.some((d) => d.flag === "PHONE_MASKED") ? "PHONE_MASKED" : "CONTACT_MASKED",
        priority: PRIORITY.encoded,
      });
    }
  };
  tryDecode(B64_RE, decodeBase64);
  tryDecode(HEX_RE, decodeHex);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// [VI] Cờ SUSPICIOUS. / [EN] SUSPICIOUS flag.
// ---------------------------------------------------------------------------------------------------------------

const SUSPICIOUS_RE =
  /(?<![\p{L}\p{N}])(?:số|sđt|sdt|đt|điện\s*thoại|dien\s*thoai|gọi|goi|liên\s*hệ|lien\s*he|zalo|face|facebook)(?![\p{L}\p{N}])|电话|電話|手机|手機|微信/giu;
const NAME_KEYWORD_RE =
  /(?<![\p{L}\p{N}])(?:face|facebook|fb|phây|phay|phở\s*bò)(?![\p{L}\p{N}])/giu;
const NAME_PHRASE_RE = /\p{Lu}\p{Ll}*(?:\s+\p{Lu}\p{Ll}*)+/u;
const SUSPICIOUS_WINDOW = 30;
const SUSPICIOUS_DIGITS = 6;

function isSuspicious(
  text: Normalized,
  digits: DigitText,
  protect: readonly boolean[],
  masked: readonly Detection[],
): boolean {
  // [VI] Vị trí gốc các chữ số chưa bị che, gom theo từng chuỗi số. / [EN] Original offsets of unmasked digits, per run.
  const runs = extractRuns(digits, { protect }).map((run) =>
    run.at
      .map((index) => digits.starts[index] ?? 0)
      .filter((offset) => !masked.some((d) => offset >= d.start && offset < d.end)),
  );
  for (const keyword of text.text.matchAll(SUSPICIOUS_RE)) {
    const span = originalSpan(text, keyword.index, keyword.index + keyword[0].length);
    const from = span.start - SUSPICIOUS_WINDOW;
    const to = span.end + SUSPICIOUS_WINDOW;
    const near = (offsets: number[]): number => offsets.filter((p) => p >= from && p < to).length;
    if (runs.some((offsets) => near(offsets) >= SUSPICIOUS_DIGITS)) return true;
  }
  for (const keyword of text.text.matchAll(NAME_KEYWORD_RE)) {
    const after = keyword.index + keyword[0].length;
    if (NAME_PHRASE_RE.test(text.text.slice(after, after + SUSPICIOUS_WINDOW))) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// [VI] Ghép lại. / [EN] Putting it together.
// ---------------------------------------------------------------------------------------------------------------

// [VI] Giữ đoạn ưu tiên cao hơn, rồi đoạn đứng trước, rồi đoạn dài hơn; bỏ đoạn chồng lên đoạn đã giữ.
// [EN] Keep higher priority, then earlier, then longer spans; drop any span overlapping a kept one.
function resolve(candidates: Candidate[]): Detection[] {
  const sorted = [...candidates].sort(
    (a, b) => a.priority - b.priority || a.start - b.start || b.end - a.end,
  );
  const kept: Detection[] = [];
  for (const { priority: _priority, ...item } of sorted) {
    if (item.end <= item.start) continue;
    if (kept.some((other) => item.start < other.end && other.start < item.end)) continue;
    kept.push(item);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/**
 * [VI] Phân tích một đoạn chữ: chuẩn hóa, trích chuỗi số, nhận diện mọi loại thông tin liên lạc, trả về các đoạn cần
 *      che (không chồng nhau, theo thứ tự) và cờ nghi ngờ. `decode` = thử giải mã Base64/hex (tắt khi đang phân tích
 *      chữ đã giải mã để không lặp vô hạn).
 * [EN] Analyses a text: normalise, extract digit runs, detect every kind of contact detail, return the spans to mask
 *      (non-overlapping, in order) and the suspicious flag. `decode` = try Base64/hex decoding (off while analysing
 *      already-decoded text, so it never recurses forever).
 * @req 6, 6.1
 */
export function analyzeText(input: string, decode = true): Analysis {
  const text = normalizeText(input);
  const digits = toDigitText(text);
  const protect = protectedUnits(digits);
  const detections = resolve([
    ...linkCandidates(text),
    ...(decode ? encodedCandidates(text) : []),
    ...emailCandidates(text),
    ...phoneCandidates(digits, protect),
    ...handleCandidates(text),
    ...idCandidates(text),
  ]);
  return { detections, suspicious: isSuspicious(text, digits, protect, detections) };
}

/** [VI] Kết quả kiểm SĐT tách qua nhiều tin. / [EN] Result of checking a phone split across messages. */
export interface AcrossResult {
  /** [VI] Ghép lại có ra SĐT trải qua từ 2 tin trở lên. / [EN] Whether joining yields a phone spanning 2+ messages. */
  matched: boolean;
  /** [VI] Chỉ số các tin chứa một phần SĐT. / [EN] Indexes of the messages holding part of a phone. */
  messages: number[];
  /** [VI] SĐT đã che (dạng mục 6.1) tìm được. / [EN] The phones found, in masked (section 6.1) form. */
  phones: string[];
  /** [VI] Văn bản từng tin sau khi thay phần chứa SĐT bằng 8 sao. / [EN] Each message with its phone part replaced by 8 stars. */
  texts: string[];
}

/**
 * [VI] Ghép nhiều tin nhắn (mỗi tin một dòng) rồi tìm SĐT Việt Nam bị tách qua các tin (cách lách 13, ví dụ `0912` →
 *      `345` → `678`). Chỉ báo SĐT trải từ 2 tin trở lên; SĐT nằm gọn trong một tin đã do `guardText` che. Trả về chỉ
 *      số các tin liên quan và bản che từng tin (phần chứa số thay bằng 8 sao). Bộ đệm 5 tin/10 phút làm ở G3-08.
 * [EN] Joins several messages (one per line) and looks for a Vietnamese phone split across them (evasion 13, e.g.
 *      `0912` → `345` → `678`). Only phones spanning 2+ messages are reported; a phone inside one message is already
 *      masked by `guardText`. Returns the involved message indexes and a masked copy of each message (the part
 *      holding digits replaced by 8 stars). The 5-message/10-minute buffer is G3-08.
 * @req 6, 6.1
 */
export function detectAcross(texts: readonly string[]): AcrossResult {
  const joined = texts.join("\n");
  const bounds: Array<{ start: number; end: number }> = [];
  let offset = 0;
  for (const text of texts) {
    bounds.push({ start: offset, end: offset + text.length });
    offset += text.length + 1;
  }
  const messageOf = (position: number): number =>
    bounds.findIndex((b) => position >= b.start && position < b.end);
  const normalized = toDigitText(normalizeText(joined));
  const protect = protectedUnits(normalized);
  const spans = texts.map((): { start: number; end: number } | null => null);
  const messages = new Set<number>();
  const phones: string[] = [];
  for (const match of phoneMatches(normalized, protect, false)) {
    const owners = new Set(match.at.map((index) => messageOf(normalized.starts[index] ?? 0)));
    if (owners.size < 2) continue;
    phones.push(maskPhoneValue(match.value));
    for (const index of match.at) {
      const start = normalized.starts[index] ?? 0;
      const end = normalized.ends[index] ?? start;
      const owner = messageOf(start);
      const bound = bounds[owner];
      if (!bound) continue;
      messages.add(owner);
      const local = { start: start - bound.start, end: end - bound.start };
      const prev = spans[owner];
      spans[owner] = prev
        ? { start: Math.min(prev.start, local.start), end: Math.max(prev.end, local.end) }
        : local;
    }
  }
  return {
    matched: phones.length > 0,
    messages: [...messages].sort((a, b) => a - b),
    phones,
    texts: texts.map((text, index) => {
      const span = spans[index];
      return span ? `${text.slice(0, span.start)}${MASK_STARS}${text.slice(span.end)}` : text;
    }),
  };
}
