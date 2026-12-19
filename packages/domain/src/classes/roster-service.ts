/**
 * [VI] Cổng của classes cho module tầng trên (G2-06, attendance): danh sách HV của lớp vào ngày học, tên lớp, lớp HV
 *      đang học, lớp GV đang phụ trách. Hàm nhận DB, không nhận phiên: module gọi tự kiểm quyền trước (ADR-0002).
 * [EN] The classes port for higher-tier modules (G2-06, attendance): a class's roster on a session day, class names,
 *      a student's classes, a teacher's classes. Functions take the DB, not a session: callers check permissions first
 *      (ADR-0002).
 * @req 3F, 3D
 * @see ADR-0002
 */
import type { DbClient } from "../kernel/runtime";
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
  db: DbClient,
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
  db: DbClient,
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
