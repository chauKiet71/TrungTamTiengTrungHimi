/**
 * [VI] API công khai của module schedule (ADR-0002, G2-05): buổi học cụ thể, kiểm trùng GV/phòng, báo nghỉ, dời buổi,
 *      dạy bù. Module duy nhất phát `session.*` (ADR-0003). classes gọi nhóm hàm sinh/sửa buổi trong transaction của
 *      nó; app gọi nhóm hàm của admin. `scheduleRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the schedule module (ADR-0002, G2-05): concrete sessions, teacher/room clash checks,
 *      cancellations, moves and make-ups. The only emitter of `session.*` (ADR-0003). classes calls the planning
 *      functions inside its own transaction; apps call the admin actions. `scheduleRuntime()` wires the DB for apps.
 * @req 3E
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { ScheduleDeps } from "./service";

export {
  SCHEDULE_LIMITS,
  clashFlags,
  findClashes,
  isoDate,
  isoWeekday,
  parseReason,
  parseSessionTime,
  planSessions,
  proposeMakeup,
  roomKeyOf,
  timetableRange,
  vnInstant,
  vnParts,
  type Booking,
  type Clash,
  type PlannedSession,
  type ScheduleFieldIssue,
  type SessionTime,
  type SessionTimeInput,
  type TimetableView,
  type WeeklySlot,
} from "./rules";
export {
  addSessionGuest,
  guestCounts,
  guestSessionIdsOf,
  removeSessionGuest,
  sessionGuests,
  type SessionGuestRow,
} from "./guest-service";
export {
  holidayImpactCount,
  holidayImpacts,
  moveForHoliday,
  type HolidayImpact,
  type HolidayMoveSuggestion,
} from "./holiday-service";
export {
  applyMove,
  clashesOf,
  HOLIDAY_LOOKAHEAD_DAYS,
  type MoveCause,
  cancelSession,
  classSessions,
  dropClassSessions,
  findSession,
  makeupSuggestion,
  mayManageSchedule,
  moveSession,
  previewClassClashes,
  previewTeacherClashes,
  scheduleMakeup,
  sessionsBetween,
  sessionsByIds,
  setClassTeacher,
  syncClassSessions,
  type ClassPlan,
  type ScheduleDeps,
  type ScheduleSession,
  type SessionActionResult,
  type SessionTimeSuggestion,
  type SyncResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3E
 */
export function scheduleRuntime(): ScheduleDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
