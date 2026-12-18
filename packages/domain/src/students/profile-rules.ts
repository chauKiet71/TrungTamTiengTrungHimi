/**
 * [VI] Luật thuần cho hồ sơ HV (3B, G2-01): các trạng thái và cách chuyển (đang học, bảo lưu, đã nghỉ, đã hoàn thành),
 *      khi nào bắt buộc ghi lý do, và kiểm tra dữ liệu form hồ sơ + phụ huynh. Không đụng DB hay mạng.
 * [EN] Pure rules for student profiles (3B, G2-01): statuses and allowed moves (studying, reserved, dropped, completed),
 *      when a reason is required, and validation of the profile + guardian form. No DB or network.
 * @req 3B, 5
 */
import { z } from "zod";
import {
  isPlausibleBirthDate,
  MAX_RELATIONSHIP_LENGTH,
  normalizeVnPhone,
  parseIsoDate,
} from "./rules";

/** [VI] Trạng thái HV, theo thứ tự hiện trên màn hình. / [EN] Student statuses, in display order. */
export const STUDENT_STATUSES = ["STUDYING", "RESERVED", "DROPPED", "COMPLETED"] as const;
export type StudentStatusId = (typeof STUDENT_STATUSES)[number];

/** [VI] Trình độ (3B). / [EN] Levels (3B). */
export const CHINESE_LEVELS = [
  "HSK1",
  "HSK2",
  "HSK3",
  "HSK4",
  "HSK5",
  "HSK6",
  "CONVERSATION",
] as const;
export type ChineseLevelId = (typeof CHINESE_LEVELS)[number];

/** [VI] Số HV mỗi trang danh sách. / [EN] Students per list page. */
export const STUDENTS_PAGE_SIZE = 25;
/** [VI] Độ dài tối đa của lý do đổi trạng thái. / [EN] Maximum status reason length. */
export const MAX_STATUS_REASON = 300;
/** [VI] Giới hạn độ dài các ô hồ sơ. / [EN] Profile field length limits. */
export const PROFILE_LIMITS = { fullName: 80, email: 120, address: 200, note: 1000 } as const;
/** [VI] Tối đa số phụ huynh của một HV. / [EN] Maximum guardians per student. */
export const MAX_GUARDIANS = 4;

/**
 * [VI] Cách chuyển trạng thái hợp lệ. Bảo lưu chỉ từ đang học; đã nghỉ hoặc hoàn thành thì chỉ quay lại "đang học"
 *      (học lại, học khóa mới). Bảo lưu không nhảy thẳng sang hoàn thành.
 * [EN] Allowed status moves. Reserve only from studying; dropped or completed students can only come back to
 *      "studying" (rejoin, new course). Reserved never jumps straight to completed.
 * @req 3B, R
 */
export const STATUS_TRANSITIONS: Readonly<Record<StudentStatusId, readonly StudentStatusId[]>> = {
  STUDYING: ["RESERVED", "DROPPED", "COMPLETED"],
  RESERVED: ["STUDYING", "DROPPED"],
  DROPPED: ["STUDYING"],
  COMPLETED: ["STUDYING"],
};

/**
 * [VI] Có được chuyển từ `from` sang `to` không. / [EN] Whether a move from `from` to `to` is allowed.
 * @req 3B
 */
export function canChangeStatus(from: StudentStatusId, to: StudentStatusId): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

/**
 * [VI] Bảo lưu và nghỉ học bắt buộc ghi lý do (để sau còn xử lý số dư, hoàn phí ở mục R).
 * [EN] Reserving and dropping out require a reason (needed later for balances and refunds, section R).
 * @req 3B, R
 */
export function statusNeedsReason(to: StudentStatusId): boolean {
  return to === "RESERVED" || to === "DROPPED";
}

/**
 * [VI] Trạng thái "đã kết thúc": tài khoản bị vô hiệu, bắt đầu đếm 12 tháng ẩn danh (mục 5, 8.1).
 * [EN] "Ended" statuses: the account is deactivated and the 12-month anonymisation clock starts (sections 5, 8.1).
 * @req 3B, 5, 8.1
 */
export function isEndedStatus(status: StudentStatusId): boolean {
  return status === "DROPPED" || status === "COMPLETED";
}

/** [VI] Loại lỗi của một ô. / [EN] Kind of field error. */
export type FieldIssue = "required" | "too_short" | "too_long" | "invalid";

/** [VI] Dữ liệu form hồ sơ, đúng như người dùng gõ. / [EN] Profile form data, exactly as typed. */
export interface StudentProfileInput {
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  address: string;
  level: string;
  note: string;
}

/** [VI] Hồ sơ đã chuẩn hóa. / [EN] Normalised profile. */
export interface StudentProfileData {
  fullName: string;
  dateOfBirth: Date;
  phone: string | null;
  email: string | null;
  address: string | null;
  level: ChineseLevelId | null;
  note: string | null;
}

/** [VI] Một dòng phụ huynh trong form: có `id` là sửa, không có là thêm. / [EN] One guardian row: `id` edits, none adds. */
export interface GuardianEditInput {
  id?: string;
  fullName: string;
  relationship: string;
  phone: string;
  remove?: boolean;
}

