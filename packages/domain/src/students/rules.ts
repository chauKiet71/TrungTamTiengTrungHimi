/**
 * [VI] Luật thuần cho đồng ý của phụ huynh (3A, G1-10): tuổi tính theo ngày ở Việt Nam, loại file scan nhận theo nội dung
 *      (không tin đuôi file), che số điện thoại, nội dung SMS không dấu cho vừa một tin. Không đụng DB hay mạng.
 * [EN] Pure rules for parental consent (3A, G1-10): age by the Vietnam calendar date, scan file type judged by content
 *      (never by the extension), phone masking, accent-free SMS text that fits one message. No DB or network.
 * @req 3A, 8.2
 */
import { stripAccents } from "@ttt/shared";

// [VI] G2-02 chuyển luật file giấy tờ và ngày/SĐT VN vào kernel để module GV dùng chung; giữ export cũ ở đây.
// [EN] G2-02 moved the document-file and VN date/phone rules into the kernel for the teachers module; old exports stay.
export { MAX_SCAN_BYTES, SCAN_EXTENSION, sniffScanType, type ScanType } from "../kernel/documents";
export { normalizeVnPhone, parseIsoDate, vnToday } from "../kernel/vn";

/** [VI] Dưới tuổi này cần phụ huynh đồng ý. / [EN] Below this age, parental consent is required. */
export const ADULT_AGE = 18;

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
 * [VI] Ngày ký phiếu hợp lệ: không ở tương lai, không quá 1 năm. / [EN] Valid signing date: not future, ≤ 1 year old.
 * @req 3A
 */
export function isAcceptableSigningDate(signedOn: Date, today: Date): boolean {
  const days = (today.getTime() - signedOn.getTime()) / DAY_MS;
  return days >= 0 && days <= MAX_FORM_AGE_DAYS;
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
