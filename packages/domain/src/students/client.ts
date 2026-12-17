/**
 * [VI] Phần của module students chạy được trên trình duyệt: giới hạn file scan và thời gian mã SMS, để form báo trước
 *      khi gửi. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the students module that can run in the browser: scan file limits and SMS code timings, so forms
 *      can warn before submitting. The server re-checks everything via `index.ts`.
 * @req 3A
 */
export {
  CONSENT_CODE_SECONDS,
  CONSENT_RESEND_SECONDS,
  MAX_FORM_AGE_DAYS,
  MAX_SCAN_BYTES,
} from "./rules";
