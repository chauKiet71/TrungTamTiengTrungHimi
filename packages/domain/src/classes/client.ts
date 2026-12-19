/**
 * [VI] Phần của module classes chạy được trên trình duyệt: trạng thái, hình thức học, giới hạn ô, đọc/in giờ, luật kiểm
 *      form (G2-03), để form báo lỗi trước khi gửi. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the classes module that runs in the browser: statuses, modes, field limits, clock parsing and
 *      form rules (G2-03), so forms warn before submitting. The server re-checks everything via `index.ts`.
 * @req 3D
 */
export { parseVndAmount } from "../kernel/money";
export {
  CLASS_LIMITS,
  CLASS_MODES,
  CLASS_STATUSES,
  LEAVE_REASONS,
  LEFT_REASONS,
  formatClock,
  parseClock,
  type ClassModeId,
  type ClassStatusId,
  type LeaveReasonId,
  type LeftReasonId,
  type OpenBlocker,
} from "./rules";
