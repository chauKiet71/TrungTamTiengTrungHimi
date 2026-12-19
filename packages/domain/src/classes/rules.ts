/**
 * [VI] Luật thuần của lớp học (3D, Q, G2-03): kiểm form lớp, buổi trong tuần, điều kiện mở lớp, ô nào còn sửa được theo
 *      trạng thái. Không đọc DB, chạy được trên trình duyệt.
 *      - Lớp tại phòng phải ghi phòng; online thì không cần.
 *      - Mỗi lớp 1–7 buổi/tuần, không trùng giờ trong cùng một ngày, không qua nửa đêm.
 *      - Ngày bắt đầu không quá 1 năm trước hôm nay (để nhập lớp đang chạy), khóa dài tối đa 3 năm.
 *      - Sĩ số tối thiểu ≤ tối đa ≤ 200.
 * [EN] Pure class rules (3D, Q, G2-03): validates the class form and weekly slots, the opening conditions, and which
 *      fields stay editable per status. No DB access; runs in the browser too.
 *      - An in-room class names its room; online classes need none.
 *      - 1–7 slots a week, no overlaps on the same day, none past midnight.
 *      - Start date at most a year before today (to record running classes), at most 3 years long.
 *      - Minimum size ≤ maximum ≤ 200.
 * @req 3D, Q
 */
import { parseVndAmount } from "../kernel/money";
import { parseIsoDate } from "../kernel/vn";

/** [VI] Trạng thái lớp. / [EN] Class statuses. */
export const CLASS_STATUSES = ["RECRUITING", "ACTIVE", "ENDED", "CANCELLED"] as const;
export type ClassStatusId = (typeof CLASS_STATUSES)[number];

/** [VI] Học tại phòng hay online. / [EN] In a room or online. */
export const CLASS_MODES = ["OFFLINE", "ONLINE"] as const;
export type ClassModeId = (typeof CLASS_MODES)[number];

/** [VI] Lý do rời lớp. / [EN] Reasons for leaving a class. */
export const LEAVE_REASONS = ["WITHDRAWN", "REMOVED_BY_ADMIN"] as const;
export type LeaveReasonId = (typeof LEAVE_REASONS)[number];

/**
 * [VI] Mọi lý do đã rời lớp (thêm chuyển lớp, bảo lưu do module học vụ ghi).
 * [EN] Every recorded leave reason (adds transfer and reservation, written by academic).
 */
export const LEFT_REASONS = [...LEAVE_REASONS, "TRANSFERRED", "RESERVED"] as const;
export type LeftReasonId = (typeof LEFT_REASONS)[number];

/** [VI] Số lớp mỗi trang. / [EN] Classes per page. */
export const CLASSES_PAGE_SIZE = 25;

/** [VI] Giới hạn từng ô. / [EN] Field limits. */
export const CLASS_LIMITS = {
  name: 80,
  room: 60,
  note: 300,
  maxStudents: 200,
  slots: 7,
  slotMinutes: { min: 15, max: 480 },
  tuitionVnd: { max: 500_000_000 },
  pastStartDays: 365,
  maxLengthDays: 3 * 365,
} as const;

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type FieldIssue =
  | "required"
  | "too_short"
  | "too_long"
  | "invalid"
  | "overlap"
  | "locked"
  | "below_enrolled"
  | "unavailable";

/** [VI] Kết quả kiểm form. / [EN] Form check result. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Record<string, FieldIssue> };

/** [VI] Một buổi trong tuần như form gửi. / [EN] One weekly slot as the form sends it. */
export interface SlotInput {
  weekday: string;
  start: string;
  duration: string;
}

/** [VI] Một buổi trong tuần đã kiểm. / [EN] One validated weekly slot. */
export interface SlotData {
  /** [VI] 1 = thứ Hai … 7 = Chủ nhật. / [EN] 1 = Monday … 7 = Sunday. */
  weekday: number;
  /** [VI] Phút tính từ 0h, giờ Việt Nam. / [EN] Minutes after midnight, Vietnam time. */
  startMinute: number;
  durationMinutes: number;
}

/** [VI] Form lớp (chuỗi thô). / [EN] The class form (raw strings). */
export interface ClassInput {
  courseId: string;
  name: string;
  mode: string;
  room: string;
  startsOn: string;
  endsOn: string;
  minStudents: string;
  maxStudents: string;
  tuition: string;
  note: string;
  slots: SlotInput[];
}