/** [VI] Phụ huynh đã chuẩn hóa. / [EN] Normalised guardian row. */
export interface GuardianEdit {
  id: string | null;
  fullName: string;
  relationship: string;
  phone: string;
  remove: boolean;
}

/** [VI] Kết quả kiểm tra form, lỗi theo tên ô (`guardians.0.phone`…). / [EN] Form check result, errors by field name. */
export type ProfileParseResult =
  | { ok: true; profile: StudentProfileData; guardians: GuardianEdit[] }
  | { ok: false; errors: Record<string, FieldIssue> };

const collapse = (text: string) => text.trim().replace(/\s+/g, " ");
const optional = (text: string) => {
  const value = text.trim();
  return value === "" ? null : value;
};

/**
 * [VI] Kiểm tra và chuẩn hóa form hồ sơ HV. Họ tên 2–80 ký tự; ngày sinh hợp lý (3–99 tuổi); SĐT di động VN hoặc để
 *      trống; email hợp lệ hoặc trống; trình độ trong danh sách hoặc trống. Phụ huynh: dòng trống hoàn toàn thì bỏ qua,
 *      dòng có chữ thì phải đủ họ tên, quan hệ, SĐT hợp lệ. Gom hết lỗi một lần để form báo đủ.
 * [EN] Validates and normalises the student profile form. Name 2–80 characters; plausible birth date (aged 3–99);
 *      Vietnamese mobile number or blank; valid email or blank; level from the list or blank. Guardians: fully blank
 *      rows are skipped, any other row needs name, relationship and a valid phone. Collects every error at once so the
 *      form reports them all.
 * @req 3B
 */
export function parseStudentProfile(
  input: StudentProfileInput,
  guardians: readonly GuardianEditInput[],
  today: Date,
): ProfileParseResult {
  const errors: Record<string, FieldIssue> = {};

  const fullName = collapse(input.fullName);
  if (fullName === "") errors.fullName = "required";
  else if (fullName.length < 2) errors.fullName = "too_short";
  else if (fullName.length > PROFILE_LIMITS.fullName) errors.fullName = "too_long";

  const dateOfBirth = parseIsoDate(input.dateOfBirth.trim());
  if (input.dateOfBirth.trim() === "") errors.dateOfBirth = "required";
  else if (!dateOfBirth || !isPlausibleBirthDate(dateOfBirth, today)) {
    errors.dateOfBirth = "invalid";
  }

  const phoneText = optional(input.phone);
  const phone = phoneText === null ? null : normalizeVnPhone(phoneText);
  if (phoneText !== null && phone === null) errors.phone = "invalid";

  const emailText = optional(input.email)?.toLowerCase() ?? null;
  if (emailText !== null) {
    if (emailText.length > PROFILE_LIMITS.email) errors.email = "too_long";
    else if (!z.email().safeParse(emailText).success) errors.email = "invalid";
  }

  const address = optional(collapse(input.address));
  if (address !== null && address.length > PROFILE_LIMITS.address) errors.address = "too_long";

  const levelText = optional(input.level);
  const level = (CHINESE_LEVELS as readonly string[]).includes(levelText ?? "")
    ? (levelText as ChineseLevelId)
    : null;
  if (levelText !== null && level === null) errors.level = "invalid";

  const note = optional(input.note);
  if (note !== null && note.length > PROFILE_LIMITS.note) errors.note = "too_long";

  const edits: GuardianEdit[] = [];
  guardians.forEach((row, index) => {
    const key = `guardians.${String(index)}`;
    const id = row.id?.trim() || null;
    const name = collapse(row.fullName);
    const relationship = row.relationship.trim();
    const phoneRaw = row.phone.trim();
    if (row.remove && id) {
      edits.push({ id, fullName: name, relationship, phone: phoneRaw, remove: true });
      return;
    }
    if (!id && name === "" && relationship === "" && phoneRaw === "") return;
    if (name === "") errors[`${key}.fullName`] = "required";
    else if (name.length < 2) errors[`${key}.fullName`] = "too_short";
    else if (name.length > PROFILE_LIMITS.fullName) errors[`${key}.fullName`] = "too_long";
    if (relationship === "") errors[`${key}.relationship`] = "required";
    else if (relationship.length > MAX_RELATIONSHIP_LENGTH) {
      errors[`${key}.relationship`] = "too_long";
    }
    const guardianPhone = normalizeVnPhone(phoneRaw);
    if (phoneRaw === "") errors[`${key}.phone`] = "required";
    else if (!guardianPhone) errors[`${key}.phone`] = "invalid";
    edits.push({
      id,
      fullName: name,
      relationship,
      phone: guardianPhone ?? phoneRaw,
      remove: false,
    });
  });
  if (edits.filter((edit) => !edit.remove).length > MAX_GUARDIANS) errors.guardians = "too_long";

  if (Object.keys(errors).length > 0 || !dateOfBirth) return { ok: false, errors };
  return {
    ok: true,
    profile: { fullName, dateOfBirth, phone, email: emailText, address, level, note },
    guardians: edits,
  };
}
