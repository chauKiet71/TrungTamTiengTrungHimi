/**
 * [VI] Luật thuần của module teachers (3C, G2-02): kiểm form hồ sơ GV, bằng cấp, hợp đồng, mức lương; tính tình trạng
 *      hợp đồng và mức lương đang áp dụng theo ngày ở Việt Nam. Không đụng DB hay mạng, chạy được cả trên trình duyệt.
 * [EN] Pure rules of the teachers module (3C, G2-02): validates the teacher profile, qualification, contract and pay rate
 *      forms; works out the contract state and the pay rate in force by the Vietnam date. No DB or network; runs in
 *      the browser too.
 * @req 3C, 1
 */
import { z } from "zod";
import { normalizeVnPhone, parseIsoDate } from "../kernel/vn";

/** [VI] Trạng thái GV. / [EN] Teacher statuses. */
export const TEACHER_STATUSES = ["ACTIVE", "LEFT"] as const;
export type TeacherStatusId = (typeof TEACHER_STATUSES)[number];

/** [VI] Loại bằng cấp, chứng chỉ. / [EN] Qualification kinds. */
export const QUALIFICATION_KINDS = ["HSK", "HSKK", "DEGREE", "TEACHING", "OTHER"] as const;
export type QualificationKindId = (typeof QUALIFICATION_KINDS)[number];

/** [VI] Loại hợp đồng. / [EN] Contract kinds. */
export const CONTRACT_KINDS = ["FULL_TIME", "PART_TIME", "COLLABORATOR"] as const;
export type ContractKindId = (typeof CONTRACT_KINDS)[number];

/** [VI] Đơn vị tính lương. / [EN] Pay units. */
export const PAY_UNITS = ["HOUR", "SESSION"] as const;
export type PayUnitId = (typeof PAY_UNITS)[number];

/** [VI] Số GV mỗi trang. / [EN] Teachers per page. */
export const TEACHERS_PAGE_SIZE = 25;

/** [VI] Độ dài tối đa các ô. / [EN] Maximum field lengths. */
export const TEACHER_LIMITS = {
  fullName: 80,
  email: 120,
  specialization: 200,
  qualificationTitle: 120,
  qualificationLevel: 60,
  issuer: 120,
  contractNote: 300,
  payNote: 200,
} as const;

/** [VI] Khoảng mức lương hợp lệ (đồng, mỗi giờ hoặc mỗi buổi). / [EN] Valid pay range (VND per hour or session). */
export const PAY_LIMITS = { min: 10_000, max: 50_000_000 } as const;

/** [VI] Mức lương được đặt trước hoặc lùi lại tối đa chừng này ngày. / [EN] Pay may be dated this many days back or ahead. */
export const PAY_DATE_WINDOW_DAYS = 365;

/** [VI] Hợp đồng còn ít hơn chừng này ngày thì báo sắp hết hạn. / [EN] Contracts ending within this many days are "expiring". */
export const CONTRACT_EXPIRING_DAYS = 30;

/** [VI] Lỗi của một ô. / [EN] A field issue. */
export type FieldIssue = "required" | "too_short" | "too_long" | "invalid";

/** [VI] Kết quả kiểm form: dữ liệu sạch hoặc lỗi theo ô. / [EN] Form check: clean data or issues per field. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Record<string, FieldIssue> };

const DAY_MS = 24 * 60 * 60 * 1000;
const EARLIEST = Date.UTC(1950, 0, 1);
const collapse = (text: string) => text.trim().replace(/\s+/g, " ");
const optional = (text: string) => {
  const value = collapse(text);
  return value === "" ? null : value;
};
const addDays = (day: Date, days: number) => new Date(day.getTime() + days * DAY_MS);
const isOneOf = <T extends string>(list: readonly T[], value: string): value is T =>
  (list as readonly string[]).includes(value);

function checkName(errors: Record<string, FieldIssue>, key: string, text: string, max: number) {
  const value = collapse(text);
  if (value === "") errors[key] = "required";
  else if (value.length < 2) errors[key] = "too_short";
  else if (value.length > max) errors[key] = "too_long";
  return value;
}

function checkOptional(
  errors: Record<string, FieldIssue>,
  key: string,
  text: string,
  max: number,
): string | null {
  const value = optional(text);
  if (value !== null && value.length > max) errors[key] = "too_long";
  return value;
}

/** [VI] Ngày tùy chọn: trống thì null, sai dạng thì báo lỗi. / [EN] Optional date: blank is null, malformed is an issue. */
function checkDate(
  errors: Record<string, FieldIssue>,
  key: string,
  text: string,
  required = false,
): Date | null {
  const value = text.trim();
  if (value === "") {
    if (required) errors[key] = "required";
    return null;
  }
  const date = parseIsoDate(value);
  if (!date || date.getTime() < EARLIEST) {
    errors[key] = "invalid";
    return null;
  }
  return date;
}

