/**
 * [VI] Luật thuần của tuyển sinh (mục Q, G2B-01), không đọc DB:
 *      - Danh mục nguồn, nhu cầu, trạng thái, lý do không đăng ký, cách đồng ý lưu dữ liệu, kèm nhãn tiếng Việt.
 *      - Kiểm hồ sơ lead: họ tên 2–80 ký tự, SĐT di động VN hoặc email (ít nhất một), năm sinh hợp lý, ghi chú ≤1000.
 *      - Chuyển trạng thái: "Đăng ký" chỉ đặt qua thao tác chuyển thành HV (G2B-05); lead đã đăng ký thì khóa;
 *        "Không đăng ký" phải có lý do.
 *      - Hạn xóa: lead chưa đăng ký bị xóa sau 12 tháng kể từ lần liên hệ cuối (mục 8.1).
 *      - Đọc lựa chọn từ file Excel: nhận mã (FACEBOOK) hoặc nhãn tiếng Việt, không phân biệt dấu và hoa thường.
 * [EN] Pure enrolment rules (section Q, G2B-01), no DB:
 *      - Source, goal, status, lost-reason and consent-method lists with Vietnamese labels.
 *      - Lead profile checks: name 2–80 chars, a VN mobile phone or an email (at least one), a sane birth year,
 *        notes ≤1000.
 *      - Status moves: "enrolled" is only set by converting to a student (G2B-05); enrolled leads are locked; "lost"
 *        needs a reason.
 *      - Retention: leads that never enrol are deleted 12 months after the last contact (section 8.1).
 *      - Reading choices from Excel: accepts the code (FACEBOOK) or the Vietnamese label, ignoring accents and case.
 * @req Q, 8.1
 */
import { normalizeVnPhone } from "../kernel/vn";

/** [VI] Nguồn lead. / [EN] Lead sources. */
export const LEAD_SOURCES = [
  "FACEBOOK",
  "ZALO",
  "TIKTOK",
  "WEBSITE",
  "REFERRAL",
  "WALK_IN",
  "OTHER",
] as const;
export type LeadSourceId = (typeof LEAD_SOURCES)[number];

/** [VI] Nhu cầu học. / [EN] Learning goals. */
export const LEAD_NEEDS = ["HSK", "COMMUNICATION", "STUDY_ABROAD", "WORK", "OTHER"] as const;
export type LeadNeedId = (typeof LEAD_NEEDS)[number];

/** [VI] Trạng thái theo thứ tự tư vấn. / [EN] Statuses in counselling order. */
export const LEAD_STATUSES = [
  "NEW",
  "CONTACTED",
  "SCHEDULED",
  "TRIED",
  "ENROLLED",
  "LOST",
] as const;
export type LeadStatusId = (typeof LEAD_STATUSES)[number];

/** [VI] Lý do không đăng ký. / [EN] Reasons for not enrolling. */
export const LEAD_LOST_REASONS = [
  "PRICE",
  "SCHEDULE",
  "LOCATION",
  "OTHER_CENTER",
  "NOT_READY",
  "NO_RESPONSE",
  "OTHER",
] as const;
export type LeadLostReasonId = (typeof LEAD_LOST_REASONS)[number];

/** [VI] Cách lead đồng ý lưu thông tin. / [EN] How the lead consented to data keeping. */
export const LEAD_CONSENT_METHODS = ["PHONE", "IN_PERSON", "ONLINE_FORM", "PAPER"] as const;
export type LeadConsentMethodId = (typeof LEAD_CONSENT_METHODS)[number];

/** [VI] Nhãn nguồn. / [EN] Source labels. */
export const LEAD_SOURCE_LABEL: Readonly<Record<LeadSourceId, string>> = {
  FACEBOOK: "Facebook",
  ZALO: "Zalo",
  TIKTOK: "TikTok",
  WEBSITE: "Website",
  REFERRAL: "Người quen giới thiệu",
  WALK_IN: "Đến trực tiếp",
  OTHER: "Khác",
};

/** [VI] Nhãn nhu cầu. / [EN] Goal labels. */
export const LEAD_NEED_LABEL: Readonly<Record<LeadNeedId, string>> = {
  HSK: "Thi HSK",
  COMMUNICATION: "Giao tiếp",
  STUDY_ABROAD: "Du học",
  WORK: "Công việc",
  OTHER: "Khác",
};

/** [VI] Nhãn trạng thái. / [EN] Status labels. */
export const LEAD_STATUS_LABEL: Readonly<Record<LeadStatusId, string>> = {
  NEW: "Mới",
  CONTACTED: "Đã liên hệ",
  SCHEDULED: "Hẹn test/học thử",
  TRIED: "Đã test/học thử",
  ENROLLED: "Đã đăng ký",
  LOST: "Không đăng ký",
};

