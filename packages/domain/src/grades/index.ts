/**
 * [VI] API công khai của module grades (ADR-0002, G6-01): bài đánh giá của lớp, điểm và nhận xét từng HV, bảng điểm cho
 *      GV/Chủ TT/Giáo vụ, điểm của chính HV. Không phát sự kiện (ADR-0003). `gradesRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the grades module (ADR-0002, G6-01): class assessments, each student's score and comment,
 *      gradebooks for teachers/owners/staff, a student's own grades. Emits no events (ADR-0003). `gradesRuntime()`
 *      wires the DB for apps.
 * @req 3G
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { GradesDeps } from "./service";

export {
  ASSESSMENT_KINDS,
  averagePercent,
  DEFAULT_MAX_SCORE,
  GRADE_LIMITS,
  isAssessmentKind,
  parseAssessment,
  parseEntries,
  parseScore,
  percentOf,
  scoreBand,
  type AssessmentErrors,
  type AssessmentKindId,
  type EntriesIssue,
  type ScoreBand,
  type ScoreIssue,
} from "./rules";
export {
  classGradebook,
  createAssessment,
  deleteAssessment,
  myGrades,
  saveGrades,
  scoreSheet,
  teacherGradingClasses,
  type CreateAssessmentResult,
  type DeleteAssessmentResult,
  type GradeCell,
  type GradeFailure,
  type Gradebook,
  type GradebookAssessment,
  type GradebookStudent,
  type GradesDeps,
  type GradingClass,
  type MyClassGrades,
  type MyGrade,
  type SaveGradesResult,
  type ScoreSheet,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3G
 */
export function gradesRuntime(): GradesDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
