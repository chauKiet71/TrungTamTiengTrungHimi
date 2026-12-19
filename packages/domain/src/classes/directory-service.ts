/**
 * [VI] Bản thật của hai cổng lớp học cho module tầng dưới (G2-03): `StudentClassDirectory` (lịch sử lớp trên hồ sơ HV,
 *      điều kiện "GV đang dạy HV" ở G2-01) và `TeacherClassDirectory` (lớp trên hồ sơ GV, G2-02). students/teachers ở
 *      tầng 1 không được gọi classes, nên app nối hai cổng này vào deps của chúng.
 * [EN] Real implementations of the two class ports for lower-tier modules (G2-03): `StudentClassDirectory` (class
 *      history on student profiles, the "teacher teaches student" check from G2-01) and `TeacherClassDirectory`
 *      (classes on teacher profiles, G2-02). students/teachers sit in tier 1 and cannot call classes, so the app wires
 *      these ports into their deps.
 * @req 3B, 3C, 3D
 * @see ADR-0002
 */
import { courseBriefs } from "../courses";
import type { DbClient } from "../kernel/runtime";
import type { ClassHistoryEntry, StudentClassDirectory } from "../students";
import { teacherIdOfUser, type TeacherClassDirectory, type TeacherClassEntry } from "../teachers";
import * as repo from "./repo";
import { enrollmentState } from "./rules";

/**
 * [VI] Cổng lớp cho module students. / [EN] The class port for the students module.
 * @req 3B, 3D
 */
export function studentClassDirectory(db: DbClient): StudentClassDirectory {
  return {
    async historyOf(studentId: string): Promise<ClassHistoryEntry[]> {
      const rows = await repo.enrollmentsOfStudent(db, studentId);
      const courses = await courseBriefs(
        db,
        rows.map((row) => row.class.courseId),
      );
      return rows.map((row) => ({
        classId: row.classId,
        className: row.class.name,
        courseName: courses.get(row.class.courseId)?.name ?? null,
        joinedAt: row.joinedOn,
        leftAt: row.leftOn ?? (row.class.status === "ENDED" ? row.class.endedOn : null),
        state: enrollmentState(row, row.class.status),
      }));
    },
    async teacherTeaches(teacherUserId: string, studentId: string): Promise<boolean> {
      const teacherId = await teacherIdOfUser(db, teacherUserId);
      return teacherId ? repo.teacherTeachesStudent(db, teacherId, studentId) : false;
    },
  };
}

/**
 * [VI] Cổng lớp cho module teachers. / [EN] The class port for the teachers module.
 * @req 3C, 3D
 */
export function teacherClassDirectory(db: DbClient): TeacherClassDirectory {
  return {
    async classesOf(teacherId: string): Promise<TeacherClassEntry[]> {
      const rows = await repo.assignmentsOfTeacher(db, teacherId);
      const courses = await courseBriefs(
        db,
        rows.map((row) => row.class.courseId),
      );
      return rows.map((row) => ({
        classId: row.classId,
        className: row.class.name,
        courseName: courses.get(row.class.courseId)?.name ?? null,
        classStatus: row.class.status,
        studentCount: row.class.enrolledCount,
        assignedAt: row.assignedAt,
        unassignedAt: row.unassignedAt,
      }));
    },
  };
}
