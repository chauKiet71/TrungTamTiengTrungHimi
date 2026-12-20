/**
 * [VI] Luật thuần cho lịch hẹn với lead (mục Q, G2B-02): loại hẹn (gọi lại, test xếp lớp, học thử) và nhãn, kiểm ô
 *      đặt lịch (ngày + giờ theo giờ Việt Nam, không ở quá khứ, tối đa 180 ngày tới, ghi chú ≤ 300 ký tự), trạng thái
 *      lead tự chuyển khi hẹn test/học thử, và chữ của lời nhắc (chỉ mã lead, không tên hay SĐT).
 * [EN] Pure rules for lead appointments (section Q, G2B-02): kinds (callback, placement test, trial lesson) and labels,
 *      booking validation (Vietnam-time date + time, not in the past, at most 180 days ahead, notes ≤ 300 chars), the
 *      automatic lead status when a test/trial is booked, and the reminder text (lead code only, no name or phone).
 * @req Q
 */
import type { LeadStatusId } from "./rules";

/** [VI] Các loại lịch hẹn. / [EN] Appointment kinds. */
export const APPOINTMENT_KINDS = ["CALLBACK", "PLACEMENT_TEST", "TRIAL_LESSON"] as const;
export type AppointmentKindId = (typeof APPOINTMENT_KINDS)[number];

/** [VI] Các trạng thái lịch hẹn. / [EN] Appointment statuses. */
export const APPOINTMENT_STATUSES = ["PLANNED", "DONE", "CANCELLED"] as const;
export type AppointmentStatusId = (typeof APPOINTMENT_STATUSES)[number];

/** [VI] Nhãn loại hẹn. / [EN] Kind labels. */
export const APPOINTMENT_KIND_LABEL: Readonly<Record<AppointmentKindId, string>> = {
  CALLBACK: "Gọi lại",
  PLACEMENT_TEST: "Test xếp lớp",
  TRIAL_LESSON: "Học thử",
};

/** [VI] Nhãn trạng thái hẹn. / [EN] Status labels. */
export const APPOINTMENT_STATUS_LABEL: Readonly<Record<AppointmentStatusId, string>> = {
  PLANNED: "Đã hẹn",
  DONE: "Đã xong",
  CANCELLED: "Đã hủy",
};

/** [VI] Giới hạn lịch hẹn. / [EN] Appointment limits. */
export const APPOINTMENT_LIMITS = {
  noteMax: 300,
  /** [VI] Hẹn xa nhất bao nhiêu ngày. / [EN] How many days ahead at most. */
  daysAhead: 180,
  /** [VI] Cho phép giờ hẹn lùi vài phút (đặt lịch cho cuộc gọi đang diễn ra). / [EN] Minutes of past allowed. */
  graceMinutes: 5,
  /** [VI] Số lịch "đã hẹn" tối đa mỗi lead. / [EN] Planned appointments per lead at most. */
  plannedPerLead: 10,
  /** [VI] Số lời nhắc tối đa mỗi lượt worker. / [EN] Reminders per worker pass at most. */
  batch: 200,
} as const;

/** [VI] Ô form đặt lịch (chuỗi thô). / [EN] Booking form fields (raw strings). */
export interface AppointmentInput {
  kind: string;
  /** [VI] "YYYY-MM-DD" theo giờ VN. / [EN] "YYYY-MM-DD" in Vietnam time. */
  day: string;
  /** [VI] "HH:MM" theo giờ VN. / [EN] "HH:MM" in Vietnam time. */
  time: string;
  note: string;
  assigneeId: string;
}

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type AppointmentFieldIssue = "required" | "invalid" | "past" | "too_far" | "too_long";

/** [VI] Kết quả kiểm form đặt lịch. / [EN] Booking validation result. */
export type AppointmentParse =
  | {
      ok: true;
      value: { kind: AppointmentKindId; at: Date; note: string | null; assigneeId: string };
    }
  | { ok: false; errors: Partial<Record<keyof AppointmentInput, AppointmentFieldIssue>> };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MINUTE_MS = 60_000;

