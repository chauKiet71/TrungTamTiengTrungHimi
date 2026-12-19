/**
 * [VI] Luật thuần của điểm danh (3F, G2-06): 4 trạng thái, kiểm danh sách điểm danh gửi lên (đủ HV, không thừa), khi nào
 *      được điểm danh, khi nào Giáo vụ xác nhận được buổi, điểm danh trễ, đếm và tỷ lệ chuyên cần. Không đụng DB, chạy
 *      được cả trên trình duyệt.
 * [EN] Pure attendance rules (3F, G2-06): the 4 marks, checking a submitted sheet (every student, nobody extra), when
 *      attendance opens, when staff may confirm a session, late attendance, tallies and attendance rates. No DB; runs in
 *      the browser too.
 * @req 3F
 */

/** [VI] 4 trạng thái điểm danh, theo thứ tự hiện trên màn hình. / [EN] The 4 marks, in on-screen order. */
export const ATTENDANCE_STATUSES = ["PRESENT", "LATE", "EXCUSED", "ABSENT"] as const;

/** [VI] Một trạng thái điểm danh. / [EN] One attendance mark. */
export type AttendanceStatusId = (typeof ATTENDANCE_STATUSES)[number];

/** [VI] Các mốc của điểm danh. / [EN] Attendance limits. */
export const ATTENDANCE_LIMITS = {
  /** [VI] Điểm danh sau giờ kết thúc quá bấy nhiêu phút thì báo "trễ". / [EN] Minutes after the end that count as late. */
  lateAfterMinutes: 120,
  /** [VI] Hàng chờ xác nhận xét buổi trong bấy nhiêu ngày gần nhất. / [EN] Days back the confirmation queue looks. */
  pendingDays: 60,
  /** [VI] Tab "Đã xác nhận" hiện bấy nhiêu ngày gần nhất. / [EN] Days the "Confirmed" tab shows. */
  confirmedDays: 30,
  /** [VI] Xác nhận một lần tối đa bấy nhiêu buổi. / [EN] Most sessions confirmed at once. */
  maxBulk: 100,
  /** [VI] Danh sách điểm danh tối đa bấy nhiêu HV. / [EN] Most students on one sheet. */
  maxRoster: 200,
} as const;

/**
 * [VI] Giá trị có phải một trạng thái điểm danh không. / [EN] Whether a value is an attendance mark.
 * @req 3F
 */