/** [VI] Form hồ sơ GV. / [EN] Teacher profile form. */
export interface TeacherProfileInput {
  fullName: string;
  phone: string;
  email: string;
  specialization: string;
  startedOn: string;
}

/** [VI] Hồ sơ GV đã kiểm. / [EN] Validated teacher profile. */
export interface TeacherProfileData {
  fullName: string;
  phone: string | null;
  email: string | null;
  specialization: string | null;
  startedOn: Date | null;
}

/**
 * [VI] Kiểm form hồ sơ GV: họ tên 2–80 ký tự; SĐT di động VN hoặc trống; email hợp lệ hoặc trống; chuyên môn ≤200 ký
 *      tự; ngày vào làm không sau hôm nay quá 1 năm. Gom mọi lỗi một lần.
 * [EN] Validates the teacher profile form: name 2–80 characters; Vietnamese mobile or blank; valid email or blank;
 *      specialisation ≤ 200 characters; start date at most a year after today. Collects every issue at once.
 * @req 3C
 */
export function parseTeacherProfile(
  input: TeacherProfileInput,
  today: Date,
): Parsed<TeacherProfileData> {
  const errors: Record<string, FieldIssue> = {};
  const fullName = checkName(errors, "fullName", input.fullName, TEACHER_LIMITS.fullName);

  const phoneText = optional(input.phone);
  const phone = phoneText === null ? null : normalizeVnPhone(phoneText);
  if (phoneText !== null && phone === null) errors.phone = "invalid";

  const email = optional(input.email)?.toLowerCase() ?? null;
  if (email !== null) {
    if (email.length > TEACHER_LIMITS.email) errors.email = "too_long";
    else if (!z.email().safeParse(email).success) errors.email = "invalid";
  }

  const specialization = checkOptional(
    errors,
    "specialization",
    input.specialization,
    TEACHER_LIMITS.specialization,
  );
  const startedOn = checkDate(errors, "startedOn", input.startedOn);
  if (startedOn && startedOn > addDays(today, 365)) errors.startedOn = "invalid";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { fullName, phone, email, specialization, startedOn } };
}

/** [VI] Form bằng cấp. / [EN] Qualification form. */
export interface QualificationInput {
  kind: string;
  title: string;
  level: string;
  issuer: string;
  issuedOn: string;
  expiresOn: string;
}

/** [VI] Bằng cấp đã kiểm. / [EN] Validated qualification. */
export interface QualificationData {
  kind: QualificationKindId;
  title: string;
  level: string | null;
  issuer: string | null;
  issuedOn: Date | null;
  expiresOn: Date | null;
}

/**
 * [VI] Kiểm form bằng cấp: loại trong danh sách, tên 2–120 ký tự, ngày cấp không ở tương lai, ngày hết hạn không trước
 *      ngày cấp.
 * [EN] Validates the qualification form: kind from the list, title 2–120 characters, issue date not in the future,
 *      expiry not before the issue date.
 * @req 3C
 */
