/**
 * [VI] API công khai của module classes (ADR-0002, G2-03): lớp học, GV phụ trách, HV trong lớp. Module duy nhất phát
 *      `class.*` và `enrollment.*` (ADR-0003). `classesRuntime()` nối sẵn DB cho app; `studentClassDirectory` và
 *      `teacherClassDirectory` là bản thật của hai cổng lớp cho students/teachers. G2-05: thời khóa biểu theo vai trò.
 * [EN] Public API of the classes module (ADR-0002, G2-03): classes, their teachers and students. The only emitter of
 *      `class.*` and `enrollment.*` (ADR-0003). `classesRuntime()` wires the DB for apps; `studentClassDirectory` and
 *      `teacherClassDirectory` implement the class ports of students/teachers. G2-05: role-scoped timetables.
 * @req 3D, 3E, Q
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { ClassesDeps } from "./service";

export {
  CLASS_LIMITS,
  CLASS_MODES,
  CLASS_STATUSES,
  CLASSES_PAGE_SIZE,
  LEAVE_REASONS,
  LEFT_REASONS,
  formatClock,
  lockedFields,
  parseClass,
  parseClock,
  type ClassData,
  type ClassInput,
  type ClassModeId,
  type ClassStatusId,
  type FieldIssue as ClassFieldIssue,
  type LeaveReasonId,
  type LeftReasonId,
  type OpenBlocker,
  type SlotData,
  type SlotInput,
} from "./rules";
export {
  addStudent,
  assignTeacher,
  cancelClass,
  classCountsByCourse,
  classDetail,
  classForEdit,
  classFormOptions,
  createClass,
  endClass,
  enrollmentCandidates,
  listClasses,
  myClasses,
  openClass,
  removeStudent,
  searchClasses,
  unassignTeacher,
  updateClass,
  type AddStudentResult,
  type AssignTeacherResult,
  type ClassCourseView,
  type ClassDetailResult,
  type ClassDetailView,
  type ClassEditResult,
  type ClassFormData,
  type ClassFormOptions,
  type ClassListResult,
  type ClassRow,
  type ClassSearchHit,
  type ClassStatusResult,
  type ClassTeacherView,
  type ClassesDeps,
  type EnrollmentCandidate,
  type FormerEntry,
  type RemoveStudentResult,
  type RosterEntry,
  type SaveClassResult,
  type TeacherHistoryEntry,
} from "./service";
export { studentClassDirectory, teacherClassDirectory } from "./directory-service";
// [VI] G3-05/G3-09: thành viên lớp theo tài khoản cho kết bạn và nhóm chat. / [EN] Account-based membership for friendships and chat.
export {
  allLiveClassRefs,
  classMemberRefs,
  liveClassesOfUser,
  type ClassMemberRef,
  type LiveClassRef,
} from "./membership-service";
// [VI] G2B-03: gợi ý lớp theo trình độ cho test xếp lớp. / [EN] G2B-03: level-based class suggestions.
export {
  classesForLevel,
  classSeatsOf,
  enrolmentClassChoices,
  type ClassSeatFacts,
  type EnrolmentClassChoice,
  type LevelClassSuggestion,
} from "./placement-service";
export {
  activeClassCount,
  announceReservation,
  announceResume,
  announceTransfer,
  announceWithdrawal,
  enrollmentForMove,
  joinClassForMove,
  leaveClassForMove,
  moveTarget,
  moveTargets,
  type JoinForMoveResult,
  type MoveEnrollment,
  type MoveTarget,
} from "./move-service";
export {
  billableEnrollmentsOf,
  enrollmentBillingFacts,
  type EnrollmentBillingFacts,
} from "./billing-service";
export {
  classAccessFacts,
  classIdsOfStudent,
  classIdsOfTeacher,
  classNamesById,
  sessionRoster,
  type ClassAccessFacts,
  type RosterMember,
} from "./roster-service";
export {
  classScheduleSummary,
  describeClashes,
  sessionDetail,
  timetable,
  upcomingSessions,
  UPCOMING_DAYS,
  type ClashView,
  type ClassScheduleSummary,
  type SessionDetail,
  type SessionDetailResult,
  type TimetableDeps,
  type TimetableEntry,
  type TimetableFilters,
  type TimetableOptions,
  type TimetableResult,
  type TimetableScope,
} from "./schedule-service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3D
 */
export function classesRuntime(): ClassesDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}

// [VI] Nhập lớp và lượt ghi danh từ file Excel (G2-22). / [EN] Class and enrollment import helpers (G2-22).
export {
  classByName,
  courseClassCount,
  deleteImportedClass,
  deleteImportedEnrollment,
  enrollmentRef,
  importEnrollment,
  studentEnrollmentCount,
  teacherClassCount,
  type ImportEnrollResult,
} from "./import-service";