export function isAttendanceStatus(value: unknown): value is AttendanceStatusId {
  return typeof value === "string" && (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

/** [VI] Một dòng điểm danh. / [EN] One attendance mark for a student. */
export interface Mark {
  studentId: string;
  status: AttendanceStatusId;
}

/** [VI] Lý do danh sách gửi lên không hợp lệ. / [EN] Why a submitted sheet is invalid. */
export type MarksIssue = "missing" | "unknown" | "duplicate" | "invalid_status" | "too_many";

/**
 * [VI] Kiểm danh sách điểm danh: mỗi HV trong danh sách lớp đúng một dòng, không có HV ngoài lớp, trạng thái hợp lệ.
 * [EN] Checks a submitted sheet: exactly one mark per student on the roster, nobody else, valid marks only.
 * @req 3F
 */
export function parseMarks(
  input: readonly { studentId: string; status: string }[],
  rosterIds: readonly string[],
): { ok: true; marks: Mark[] } | { ok: false; issue: MarksIssue } {
  if (input.length > ATTENDANCE_LIMITS.maxRoster) return { ok: false, issue: "too_many" };
  const roster = new Set(rosterIds);
  const seen = new Set<string>();
  const marks: Mark[] = [];
  for (const row of input) {
    if (!roster.has(row.studentId)) return { ok: false, issue: "unknown" };
    if (seen.has(row.studentId)) return { ok: false, issue: "duplicate" };
    if (!isAttendanceStatus(row.status)) return { ok: false, issue: "invalid_status" };
    seen.add(row.studentId);
    marks.push({ studentId: row.studentId, status: row.status });
  }
  if (seen.size !== roster.size) return { ok: false, issue: "missing" };
  return { ok: true, marks };
}

/** [VI] Trạng thái điểm danh của một buổi. / [EN] A session's attendance state. */
export type SheetState = "cancelled" | "not_started" | "open" | "confirmed";

/** [VI] Phần của buổi mà luật cần. / [EN] The session fields the rules need. */
export interface SessionTimes {
  status: "SCHEDULED" | "CANCELLED";
  startsAt: Date;
  endsAt: Date;
}

/**
 * [VI] Trạng thái điểm danh: buổi nghỉ thì không điểm danh; mở từ giờ bắt đầu buổi; đã xác nhận thì khóa.
 * [EN] Attendance state: cancelled sessions take none; it opens at the start time; confirmation locks it.
 * @req 3F
 */
export function sheetState(
  session: SessionTimes,
  sheet: { confirmedAt: Date | null } | null,
  now: Date,
): SheetState {
  if (session.status === "CANCELLED") return "cancelled";
  if (sheet?.confirmedAt) return "confirmed";
  if (session.startsAt > now) return "not_started";
  return "open";
}

/** [VI] Vì sao chưa xác nhận được buổi. / [EN] Why a session cannot be confirmed yet. */
export type ConfirmBlocker = "cancelled" | "not_ended" | "not_taken" | "confirmed";

/**
 * [VI] Buổi xác nhận được khi: chưa nghỉ, đã kết thúc, GV đã điểm danh, chưa xác nhận. Trả null khi được.
 * [EN] A session can be confirmed when it is not cancelled, has ended, has attendance and is not confirmed yet.
 *      Returns null when it can.
 * @req 3F
 */
export function confirmBlocker(
  session: SessionTimes,
  sheet: { confirmedAt: Date | null } | null,
  now: Date,
): ConfirmBlocker | null {
  if (session.status === "CANCELLED") return "cancelled";
  if (sheet?.confirmedAt) return "confirmed";
  if (session.endsAt > now) return "not_ended";
  if (!sheet) return "not_taken";
  return null;
}

/**
 * [VI] Điểm danh trễ: số phút sau giờ kết thúc nếu quá 2 giờ, không thì null. / [EN] Late attendance: minutes after the
 *      end when over 2 hours, otherwise null.
 * @req 3F
 */
export function lateMinutes(takenAt: Date, endsAt: Date): number | null {
  const minutes = Math.floor((takenAt.getTime() - endsAt.getTime()) / 60_000);
  return minutes > ATTENDANCE_LIMITS.lateAfterMinutes ? minutes : null;
}

/** [VI] Đếm theo trạng thái. / [EN] Counts by mark. */
export interface Tally {
  present: number;
  late: number;
  excused: number;
  absent: number;
  total: number;
}

/**
 * [VI] Đếm số HV theo từng trạng thái. / [EN] Counts students by mark.
 * @req 3F
 */
export function tally(statuses: Iterable<AttendanceStatusId>): Tally {
  const counts: Tally = { present: 0, late: 0, excused: 0, absent: 0, total: 0 };
  for (const status of statuses) {
    counts.total += 1;
    if (status === "PRESENT") counts.present += 1;
    else if (status === "LATE") counts.late += 1;
    else if (status === "EXCUSED") counts.excused += 1;
    else counts.absent += 1;
  }
  return counts;
}

/**
 * [VI] Tỷ lệ chuyên cần (%) = (có mặt + đi muộn) / số buổi đã điểm danh, làm tròn; chưa có buổi nào thì null. Vắng có
 *      phép vẫn là vắng trong tỷ lệ (hiện riêng để HV và Giáo vụ thấy).
 * [EN] Attendance rate (%) = (present + late) / sessions with a mark, rounded; null with no marks yet. Excused absences
 *      still count as absent in the rate (shown separately so students and staff can see them).
 * @req 3F
 */
export function attendanceRate(counts: Tally): number | null {
  if (counts.total === 0) return null;
  return Math.round(((counts.present + counts.late) / counts.total) * 100);
}
