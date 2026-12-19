/**
 * [VI] Phần của module schedule chạy được trên trình duyệt: giới hạn ô và luật kiểm form dời buổi/dạy bù/báo nghỉ (G2-05),
 *      để form báo lỗi trước khi gửi. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the schedule module that runs in the browser: field limits and the move/make-up/cancel form rules
 *      (G2-05), so forms warn before submitting. The server re-checks everything via `index.ts`.
 * @req 3E
 */
export {
  SCHEDULE_LIMITS,
  parseReason,
  parseSessionTime,
  type ScheduleFieldIssue,
  type SessionTimeInput,
} from "./rules";