/** [VI] Nhãn lý do không đăng ký. / [EN] Lost-reason labels. */
export const LEAD_LOST_REASON_LABEL: Readonly<Record<LeadLostReasonId, string>> = {
  PRICE: "Học phí cao",
  SCHEDULE: "Không hợp giờ học",
  LOCATION: "Xa trung tâm",
  OTHER_CENTER: "Chọn trung tâm khác",
  NOT_READY: "Chưa sẵn sàng học",
  NO_RESPONSE: "Không liên lạc được",
  OTHER: "Lý do khác",
};

/** [VI] Nhãn cách đồng ý. / [EN] Consent-method labels. */
export const LEAD_CONSENT_LABEL: Readonly<Record<LeadConsentMethodId, string>> = {
  PHONE: "Đồng ý qua điện thoại",
  IN_PERSON: "Đồng ý trực tiếp tại trung tâm",
  ONLINE_FORM: "Tích ô đồng ý trên form online",
  PAPER: "Ký phiếu đăng ký tư vấn",
};

/** [VI] Giới hạn và hạn lưu. / [EN] Limits and retention. */
export const LEAD_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  emailMax: 120,
  timeMax: 120,
  noteMax: 1000,
  minBirthYear: 1930,
  /** [VI] Người học nhỏ nhất (tuổi). / [EN] Youngest learner age. */
  minAge: 3,
  retentionMonths: 12,
  pageSize: 30,
} as const;

/**
 * [VI] Mã hiển thị: TS-000012. / [EN] Display code: TS-000012.
 * @req Q
 */
export function leadCode(number: number): string {
  return `TS-${String(number).padStart(6, "0")}`;
}

/** [VI] Dữ liệu thô từ form hoặc file. / [EN] Raw input from a form or file. */
export interface LeadInput {
  fullName: string;
  phone: string;
  email: string;
  birthYear: string;
  source: string;
  need: string;
  preferredTime: string;
  note: string;
  assigneeId: string;
  consentMethod: string;
}

/** [VI] Hồ sơ lead đã kiểm. / [EN] A checked lead profile. */
export interface LeadData {
  fullName: string;
  phone: string | null;
  email: string | null;
  birthYear: number | null;
  source: LeadSourceId;
  need: LeadNeedId;
  preferredTime: string | null;
  note: string | null;
  assigneeId: string | null;
  consentMethod: LeadConsentMethodId;
}

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type LeadFieldIssue =
  "required" | "too_short" | "too_long" | "invalid" | "range" | "contact_required";

/** [VI] Kết quả kiểm. / [EN] Parse outcome. */
export type LeadParse =
  | { ok: true; value: LeadData }
  | { ok: false; errors: Partial<Record<keyof LeadInput, LeadFieldIssue>> };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clean = (text: string) => text.replace(/\s+/g, " ").trim();
const optional = (text: string) => clean(text) || null;
const isOneOf = <T extends string>(list: readonly T[], value: string): value is T =>
  (list as readonly string[]).includes(value);

/**
 * [VI] Bỏ dấu tiếng Việt, hạ chữ thường, gom khoảng trắng: "Người quen  giới thiệu" → "nguoi quen gioi thieu".
 * [EN] Strips Vietnamese accents, lowercases and collapses spaces.
 * @req Q
 */