/** [VI] Lớp đã kiểm. / [EN] A validated class. */
export interface ClassData {
  courseId: string;
  name: string;
  mode: ClassModeId;
  room: string | null;
  startsOn: Date;
  endsOn: Date;
  minStudents: number;
  maxStudents: number;
  tuitionVnd: number;
  note: string | null;
  slots: SlotData[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const collapse = (text: string) => text.trim().replace(/\s+/g, " ");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [VI] "18:30" → 1110 (phút từ 0h). Sai dạng thì null. / [EN] "18:30" → 1110 (minutes after midnight). Null if malformed.
 * @req 3D
 */
export function parseClock(text: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * [VI] 1110 → "18:30". / [EN] 1110 → "18:30".
 * @req 3D
 */
export function formatClock(minute: number): string {
  const hours = Math.floor(minute / 60);
  return `${String(hours).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/** [VI] Đọc số nguyên dương nhỏ. / [EN] Reads a small positive integer. */
function smallInt(text: string): number | null {
  const raw = text.trim();
  return /^\d{1,4}$/.test(raw) ? Number(raw) : null;
}

/**
 * [VI] Kiểm các buổi trong tuần: 1–7 buổi, mỗi buổi đủ thứ, giờ, độ dài; không trùng giờ trong cùng ngày. Lỗi gắn vào
 *      `slots` (cả danh sách) hoặc `slots.<i>` (từng buổi). Kết quả sắp theo thứ rồi giờ.
 * [EN] Validates weekly slots: 1–7 slots, each with a weekday, time and length; no overlaps on the same day. Issues go
 *      on `slots` (the list) or `slots.<i>` (one slot). The result is sorted by weekday then time.
 * @req 3D
 */
export function parseSlots(
  inputs: readonly SlotInput[],
  errors: Record<string, FieldIssue>,
): SlotData[] {
  if (inputs.length === 0) {
    errors.slots = "required";
    return [];
  }
  if (inputs.length > CLASS_LIMITS.slots) {
    errors.slots = "too_long";
    return [];
  }
  const slots: (SlotData & { index: number })[] = [];
  inputs.forEach((input, index) => {
    const weekday = smallInt(input.weekday);
    const startMinute = parseClock(input.start);
    const durationMinutes = smallInt(input.duration);
    if (
      weekday === null ||
      weekday < 1 ||
      weekday > 7 ||
      startMinute === null ||
      durationMinutes === null ||
      durationMinutes < CLASS_LIMITS.slotMinutes.min ||
      durationMinutes > CLASS_LIMITS.slotMinutes.max ||
      startMinute + durationMinutes > 24 * 60
    ) {
      errors[`slots.${String(index)}`] = "invalid";
      return;
    }
    slots.push({ weekday, startMinute, durationMinutes, index });
  });
  slots.sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
  for (let i = 1; i < slots.length; i += 1) {
    const previous = slots[i - 1];
    const current = slots[i];
    if (
      previous &&
      current &&
      previous.weekday === current.weekday &&
      current.startMinute < previous.startMinute + previous.durationMinutes
    ) {
      errors[`slots.${String(current.index)}`] = "overlap";
    }
  }
  return slots.map(({ weekday, startMinute, durationMinutes }) => ({
    weekday,
    startMinute,
    durationMinutes,
  }));
}

/**
 * [VI] Kiểm form lớp, gom mọi lỗi một lần. `today` là ngày hôm nay theo giờ Việt Nam (UTC 0h).
 * [EN] Validates the class form, collecting every issue at once. `today` is today in Vietnam time (UTC midnight).
 * @req 3D, Q
 */
export function parseClass(input: ClassInput, today: Date): Parsed<ClassData> {
  const errors: Record<string, FieldIssue> = {};

  const courseId = input.courseId.trim();
  if (courseId === "") errors.courseId = "required";
  else if (!UUID_RE.test(courseId)) errors.courseId = "invalid";

  const name = collapse(input.name);
  if (name === "") errors.name = "required";
  else if (name.length < 2) errors.name = "too_short";
  else if (name.length > CLASS_LIMITS.name) errors.name = "too_long";

  const modeText = input.mode.trim();
  const mode = (CLASS_MODES as readonly string[]).includes(modeText)
    ? (modeText as ClassModeId)
    : null;
  if (mode === null) errors.mode = modeText === "" ? "required" : "invalid";

  const roomText = collapse(input.room);
  const room = mode === "ONLINE" ? null : roomText || null;
  if (mode === "OFFLINE" && room === null) errors.room = "required";
  if (room && room.length > CLASS_LIMITS.room) errors.room = "too_long";

  const startsOn = input.startsOn.trim() === "" ? null : parseIsoDate(input.startsOn.trim());
  if (input.startsOn.trim() === "") errors.startsOn = "required";
  else if (
    !startsOn ||
    startsOn.getTime() < today.getTime() - CLASS_LIMITS.pastStartDays * DAY_MS
  ) {
    errors.startsOn = "invalid";
  }
  const endsOn = input.endsOn.trim() === "" ? null : parseIsoDate(input.endsOn.trim());
  if (input.endsOn.trim() === "") errors.endsOn = "required";
  else if (
    !endsOn ||
    (startsOn &&
      (endsOn < startsOn ||
        endsOn.getTime() - startsOn.getTime() > CLASS_LIMITS.maxLengthDays * DAY_MS))
  ) {
    errors.endsOn = "invalid";
  }

  const minStudents = smallInt(input.minStudents);
  const maxStudents = smallInt(input.maxStudents);
  if (input.maxStudents.trim() === "") errors.maxStudents = "required";
  else if (maxStudents === null || maxStudents < 1 || maxStudents > CLASS_LIMITS.maxStudents) {
    errors.maxStudents = "invalid";
  }
  if (input.minStudents.trim() === "") errors.minStudents = "required";
  else if (
    minStudents === null ||
    minStudents < 1 ||
    (maxStudents !== null && minStudents > maxStudents)
  ) {
    errors.minStudents = "invalid";
  }

  const tuitionVnd = input.tuition.trim() === "" ? null : parseVndAmount(input.tuition);
  if (input.tuition.trim() === "") errors.tuition = "required";
  else if (tuitionVnd === null || tuitionVnd > CLASS_LIMITS.tuitionVnd.max)
    errors.tuition = "invalid";

  const note = collapse(input.note) || null;
  if (note && note.length > CLASS_LIMITS.note) errors.note = "too_long";

  const slots = parseSlots(input.slots, errors);

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      courseId,
      name,
      mode: mode ?? "OFFLINE",
      room,
      startsOn: startsOn ?? today,
      endsOn: endsOn ?? today,
      minStudents: minStudents ?? 1,
      maxStudents: maxStudents ?? 1,
      tuitionVnd: tuitionVnd ?? 0,
      note,
      slots,
    },
  };
}

/**
 * [VI] Ô nào còn sửa được theo trạng thái. Đang tuyển: mọi ô. Đang học: không đổi khóa, ngày bắt đầu, sĩ số tối thiểu và
 *      học phí (học phí đã sinh khi mở lớp). Đã kết thúc/đã hủy: không sửa gì.
 * [EN] Fields still editable per status. Recruiting: all. Active: not the course, start date, minimum size or fee (the
 *      fee was billed when the class opened). Ended/cancelled: nothing.
 * @req 3D, I.2
 */
export function lockedFields(status: ClassStatusId): readonly (keyof ClassData)[] {
  if (status === "RECRUITING") return [];
  if (status === "ACTIVE") return ["courseId", "startsOn", "minStudents", "tuitionVnd"];
  return [
    "courseId",
    "name",
    "mode",
    "room",
    "startsOn",
    "endsOn",
    "minStudents",
    "maxStudents",
    "tuitionVnd",
    "note",
    "slots",
  ];
}

/** [VI] Điều còn thiếu để mở lớp. / [EN] What is still missing to open a class. */
export type OpenBlocker = "not_recruiting" | "need_teacher" | "need_students";

/**
 * [VI] Điều kiện mở lớp (Q): đang tuyển, có GV đang dạy, đủ sĩ số tối thiểu. Trả danh sách điều còn thiếu (rỗng = mở được).
 * [EN] Opening conditions (Q): recruiting, an active teacher, at least the minimum size. Returns what is missing
 *      (empty = may open).
 * @req Q, 3D
 */
export function openBlockers(input: {
  status: ClassStatusId;
  hasActiveTeacher: boolean;
  enrolledCount: number;
  minStudents: number;
}): OpenBlocker[] {
  const blockers: OpenBlocker[] = [];
  if (input.status !== "RECRUITING") blockers.push("not_recruiting");
  if (!input.hasActiveTeacher) blockers.push("need_teacher");
  if (input.enrolledCount < input.minStudents) blockers.push("need_students");
  return blockers;
}

/**
 * [VI] Tình trạng của HV trong lớp cho lịch sử lớp (3B): đang học, đã rời, đã học xong.
 * [EN] A student's state in a class for the class history (3B): studying, left, completed.
 * @req 3B
 */
export function enrollmentState(
  enrollment: { status: "ACTIVE" | "REMOVED" },
  classStatus: ClassStatusId,
): "studying" | "left" | "completed" {
  if (enrollment.status === "REMOVED" || classStatus === "CANCELLED") return "left";
  return classStatus === "ENDED" ? "completed" : "studying";
}
