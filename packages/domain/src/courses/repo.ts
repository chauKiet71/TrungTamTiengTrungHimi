/**
 * [VI] Truy cập DB của module courses qua `ModuleDb<"courses">` (chỉ bảng Course). Chỉ file service gọi file này.
 * [EN] DB access for the courses module via `ModuleDb<"courses">` (the Course table only). Only service files call it.
 * @req 3D
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type { CourseData } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type CoursesDb = ModuleDb<"courses">;

const COURSE_SELECT = {
  id: true,
  code: true,
  name: true,
  level: true,
  sessionCount: true,
  sessionMinutes: true,
  tuitionVnd: true,
  priceUnit: true,
  description: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * [VI] Mọi khóa (còn dùng trước, theo mã); `search` là chữ không dấu. / [EN] Every course (active first, by code);
 *      `search` is accent-free text.
 * @req 3D
 */
export function listCourses(db: CoursesDb, filter: { includeArchived: boolean; search?: string }) {
  return db.course.findMany({
    where: {
      ...(filter.includeArchived ? {} : { archivedAt: null }),
      ...(filter.search ? { searchName: { contains: filter.search } } : {}),
    },
    select: COURSE_SELECT,
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { code: "asc" }],
    take: 300,
  });
}

/** [VI] Đọc một khóa theo id. / [EN] Reads one course by id. */
export function findCourse(db: CoursesDb, id: string) {
  return db.course.findUnique({ where: { id }, select: COURSE_SELECT });
}

/** [VI] Nhiều khóa theo id. / [EN] Several courses by id. */
export function findCourses(db: CoursesDb, ids: readonly string[]) {
  return db.course.findMany({ where: { id: { in: [...ids] } }, select: COURSE_SELECT });
}

/** [VI] Thêm khóa học mới. / [EN] Creates a course. */
export function insertCourse(db: CoursesDb, data: CourseData & { createdById: string }) {
  return db.course.create({ data, select: { id: true } });
}

/** [VI] Sửa thông tin khóa học. / [EN] Updates a course. */
export function updateCourse(db: CoursesDb, id: string, data: CourseData) {
  return db.course.update({ where: { id }, data, select: { id: true } });
}

/** [VI] Đặt giá và đơn vị giá của khóa (bảng giá, G2-12). / [EN] Sets a course price and unit (price table, G2-12). */
export function setPrice(
  db: CoursesDb,
  id: string,
  data: Pick<CourseData, "tuitionVnd" | "priceUnit">,
) {
  return db.course.update({ where: { id }, data, select: { id: true } });
}

/** [VI] Ẩn hoặc dùng lại khóa. / [EN] Archives or restores a course. */
export function setArchived(db: CoursesDb, id: string, archivedAt: Date | null) {
  return db.course.update({ where: { id }, data: { archivedAt }, select: { id: true } });
}

/**
 * [VI] Khóa theo mã (mã đã chuẩn hóa chữ hoa), G2-22 dùng để không nhập trùng. / [EN] A course by its code (G2-22).
 * @req T
 */
export function findCourseByCode(db: CoursesDb, code: string) {
  return db.course.findUnique({ where: { code }, select: { id: true, archivedAt: true } });
}

/**
 * [VI] Xóa khóa học (hủy lô nhập; người gọi kiểm trước không lớp nào dùng). / [EN] Deletes a course (import undo).
 * @req T
 */
export async function deleteCourse(db: CoursesDb, id: string): Promise<void> {
  await db.course.deleteMany({ where: { id } });
}
