/**
 * [VI] Cổng thành viên lớp theo tài khoản (G3-05, G3-09) cho friendships và chat: lớp còn chạy mà một tài khoản đang học
 *      hoặc đang dạy, và thành viên hiện tại (HV đang học, GV đang phụ trách) của các lớp. HV học bù ở lớp khác không phải
 *      thành viên lớp đó (mục 5), vì học bù không tạo lượt ghi danh. Hàm nhận DB, không nhận phiên: module gọi tự kiểm quyền.
 * [EN] Account-based class membership port (G3-05, G3-09) for friendships and chat: the live classes an account studies
 *      or teaches, and the current members (active students, current teachers) of classes. A makeup student is not a
 *      member of the other class (section 5) since makeups create no enrollment. Functions take the DB, not a session:
 *      callers check permissions themselves.
 * @req 4N, 5
 * @see ADR-0002
 */
import type { DbClient, TxClient } from "../kernel/runtime";
import { studentBriefs, studentIdOfUser } from "../students";
import { teacherBriefs, teacherIdOfUser } from "../teachers";
import * as repo from "./repo";

/** [VI] Một thành viên lớp. / [EN] One class member. */
export interface ClassMemberRef {
  classId: string;
  userId: string;
  role: "STUDENT" | "TEACHER";
}

/** [VI] Một lớp còn chạy. / [EN] One live class. */
export interface LiveClassRef {
  id: string;
  name: string;
}

/**
 * [VI] Lớp còn chạy (đang tuyển, đang học) mà tài khoản đang học hoặc đang dạy. Tài khoản không phải HV/GV thì rỗng.
 * [EN] The live (recruiting, active) classes the account studies or teaches. Empty for non-student/teacher accounts.
 * @req 4N, 5
 */
export async function liveClassesOfUser(
  db: DbClient | TxClient,
  userId: string,
): Promise<LiveClassRef[]> {
  const studentId = await studentIdOfUser(db, userId);
  const teacherId = await teacherIdOfUser(db, userId);
  const ids = new Set<string>();
  if (studentId) {
    for (const row of await repo.activeClassIdsOfStudent(db, studentId)) ids.add(row.classId);
  }
  if (teacherId) {
    for (const row of await repo.currentClassIdsOfTeacher(db, teacherId)) ids.add(row.classId);
  }
  const rows = await repo.liveClassIds(db, [...ids]);
  return rows.map((row) => ({ id: row.id, name: row.name }));
}

/**
 * [VI] Thành viên hiện tại của các lớp: HV có lượt ghi danh ACTIVE và có tài khoản, GV đang phụ trách.
 * [EN] Current members of the classes: students with an ACTIVE enrollment and an account, and current teachers.
 * @req 4N, 5
 */
export async function classMemberRefs(
  db: DbClient | TxClient,
  classIds: readonly string[],
): Promise<ClassMemberRef[]> {
  const wanted = [...new Set(classIds)];
  if (wanted.length === 0) return [];
  const enrollments = await repo.activeEnrollmentsOfClasses(db, wanted);
  const assignments = await repo.currentTeachersOfClasses(db, wanted);
  const students = await studentBriefs(
    db,
    enrollments.map((row) => row.studentId),
  );
  const teachers = await teacherBriefs(
    db,
    assignments.map((row) => row.teacherId),
  );
  const seen = new Set<string>();
  const out: ClassMemberRef[] = [];
  const push = (ref: ClassMemberRef) => {
    const key = `${ref.classId}:${ref.userId}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(ref);
  };
  for (const row of assignments) {
    const userId = teachers.get(row.teacherId)?.userId;
    if (userId) push({ classId: row.classId, userId, role: "TEACHER" });
  }
  for (const row of enrollments) {
    const userId = students.get(row.studentId)?.userId;
    if (userId) push({ classId: row.classId, userId, role: "STUDENT" });
  }
  return out;
}

/**
 * [VI] Mọi lớp còn chạy (đang tuyển, đang học), để chat tạo bù nhóm lớp còn thiếu (G3-09).
 * [EN] Every live (recruiting, active) class, so chat can create missing class groups (G3-09).
 * @req 5
 */
export async function allLiveClassRefs(db: DbClient | TxClient): Promise<LiveClassRef[]> {
  return (await repo.allLiveClasses(db)).map((row) => ({ id: row.id, name: row.name }));
}
