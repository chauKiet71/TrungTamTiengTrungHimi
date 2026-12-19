/**
 * [VI] API công khai của module courses (ADR-0002, G2-03): khóa học là chương trình mẫu (HSK3 gồm 30 buổi). Admin tạo,
 *      sửa, ẩn khóa; module classes đọc khóa qua `courseBriefs`, `activeCourseBriefs`.
 * [EN] Public API of the courses module (ADR-0002, G2-03): a course is a program template (HSK3 with 30 sessions).
 *      Admins create, edit and archive courses; the classes module reads them through `courseBriefs` and
 *      `activeCourseBriefs`.
 * @req 3D
 * @see ADR-0002
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { CoursesDeps } from "./service";

export {
  COURSE_LEVELS,
  COURSE_LIMITS,
  PRICE_UNITS,
  SESSIONS_PER_MONTH,
  isPriceUnit,
  normalizeCourseCode,
  parseCourse,
  parseCoursePrice,
  suggestedClassFee,
  type CourseData,
  type CourseInput,
  type CourseLevelId,
  type FieldIssue as CourseFieldIssue,
  type PriceUnitId,
} from "./rules";
export {
  activeCourseBriefs,
  courseBriefs,
  courseIdByCode,
  createCourse,
  deleteImportedCourse,
  listCourses,
  setCourseArchived,
  setCoursePrice,
  updateCourse,
  type CourseBrief,
  type CourseSession,
  type CourseView,
  type CoursesDeps,
  type SaveCourseResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3D
 */
export function coursesRuntime(): CoursesDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
