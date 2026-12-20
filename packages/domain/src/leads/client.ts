/**
 * [VI] Phần của module leads chạy được trên trình duyệt: danh mục và nhãn tiếng Việt, giới hạn, mã lead. Máy chủ vẫn
 *      kiểm lại qua `index.ts`.
 * [EN] The slice of the leads module that runs in the browser: lists and Vietnamese labels, limits, lead codes. The
 *      server re-checks everything via `index.ts`.
 * @req Q
 */
export {
  APPOINTMENT_KIND_LABEL,
  APPOINTMENT_KINDS,
  APPOINTMENT_LIMITS,
  APPOINTMENT_STATUS_LABEL,
  APPOINTMENT_STATUSES,
  type AppointmentFieldIssue,
  type AppointmentInput,
  type AppointmentKindId,
  type AppointmentStatusId,
} from "./appointment-rules";
export {
  averageScore,
  LEVEL_BANDS,
  PLACEMENT_LEVEL_LABEL,
  PLACEMENT_LEVELS,
  PLACEMENT_LIMITS,
  PLACEMENT_SKILL_LABEL,
  PLACEMENT_SKILLS,
  suggestLevel,
  type PlacementFieldIssue,
  type PlacementInput,
  type PlacementLevelId,
  type PlacementScores,
  type PlacementSkillId,
} from "./placement-rules";
export { ENROL_PLACEMENTS, type EnrolPlacement } from "./enrol-rules";
export {
  TRIAL_LIMITS,
  TRIAL_STATUS_LABEL,
  TRIAL_STATUSES,
  type TrialReviewBlocker,
  type TrialReviewInput,
  type TrialReviewIssue,
  type TrialStatusId,
} from "./trial-rules";
export {
  LEAD_CONSENT_LABEL,
  LEAD_CONSENT_METHODS,
  LEAD_LIMITS,
  LEAD_LOST_REASON_LABEL,
  LEAD_LOST_REASONS,
  LEAD_NEED_LABEL,
  LEAD_NEEDS,
  LEAD_SOURCE_LABEL,
  LEAD_SOURCES,
  LEAD_STATUS_LABEL,
  LEAD_STATUSES,
  leadCode,
  type LeadConsentMethodId,
  type LeadFieldIssue,
  type LeadInput,
  type LeadLostReasonId,
  type LeadNeedId,
  type LeadSourceId,
  type LeadStatusId,
} from "./rules";
