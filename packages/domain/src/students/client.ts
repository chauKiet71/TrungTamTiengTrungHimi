/**
 * [VI] Phần của module students chạy được trên trình duyệt: giới hạn file scan, thời gian mã SMS, cách tính tuổi và
 *      quan hệ phụ huynh cho form tạo HV (G1-11), để form báo trước khi gửi. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the students module that can run in the browser: scan file limits, SMS code timings, the age
 *      calculation and guardian relationships for the create-student form (G1-11), so forms can warn before
 *      submitting. The server re-checks everything via `index.ts`.
 * @req 3A, 3B
 */
export {
  ADULT_AGE,
  CONSENT_CODE_SECONDS,
  CONSENT_RESEND_SECONDS,
  GUARDIAN_RELATIONSHIPS,
  MAX_FORM_AGE_DAYS,
  MAX_RELATIONSHIP_LENGTH,
  MAX_SCAN_BYTES,
  MAX_STUDENT_AGE,
  MIN_STUDENT_AGE,
  ageOn,
  parseIsoDate,
  vnToday,
} from "./rules";
// [VI] G2-01: giới hạn form hồ sơ và luật lý do đổi trạng thái. / [EN] G2-01: profile form limits and status reason rule.
export {
  CHINESE_LEVELS,
  MAX_GUARDIANS,
  MAX_STATUS_REASON,
  PROFILE_LIMITS,
  statusNeedsReason,
} from "./profile-rules";
