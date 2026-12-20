/**
 * [VI] Phần của module grades chạy được trên trình duyệt (G6-01): loại bài, thang điểm mặc định, giới hạn, đọc điểm gõ
 *      tay, phần trăm và mức, để ô điểm báo lỗi và tô màu ngay khi GV gõ. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the grades module that runs in the browser (G6-01): kinds, default scales, limits, score parsing,
 *      percentages and bands, so score cells flag errors and colour as the teacher types. The server re-checks
 *      everything via `index.ts`.
 * @req 3G
 */
export {
  ASSESSMENT_KINDS,
  DEFAULT_MAX_SCORE,
  GRADE_LIMITS,
  parseScore,
  percentOf,
  readNumber,
  scoreBand,
  type AssessmentKindId,
  type ScoreBand,
  type ScoreIssue,
} from "./rules";
