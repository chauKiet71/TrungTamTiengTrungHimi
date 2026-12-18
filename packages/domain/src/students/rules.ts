/**
 * [VI] Luật thuần cho đồng ý của phụ huynh (3A, G1-10): tuổi tính theo ngày ở Việt Nam, loại file scan nhận theo nội dung
 *      (không tin đuôi file), che số điện thoại, nội dung SMS không dấu cho vừa một tin. Không đụng DB hay mạng.
 * [EN] Pure rules for parental consent (3A, G1-10): age by the Vietnam calendar date, scan file type judged by content
 *      (never by the extension), phone masking, accent-free SMS text that fits one message. No DB or network.
 * @req 3A, 8.2
 */
import { stripAccents } from "@ttt/shared";

/** [VI] Dưới tuổi này cần phụ huynh đồng ý. / [EN] Below this age, parental consent is required. */
export const ADULT_AGE = 18;

/** [VI] Dung lượng tối đa của file scan. / [EN] Maximum scan file size. */
export const MAX_SCAN_BYTES = 10 * 1024 * 1024;

/** [VI] Phiếu ký quá chừng này ngày thì không nhận. / [EN] Forms signed longer ago than this are refused. */
export const MAX_FORM_AGE_DAYS = 365;

/** [VI] Mã SMS sống 10 phút. / [EN] SMS codes live 10 minutes. */
export const CONSENT_CODE_SECONDS = 10 * 60;

/** [VI] Gửi lại mã sau 60 giây. / [EN] A code may be resent after 60 seconds. */
export const CONSENT_RESEND_SECONDS = 60;

/** [VI] Tối đa 5 tin mỗi ngày cho một phụ huynh. / [EN] At most 5 messages a day per guardian. */
export const CONSENT_CODES_PER_DAY = 5;

/** [VI] Sai 5 lần thì mã hết hiệu lực. / [EN] Five wrong tries void the code. */
export const CONSENT_CODE_ATTEMPTS = 5;

const DAY_MS = 24 * 60 * 60 * 1000;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * [VI] Ngày hôm nay ở Việt Nam (UTC+7, không đổi giờ), dạng nửa đêm UTC như cột `@db.Date`.
 * [EN] Today's date in Vietnam (UTC+7, no DST), as UTC midnight like a `@db.Date` column.
 * @req 3A
 */
