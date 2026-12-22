/**
 * [VI] API công khai của module attendance (ADR-0002, G2-06): GV điểm danh, Giáo vụ xác nhận buổi dạy, HV xem chuyên
 *      cần. Không phát sự kiện (ADR-0003): payroll đọc đồng bộ `confirmedSessionsBetween` lúc tính lương. Sau này
 *      nghe `call.ended` để gợi ý điểm danh buổi online (G4-04) và nhận HV học bù ở buổi lớp khác (G2-20).
 *      `attendanceRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the attendance module (ADR-0002, G2-06): teachers take attendance, staff confirm sessions,
 *      students see their attendance. Emits no events (ADR-0003): payroll reads `confirmedSessionsBetween`
 *      synchronously. Later it listens to `call.ended` for online suggestions (G4-04) and takes make-up guests (G2-20).
 *      `attendanceRuntime()` wires the DB for apps.
 * @req 3F, 3J
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { AttendanceDeps } from "./service";

export {
  ATTENDANCE_LIMITS,
  ATTENDANCE_STATUSES,
  attendanceRate,
  confirmBlocker,
  isAttendanceStatus,
  lateMinutes,
  parseMarks,
  sheetState,
  tally,
  type AttendanceStatusId,
  type ConfirmBlocker,
  type Mark,
  type MarksIssue,
  type SheetState,
  type Tally,
} from "./rules";
export {
  absencesSince,
  attendanceTallyBetween,
  attendanceSheet,
  classAttendanceRates,
  classOverview,
  CLASS_OVERVIEW_LIMIT,
  confirmationCounts,
  confirmationQueue,
  confirmSessions,
  confirmedSessionsBetween,
  hasAttendanceInClass,
  myAttendance,
  saveAttendance,
  sessionAttendanceSummary,
  teachingToday,
  unconfirmSession,
  type AbsenceRow,
  type AttendanceDeps,
  type AttendanceFailure,
  type AttendanceSheetResult,
  type AttendanceSheetView,
  type ClassAttendance,
  type ClassOverviewRow,
  type ConfirmResult,
  type ConfirmationQueue,
  type ConfirmedSession,
  type QueueRow,
  type QueueTab,
  type SaveAttendanceResult,
  type SessionAttendanceSummary,
  type SheetSession,
  type SheetStudent,
  type TodaySession,
  type UnconfirmResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3F
 */
export function attendanceRuntime(): AttendanceDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