export function foldText(text: string): string {
  return clean(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/**
 * [VI] Đọc một lựa chọn: mã ("WALK_IN") hoặc nhãn ("Đến trực tiếp", "den truc tiep"). Không khớp thì null.
 * [EN] Reads a choice: the code ("WALK_IN") or the label ("Đến trực tiếp", "den truc tiep"). No match → null.
 * @req Q, I.2
 */
export function matchChoice<T extends string>(
  text: string,
  labels: Readonly<Record<T, string>>,
): T | null {
  const folded = foldText(text);
  if (!folded) return null;
  for (const [code, label] of Object.entries(labels) as [T, string][]) {
    if (folded === code.toLowerCase() || folded === foldText(label)) return code;
  }
  return null;
}

/**
 * [VI] Kiểm hồ sơ lead. Phải có SĐT hoặc email; SĐT chuẩn về 10 số; năm sinh trong [1930, năm nay − 3].
 * [EN] Checks a lead profile. A phone or an email is required; phones normalise to 10 digits; birth year within
 *      [1930, this year − 3].
 * @req Q
 */
export function parseLeadInput(input: LeadInput, today: Date): LeadParse {
  const errors: Partial<Record<keyof LeadInput, LeadFieldIssue>> = {};
  const fullName = clean(input.fullName);
  if (!fullName) errors.fullName = "required";
  else if (fullName.length < LEAD_LIMITS.nameMin) errors.fullName = "too_short";
  else if (fullName.length > LEAD_LIMITS.nameMax) errors.fullName = "too_long";

  const phoneText = clean(input.phone);
  const phone = phoneText ? normalizeVnPhone(phoneText) : null;
  if (phoneText && !phone) errors.phone = "invalid";
  const emailText = clean(input.email).toLowerCase();
  if (emailText && (emailText.length > LEAD_LIMITS.emailMax || !EMAIL_RE.test(emailText))) {
    errors.email = "invalid";
  }
  if (!phoneText && !emailText) errors.phone = "contact_required";

  const yearText = clean(input.birthYear);
  let birthYear: number | null = null;
  if (yearText) {
    birthYear = /^\d{4}$/.test(yearText) ? Number(yearText) : NaN;
    const maxYear = today.getUTCFullYear() - LEAD_LIMITS.minAge;
    if (Number.isNaN(birthYear)) errors.birthYear = "invalid";
    else if (birthYear < LEAD_LIMITS.minBirthYear || birthYear > maxYear)
      errors.birthYear = "range";
  }

  const source = input.source.trim();
  if (!source) errors.source = "required";
  else if (!isOneOf(LEAD_SOURCES, source)) errors.source = "invalid";
  const need = input.need.trim();
  if (!need) errors.need = "required";
  else if (!isOneOf(LEAD_NEEDS, need)) errors.need = "invalid";
  const consent = input.consentMethod.trim();
  if (!consent) errors.consentMethod = "required";
  else if (!isOneOf(LEAD_CONSENT_METHODS, consent)) errors.consentMethod = "invalid";

  const preferredTime = optional(input.preferredTime);
  if (preferredTime && preferredTime.length > LEAD_LIMITS.timeMax)
    errors.preferredTime = "too_long";
  const note = input.note.trim() || null;
  if (note && note.length > LEAD_LIMITS.noteMax) errors.note = "too_long";
  const assigneeId = input.assigneeId.trim() || null;
  if (assigneeId && !UUID_RE.test(assigneeId)) errors.assigneeId = "invalid";

  if (
    Object.keys(errors).length > 0 ||
    !isOneOf(LEAD_SOURCES, source) ||
    !isOneOf(LEAD_NEEDS, need) ||
    !isOneOf(LEAD_CONSENT_METHODS, consent)
  ) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      fullName,
      phone,
      email: emailText || null,
      birthYear,
      source,
      need,
      preferredTime,
      note,
      assigneeId,
      consentMethod: consent,
    },
  };
}

/** [VI] Kết quả xét chuyển trạng thái. / [EN] Status move verdict. */
export type StatusMove = "ok" | "same" | "locked" | "manual_enroll" | "reason_required" | "invalid";

/**
 * [VI] Xét đổi trạng thái thủ công. Lead đã đăng ký thì khóa; "Đăng ký" chỉ qua chuyển thành HV; "Không đăng ký" cần lý
 *      do (đổi lý do khi đã "Không đăng ký" vẫn được). Các bước khác đi tới hoặc lùi tự do (tư vấn thực tế hay quay lại).
 * [EN] Checks a manual status change. Enrolled leads are locked; "enrolled" only comes from converting; "lost" needs a
 *      reason (changing the reason of a lost lead is fine). Other moves go forward or back freely.
 * @req Q
 */
export function statusMove(from: LeadStatusId, to: string, lostReason: string | null): StatusMove {
  if (!isOneOf(LEAD_STATUSES, to)) return "invalid";
  if (from === "ENROLLED") return "locked";
  if (to === "ENROLLED") return "manual_enroll";
  if (to === "LOST") {
    if (!lostReason) return "reason_required";
    return isOneOf(LEAD_LOST_REASONS, lostReason) ? "ok" : "invalid";
  }
  return from === to ? "same" : "ok";
}

/**
 * [VI] Mốc xóa: lead chưa đăng ký có lần liên hệ cuối trước mốc này thì bị xóa (12 tháng lịch, cùng giờ).
 * [EN] The purge cutoff: non-enrolled leads last contacted before it are deleted (12 calendar months, same time).
 * @req 8.1, Q
 */
export function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now.getTime());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - LEAD_LIMITS.retentionMonths);
  return cutoff;
}

/**
 * [VI] Ngày lead sẽ bị xóa nếu không liên hệ thêm (null với lead đã đăng ký).
 * [EN] When a lead will be deleted without further contact (null once enrolled).
 * @req 8.1
 */
export function purgeDate(status: LeadStatusId, lastContactAt: Date): Date | null {
  if (status === "ENROLLED") return null;
  const date = new Date(lastContactAt.getTime());
  date.setUTCMonth(date.getUTCMonth() + LEAD_LIMITS.retentionMonths);
  return date;
}
