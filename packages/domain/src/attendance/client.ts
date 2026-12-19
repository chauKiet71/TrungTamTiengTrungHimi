/**
 * [VI] Phần của module attendance chạy được trên trình duyệt (G2-06): 4 trạng thái điểm danh, mốc giới hạn, đếm và tỷ
 *      lệ chuyên cần, để màn điểm danh đếm "x/N có mặt" ngay khi GV chạm. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the attendance module that runs in the browser (G2-06): the 4 marks, limits, tallies and rates, so
 *      the attendance screen counts "x/N present" as the teacher taps. The server re-checks everything via `index.ts`.
 * @req 3F
 */
export {
  ATTENDANCE_LIMITS,
  ATTENDANCE_STATUSES,
  attendanceRate,
  isAttendanceStatus,
  tally,
  type AttendanceStatusId,
  type Tally,
} from "./rules";
