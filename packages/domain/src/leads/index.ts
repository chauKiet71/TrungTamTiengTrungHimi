/**
 * [VI] Cổng public của module leads (mục Q, G2B-01): hồ sơ người đang tư vấn, trạng thái, người phụ trách, đồng ý lưu
 *      dữ liệu, tác vụ xóa sau 12 tháng, cổng cho lô nhập Excel. `leadsRuntime()` nối sẵn DB cho app.
 * [EN] Public entry of the leads module (section Q, G2B-01): counselling records, statuses, assignees, data-keeping
 *      consent, the 12-month purge job and the Excel import port. `leadsRuntime()` wires the DB for apps.
 * @req Q, 8.1
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { LeadsDeps } from "./service";

export * from "./client";
export {
  parseAppointmentInput,
  reminderText,
  statusAfterBooking,
  vnInstant,
} from "./appointment-rules";
export {
  bookAppointment,
  closeAppointment,
  leadAppointments,
  myAppointmentsToday,
  remindDueAppointments,
  type AppointmentReminderResult,
  type AppointmentView,
  type BookAppointmentResult,
  type CloseAppointmentResult,
} from "./appointment-service";
export { parsePlacementInput, statusAfterTest } from "./placement-rules";
export {
  placementOverview,
  recordPlacementTest,
  type PlacementOverview,
  type PlacementView,
  type RecordPlacementResult,
} from "./placement-service";
export { classTakesEnrolment, leadConvertible, placementFor, seatFreedText } from "./enrol-rules";
export {
  convertLead,
  enrolOverview,
  type ConvertAccountFailure,
  type ConvertLeadInput,
  type ConvertLeadResult,
  type EnrolClassOption,
  type EnrolDeps,
  type EnrolOverview,
} from "./enrol-service";
export {
  admitFromWaitlist,
  classWaitlist,
  LEADS_CONSUMERS,
  leaveWaitlist,
  waitlistLead,
  waitlistStudentForClass,
  type AdmitWaitlistResult,
  type ClassWaitlistView,
  type JoinWaitlistResult,
  type LeaveWaitlistResult,
  type WaitlistItem,
} from "./waitlist-service";
export {
  parseTrialReview,
  sessionOpenForTrial,
  statusAfterTrialBooking,
  statusAfterTrialReview,
} from "./trial-rules";
export {
  bookTrial,
  cancelTrial,
  reviewTrial,
  sessionTrials,
  trialOverview,
  type BookTrialResult,
  type CancelTrialResult,
  type ReviewTrialResult,
  type SessionTrialsView,
  type TrialGuestView,
  type TrialOption,
  type TrialOverview,
  type TrialSessionBrief,
  type TrialView,
} from "./trial-service";
export {
  foldText,
  matchChoice,
  parseLeadInput,
  purgeDate,
  retentionCutoff,
  statusMove,
  type LeadData,
  type LeadParse,
  type StatusMove,
} from "./rules";
export {
  changeLeadStatus,
  createLead,
  deleteImportedLead,
  findLeadForImport,
  importAssignees,
  insertImportedLead,
  leadAssignees,
  leadDetail,
  leadList,
  myNewLeadCount,
  restoreImportedLead,
  sweepLeads,
  updateImportedLead,
  updateLead,
  type AssigneeOption,
  type LeadDetailView,
  type LeadFailure,
  type LeadFieldsSnapshot,
  type LeadListRow,
  type LeadListView,
  type LeadStatusResult,
  type LeadSweepResult,
  type LeadsDeps,
  type SaveLeadResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req Q
 */
export function leadsRuntime(): LeadsDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
export {
  buildEnrolmentReport,
  DEFAULT_REPORT_PERIOD,
  parseReportPeriod,
  REPORT_PERIOD_LABEL,
  REPORT_PERIODS,
  reportSince,
  type EnrolmentReport,
  type FunnelFigures,
  type ReportCountRow,
  type ReportPeriod,
} from "./report-rules";
export { enrolmentReport, type EnrolmentReportView } from "./report-service";