export function vnToday(now: Date): Date {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

/**
 * [VI] Số tuổi tròn vào một ngày (cả hai là nửa đêm UTC). Sinh 29/2 thì năm không nhuận tròn tuổi vào 1/3.
 * [EN] Whole years of age on a date (both UTC midnight). Born on 29 Feb: the birthday falls on 1 Mar in common years.
 * @req 3A
 */
export function ageOn(dateOfBirth: Date, day: Date): number {
  let age = day.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    day.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (day.getUTCMonth() === dateOfBirth.getUTCMonth() &&
      day.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/**
 * [VI] Sinh sau ngày này thì còn dưới 18 tuổi hôm nay. / [EN] Born after this date means under 18 today.
 * @req 3A
 */
export function adultCutoff(today: Date): Date {
  return new Date(
    Date.UTC(today.getUTCFullYear() - ADULT_AGE, today.getUTCMonth(), today.getUTCDate()),
  );
}

/**
 * [VI] Đọc chuỗi `YYYY-MM-DD` thành ngày (nửa đêm UTC); sai dạng hoặc ngày không có thật thì null.
 * [EN] Parses `YYYY-MM-DD` into a date (UTC midnight); malformed or impossible dates give null.
 * @req 3A
 */
export function parseIsoDate(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

/**
 * [VI] Ngày ký phiếu hợp lệ: không ở tương lai, không quá 1 năm. / [EN] Valid signing date: not future, ≤ 1 year old.
 * @req 3A
 */
export function isAcceptableSigningDate(signedOn: Date, today: Date): boolean {
  const days = (today.getTime() - signedOn.getTime()) / DAY_MS;
  return days >= 0 && days <= MAX_FORM_AGE_DAYS;
}

/** [VI] Loại file scan nhận được. / [EN] Accepted scan file types. */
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
 * @req 3A, 9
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

/**
 * [VI] Che số điện thoại, chỉ để 3 số đầu và 3 số cuối: `090•••005`. / [EN] Masks a phone number to its first and last 3 digits.
 * @req 3A, 3B
 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return "•••";
  return `${digits.slice(0, 3)}•••${digits.slice(-3)}`;
}

export { stripAccents };

/** [VI] Tuổi hợp lý của HV khi nhập học. / [EN] Plausible student age at enrolment. */
export const MIN_STUDENT_AGE = 3;
export const MAX_STUDENT_AGE = 99;

/**
 * [VI] Ngày sinh hợp lệ cho HV mới: không ở tương lai, tuổi 3–99 (bắt lỗi gõ nhầm năm). / [EN] A valid birth date for a
 *      new student: not in the future, aged 3–99 (catches year typos).
 * @req 3B
 */
export function isPlausibleBirthDate(dateOfBirth: Date, today: Date): boolean {
  const age = ageOn(dateOfBirth, today);
  return dateOfBirth <= today && age >= MIN_STUDENT_AGE && age <= MAX_STUDENT_AGE;
}

/**
 * [VI] Chuẩn hóa số di động Việt Nam về dạng 10 số bắt đầu bằng 0: bỏ khoảng trắng, chấm, gạch; +84/84 thành 0.
 *      Không hợp lệ thì trả null. "+84 90 123 4567" → "0901234567".
 * [EN] Normalises a Vietnamese mobile number to 10 digits starting with 0: drops spaces, dots, dashes; +84/84 becomes 0.
 *      Returns null when invalid. "+84 90 123 4567" → "0901234567".
 * @req 3A, 3B
 */
export function normalizeVnPhone(raw: string): string | null {
  let digits = raw.replace(/[\s.()-]/g, "");
  if (digits.startsWith("+84")) digits = `0${digits.slice(3)}`;
  else if (/^84\d{9}$/.test(digits)) digits = `0${digits.slice(2)}`;
  return /^0[35789]\d{8}$/.test(digits) ? digits : null;
}

/** [VI] Quan hệ gợi ý trong form. / [EN] Relationships suggested in the form. */
export const GUARDIAN_RELATIONSHIPS = [
  "Bố",
  "Mẹ",
  "Ông",
  "Bà",
  "Anh",
  "Chị",
  "Người giám hộ",
] as const;

/** [VI] Độ dài tối đa của ô quan hệ. / [EN] Maximum relationship length. */
export const MAX_RELATIONSHIP_LENGTH = 30;

/**
 * [VI] Mã HV kế tiếp: HV0001, HV0002, … từ mã lớn nhất hiện có. / [EN] Next student code: HV0001, HV0002, … from the
 *      largest existing one.
 * @req 3B
 */
export function nextStudentCode(latest: string | null): string {
  const current = latest ? Number(/^HV(\d+)$/.exec(latest)?.[1] ?? "0") : 0;
  return `HV${String(current + 1).padStart(4, "0")}`;
}

/**
 * [VI] Nội dung SMS gửi mã cho phụ huynh: nói rõ đồng ý việc gì, có link điều khoản, dặn chỉ đọc mã cho Giáo vụ.
 * [EN] SMS text with the consent code: says what is being agreed to, links the terms, and says to read the code only
 *      to the centre's staff.
 * @req 3A, 8.2
 */
export function consentSmsText(input: {
  studentName: string;
  code: string;
  appUrl: string;
}): string {
  const name = stripAccents(input.studentName);
  const termsUrl = `${input.appUrl.replace(/\/+$/, "")}/dieu-khoan`;
  return `Ma ${input.code}: dong y cho ${name} dung app TT tieng Trung. Dong y thi doc ma cho Giao vu. Dieu khoan: ${termsUrl}`;
}
