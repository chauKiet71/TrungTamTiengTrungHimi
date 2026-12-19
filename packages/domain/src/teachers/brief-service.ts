/**
 * [VI] Hồ sơ tối thiểu của GV cho module tầng trên (G2-03: classes gán GV, hiện GV của lớp). Chỉ họ tên, chuyên môn,
 *      trạng thái và tài khoản; không bao giờ có lương hay liên lạc. Hàm nhận DB: module gọi tự kiểm quyền trước.
 * [EN] Minimal teacher data for higher-tier modules (G2-03: classes assigns teachers and shows them). Only name,
 *      specialisation, status and account; never pay or contacts. Functions take the DB: the caller checks
 *      permissions first.
 * @req 3C, 3D, 7
 * @see ADR-0002
 */
import * as repo from "./repo";
import type { TeacherStatusId } from "./rules";

/** [VI] GV tối thiểu. / [EN] A minimal teacher. */
export interface TeacherBrief {
  id: string;
  userId: string;
  fullName: string;
  status: TeacherStatusId;
  specialization: string | null;
}

/**
 * [VI] Nhiều GV theo id. / [EN] Several teachers by id.
 * @req 3D
 */
export async function teacherBriefs(
  db: repo.TeachersDb,
  ids: readonly string[],
): Promise<Map<string, TeacherBrief>> {
  if (ids.length === 0) return new Map();
  const rows = await repo.findTeacherBriefs(db, [...new Set(ids)]);
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * [VI] Mọi GV đang dạy, để chọn khi gán lớp. / [EN] Every active teacher, to pick when assigning a class.
 * @req 3D
 */
export function activeTeacherBriefs(db: repo.TeachersDb): Promise<TeacherBrief[]> {
  return repo.listActiveTeacherBriefs(db);
}

/**
 * [VI] Hồ sơ GV của một tài khoản (GV xem "lớp của tôi"). / [EN] The teacher profile of an account ("my classes").
 * @req 3D
 */
export async function teacherIdOfUser(db: repo.TeachersDb, userId: string): Promise<string | null> {
  return (await repo.findTeacherByUser(db, userId))?.id ?? null;
}