export function parseQualification(
  input: QualificationInput,
  today: Date,
): Parsed<QualificationData> {
  const errors: Record<string, FieldIssue> = {};
  const kind = input.kind.trim();
  if (!isOneOf(QUALIFICATION_KINDS, kind)) errors.kind = kind === "" ? "required" : "invalid";
  const title = checkName(errors, "title", input.title, TEACHER_LIMITS.qualificationTitle);
  const level = checkOptional(errors, "level", input.level, TEACHER_LIMITS.qualificationLevel);
  const issuer = checkOptional(errors, "issuer", input.issuer, TEACHER_LIMITS.issuer);
  const issuedOn = checkDate(errors, "issuedOn", input.issuedOn);
  if (issuedOn && issuedOn > today) errors.issuedOn = "invalid";
  const expiresOn = checkDate(errors, "expiresOn", input.expiresOn);
  if (expiresOn && issuedOn && expiresOn < issuedOn) errors.expiresOn = "invalid";

  if (Object.keys(errors).length > 0 || !isOneOf(QUALIFICATION_KINDS, kind)) {
    return { ok: false, errors };
  }
  return { ok: true, value: { kind, title, level, issuer, issuedOn, expiresOn } };
}

/** [VI] Form hợp đồng. / [EN] Contract form. */
export interface ContractInput {
  kind: string;
  startsOn: string;
  endsOn: string;
  nonSolicitation: boolean;
  note: string;
}

/** [VI] Hợp đồng đã kiểm. / [EN] Validated contract. */
export interface ContractData {
  kind: ContractKindId;
  startsOn: Date;
  endsOn: Date | null;
  note: string | null;
}

/**
 * [VI] Kiểm form hợp đồng: loại trong danh sách, có ngày bắt đầu, ngày kết thúc không trước ngày bắt đầu, và bắt buộc
 *      xác nhận hợp đồng có điều khoản không lôi kéo HV, không trao đổi liên lạc riêng (mục 1).
 * [EN] Validates the contract form: kind from the list, a start date, an end date not before the start, and the
 *      mandatory confirmation that the contract has the no-poaching, no-private-contact clause (section 1).
 * @req 3C, 1
 */
export function parseContract(input: ContractInput): Parsed<ContractData> {
  const errors: Record<string, FieldIssue> = {};
  const kind = input.kind.trim();
  if (!isOneOf(CONTRACT_KINDS, kind)) errors.kind = kind === "" ? "required" : "invalid";
  const startsOn = checkDate(errors, "startsOn", input.startsOn, true);
  const endsOn = checkDate(errors, "endsOn", input.endsOn);
  if (endsOn && startsOn && endsOn < startsOn) errors.endsOn = "invalid";
  if (!input.nonSolicitation) errors.nonSolicitation = "required";
  const note = checkOptional(errors, "note", input.note, TEACHER_LIMITS.contractNote);

  if (Object.keys(errors).length > 0 || !isOneOf(CONTRACT_KINDS, kind) || !startsOn) {
    return { ok: false, errors };
  }
  return { ok: true, value: { kind, startsOn, endsOn, note } };
}

/** [VI] Form mức lương. / [EN] Pay rate form. */
export interface PayRateInput {
  unit: string;
  amount: string;
  effectiveFrom: string;
  note: string;
}

/** [VI] Mức lương đã kiểm. / [EN] Validated pay rate. */
export interface PayRateData {
  unit: PayUnitId;
  amountVnd: number;
  effectiveFrom: Date;
  note: string | null;
}

/**
 * [VI] Đọc số tiền gõ kiểu Việt Nam: "180.000", "180 000 đ", "180000" đều là 180000. Có phần lẻ hay chữ lạ thì null.
 * [EN] Reads an amount typed the Vietnamese way: "180.000", "180 000 đ", "180000" all mean 180000. Decimals or stray
 *      text give null.
 * @req 3C
 */
