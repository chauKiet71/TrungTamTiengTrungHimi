/**
 * [VI] Cổng của classes cho module tầng trên (G2-06, attendance): danh sách HV của lớp vào ngày học, tên lớp, lớp HV
 *      đang học, lớp GV đang phụ trách. Hàm nhận DB, không nhận phiên: module gọi tự kiểm quyền trước (ADR-0002).
 * [EN] The classes port for higher-tier modules (G2-06, attendance): a class's roster on a session day, class names,
 *      a student's classes, a teacher's classes. Functions take the DB, not a session: callers check permissions first
 *      (ADR-0002).
 * [VI] G2-08: thêm `classAccessFacts` (trạng thái, ngày kết thúc) cho module materials.
 * [EN] G2-08: adds `classAccessFacts` (status, end day) for the materials module.
 * @req 3F, 3D, 3H
 * @see ADR-0002
 */
import type { DbClient, TxClient } from "../kernel/runtime";
import * as repo from "./repo";

/** [VI] Một HV trong danh sách điểm danh. / [EN] One student on an attendance roster. */
export interface RosterMember {
  enrollmentId: string;
  studentId: string;
}

/**
 * [VI] HV của lớp vào ngày `day` (ngày theo giờ VN, dạng Date 00:00 UTC): đã vào lớp từ ngày đó trở về trước, chưa rời.
 * [EN] The class's students on `day` (a Vietnam calendar day as a 00:00 UTC Date): joined by then, not yet left.
 * @req 3F
 */
export async function sessionRoster(
  db: DbClient | TxClient,
  classId: string,
  day: Date,
): Promise<RosterMember[]> {
  const rows = await repo.enrollmentsOn(db, classId, day);
  // [VI] Một HV có thể vào lại lớp sau khi rời: chỉ giữ một dòng. / [EN] A student may rejoin: keep one row.
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (seen.has(row.studentId)) return [];
    seen.add(row.studentId);
    return [{ enrollmentId: row.id, studentId: row.studentId }];
  });
}

/**
 * [VI] Tên của nhiều lớp theo mã. / [EN] Names of several classes by id.
 * @req 3F
 */
export async function classNamesById(
  db: DbClient | TxClient,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const rows = await repo.classNames(db, [...new Set(ids)]);
  return new Map(rows.map((row) => [row.id, row.name]));
}

/**
 * [VI] Lớp HV đang học. / [EN] Classes the student currently attends.
 * @req 3F
 */
export async function classIdsOfStudent(db: DbClient, studentId: string): Promise<string[]> {
  return (await repo.activeClassIdsOfStudent(db, studentId)).map((row) => row.classId);
}

/**
 * [VI] Lớp GV đang phụ trách. / [EN] Classes the teacher currently teaches.
 * @req 3F
 */
export async function classIdsOfTeacher(db: DbClient, teacherId: string): Promise<string[]> {
  return (await repo.currentClassIdsOfTeacher(db, teacherId)).map((row) => row.classId);
}

/** [VI] Thông tin lớp để xét quyền xem tài liệu. / [EN] Class facts for material access. */
export interface ClassAccessFacts {
  id: string;
  name: string;
  courseName: string | null;
  status: "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED";
  /** [VI] Ngày kết thúc thật (lớp đã kết thúc). / [EN] Actual end day (ended classes). */
  endedOn: Date | null;
  /** [VI] G2-20: khóa học, sĩ số tối đa và hiện tại (tính chỗ học bù). / [EN] G2-20: course, capacity, head count. */
  courseId: string;
  maxStudents: number;
  enrolledCount: number;
}

/**
 * [VI] Trạng thái và ngày kết thúc của nhiều lớp, theo mã (lớp không có thì không có trong Map).
 * [EN] Status and end day of several classes by id (missing classes are absent from the map).
 * @req 3H, 5
 */
export async function classAccessFacts(
  db: DbClient | TxClient,
  ids: readonly string[],
): Promise<Map<string, ClassAccessFacts>> {
  const rows = await repo.classAccessRows(db, [...new Set(ids)]);
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        courseName: row.course.name,
        status: row.status,
        endedOn: row.endedOn,
        courseId: row.courseId,
        maxStudents: row.maxStudents,
        enrolledCount: row.enrolledCount,
      },
    ]),
  );
}