/**
 * [VI] Đổi ngày + giờ theo giờ Việt Nam ra thời điểm; ngày/giờ sai (kể cả 31/02) thì null.
 * [EN] Turns a Vietnam-time date + time into an instant; a bad date/time (31 Feb included) gives null.
 * @req Q
 */
export function vnInstant(day: string, time: string): Date | null {
  if (!DAY_RE.test(day) || !TIME_RE.test(time)) return null;
  const at = new Date(`${day}T${time}:00+07:00`);
  if (Number.isNaN(at.getTime())) return null;
  const local = new Date(at.getTime() + 7 * 60 * MINUTE_MS).toISOString();
  return local.slice(0, 10) === day ? at : null;
}

/**
 * [VI] Kiểm form đặt lịch hẹn. Giờ hẹn không sớm hơn hiện tại quá 5 phút và không xa quá 180 ngày.
 * [EN] Validates the booking form. The time is at most 5 minutes in the past and at most 180 days ahead.
 * @req Q
 */
export function parseAppointmentInput(input: AppointmentInput, now: Date): AppointmentParse {
  const errors: Partial<Record<keyof AppointmentInput, AppointmentFieldIssue>> = {};
  const kind = input.kind.trim();
  if (!kind) errors.kind = "required";
  else if (!(APPOINTMENT_KINDS as readonly string[]).includes(kind)) errors.kind = "invalid";

  const day = input.day.trim();
  const time = input.time.trim();
  let at: Date | null = null;
  if (!day) errors.day = "required";
  if (!time) errors.time = "required";
  if (day && time) {
    at = vnInstant(day, time);
    if (!at) errors[DAY_RE.test(day) ? "time" : "day"] = "invalid";
    else if (at.getTime() < now.getTime() - APPOINTMENT_LIMITS.graceMinutes * MINUTE_MS) {
      errors.day = "past";
    } else if (at.getTime() > now.getTime() + APPOINTMENT_LIMITS.daysAhead * 24 * 60 * MINUTE_MS) {
      errors.day = "too_far";
    }
  }

  const note = input.note.trim();
  if (note.length > APPOINTMENT_LIMITS.noteMax) errors.note = "too_long";

  const assigneeId = input.assigneeId.trim();
  if (!assigneeId) errors.assigneeId = "required";
  else if (!UUID_RE.test(assigneeId)) errors.assigneeId = "invalid";

  if (Object.keys(errors).length > 0 || !at) return { ok: false, errors };
  return {
    ok: true,
    value: { kind: kind as AppointmentKindId, at, note: note || null, assigneeId },
  };
}

/**
 * [VI] Trạng thái lead tự chuyển khi đặt hẹn: hẹn test/học thử với lead "Mới" hoặc "Đã liên hệ" thì sang "Hẹn
 *      test/học thử"; hẹn gọi lại hoặc lead ở bước khác thì giữ nguyên (null).
 * [EN] The automatic lead status on booking: a test/trial for a "new" or "contacted" lead moves it to "scheduled";
 *      callbacks and leads at other steps stay as they are (null).
 * @req Q
 */
export function statusAfterBooking(
  status: LeadStatusId,
  kind: AppointmentKindId,
): LeadStatusId | null {
  if (kind === "CALLBACK") return null;
  return status === "NEW" || status === "CONTACTED" ? "SCHEDULED" : null;
}

/**
 * [VI] Chữ lời nhắc đúng giờ hẹn: chỉ có mã lead và giờ hẹn (thông báo có thể hiện trên màn hình khóa sau này).
 * [EN] The on-time reminder text: only the lead code and time (notifications may reach lock screens later).
 * @req Q
 */
export function reminderText(
  kind: AppointmentKindId,
  code: string,
  clock: string,
): { title: string; body: string } {
  const title =
    kind === "CALLBACK"
      ? `Đến giờ gọi lại lead ${code}`
      : `Đến giờ ${APPOINTMENT_KIND_LABEL[kind].toLowerCase()}: lead ${code}`;
  return { title, body: `Hẹn lúc ${clock}. Mở lead để xem nhu cầu và ghi kết quả.` };
}