export function parseVndAmount(text: string): number | null {
  const cleaned = text.replace(/\s|đ|vnd|vnđ/gi, "");
  if (!/^\d{1,3}([.,]\d{3})*$|^\d+$/.test(cleaned)) return null;
  const value = Number(cleaned.replace(/[.,]/g, ""));
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * [VI] Kiểm form mức lương: đơn vị giờ/buổi, số tiền 10.000–50.000.000 đ, ngày áp dụng trong vòng 1 năm trước/sau
 *      hôm nay.
 * [EN] Validates the pay rate form: per hour/session, 10,000–50,000,000 VND, effective date within a year of today.
 * @req 3C
 */
export function parsePayRate(input: PayRateInput, today: Date): Parsed<PayRateData> {
  const errors: Record<string, FieldIssue> = {};
  const unit = input.unit.trim();
  if (!isOneOf(PAY_UNITS, unit)) errors.unit = unit === "" ? "required" : "invalid";
  const amountVnd = input.amount.trim() === "" ? null : parseVndAmount(input.amount);
  if (input.amount.trim() === "") errors.amount = "required";
  else if (amountVnd === null || amountVnd < PAY_LIMITS.min || amountVnd > PAY_LIMITS.max) {
    errors.amount = "invalid";
  }
  const effectiveFrom = checkDate(errors, "effectiveFrom", input.effectiveFrom, true);
  if (
    effectiveFrom &&
    Math.abs(effectiveFrom.getTime() - today.getTime()) > PAY_DATE_WINDOW_DAYS * DAY_MS
  ) {
    errors.effectiveFrom = "invalid";
  }
  const note = checkOptional(errors, "note", input.note, TEACHER_LIMITS.payNote);

  if (
    Object.keys(errors).length > 0 ||
    !isOneOf(PAY_UNITS, unit) ||
    amountVnd === null ||
    !effectiveFrom
  ) {
    return { ok: false, errors };
  }
  return { ok: true, value: { unit, amountVnd, effectiveFrom, note } };
}

/** [VI] Tình trạng một hợp đồng vào một ngày. / [EN] A contract's state on a day. */
export type ContractState = "upcoming" | "active" | "expiring" | "expired";

/**
 * [VI] Tình trạng hợp đồng: chưa tới ngày bắt đầu, đang hiệu lực, sắp hết hạn (≤30 ngày), đã hết hạn.
 * [EN] Contract state: not started yet, in force, expiring (≤ 30 days), expired.
 * @req 3C
 */
export function contractState(
  contract: { startsOn: Date; endsOn: Date | null },
  today: Date,
): ContractState {
  if (contract.startsOn > today) return "upcoming";
  if (contract.endsOn === null) return "active";
  if (contract.endsOn < today) return "expired";
  return contract.endsOn <= addDays(today, CONTRACT_EXPIRING_DAYS) ? "expiring" : "active";
}

/**
 * [VI] Hợp đồng đại diện cho GV hôm nay: hợp đồng đang hiệu lực bắt đầu muộn nhất; không có thì hợp đồng sắp bắt đầu
 *      gần nhất; không có nữa thì hợp đồng kết thúc muộn nhất.
 * [EN] The contract that represents the teacher today: the latest-starting one in force; otherwise the next upcoming
 *      one; otherwise the one that ended last.
 * @req 3C
 */
export function currentContract<T extends { startsOn: Date; endsOn: Date | null }>(
  contracts: readonly T[],
  today: Date,
): T | null {
  const byStart = [...contracts].sort((a, b) => b.startsOn.getTime() - a.startsOn.getTime());
  const inForce = byStart.find((c) => {
    const state = contractState(c, today);
    return state === "active" || state === "expiring";
  });
  if (inForce) return inForce;
  const upcoming = byStart.filter((c) => c.startsOn > today).at(-1);
  if (upcoming) return upcoming;
  return (
    [...contracts].sort((a, b) => (b.endsOn?.getTime() ?? 0) - (a.endsOn?.getTime() ?? 0))[0] ??
    null
  );
}

/**
 * [VI] Mức lương đang áp dụng (ngày áp dụng gần nhất không sau hôm nay) và mức đã hẹn kế tiếp (nếu có).
 * [EN] The pay rate in force (latest effective date not after today) and the next scheduled one (if any).
 * @req 3C, 3J
 */
export function payRatesOn<T extends { effectiveFrom: Date }>(
  rates: readonly T[],
  today: Date,
): { current: T | null; next: T | null } {
  const sorted = [...rates].sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
  return {
    current: sorted.filter((rate) => rate.effectiveFrom <= today).at(-1) ?? null,
    next: sorted.find((rate) => rate.effectiveFrom > today) ?? null,
  };
}

/**
 * [VI] Bằng cấp đã hết hạn chưa (không có ngày hết hạn thì không bao giờ). / [EN] Whether a qualification has expired
 *      (no expiry date means never).
 * @req 3C
 */
export function isQualificationExpired(expiresOn: Date | null, today: Date): boolean {
  return expiresOn !== null && expiresOn < today;
}
