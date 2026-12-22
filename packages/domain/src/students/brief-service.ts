/**
 * [VI] Hồ sơ tối thiểu của HV cho module tầng trên (G2-03: classes hiện danh sách lớp, hộp thêm HV). Chỉ họ tên, mã,
 *      trạng thái, trình độ và tài khoản; không bao giờ có liên lạc hay phụ huynh. Hàm nhận DB, không nhận phiên: module
 *      gọi tự kiểm quyền (`class.manage`/`class.view`) trước.
 * [EN] Minimal student data for higher-tier modules (G2-03: classes shows rosters and the add-student box). Only name,
 *      code, status, level and account; never contacts or guardians. Functions take the DB, not a session: the calling
 *      module checks permissions (`class.manage`/`class.view`) first.
 * @req 3B, 3D, 7
 * @see ADR-0002
 */
import { toSearchText } from "@ttt/shared";
import { STUDENT_STATUSES, type ChineseLevelId, type StudentStatusId } from "./profile-rules";
import * as repo from "./repo";

/** [VI] HV tối thiểu. / [EN] A minimal student. */
export interface StudentBrief {
  id: string;
  code: string;
  fullName: string;
  status: StudentStatusId;
  level: ChineseLevelId | null;
  userId: string | null;
}

/**
 * [VI] Nhiều HV theo id (HV đã ẩn danh hóa không có trong kết quả).
 * [EN] Several students by id (anonymised students are left out).
 * @req 3B, 3D
 */
export async function studentBriefs(
  db: repo.StudentsDb,
  ids: readonly string[],
): Promise<Map<string, StudentBrief>> {
  if (ids.length === 0) return new Map();
  const rows = await repo.findStudentBriefs(db, [...new Set(ids)]);
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * [VI] Họ tên phụ huynh đầu tiên của HV, null khi không có (G2B-07: hóa đơn ghi người mua là phụ huynh).
 * [EN] The student's first guardian name, null when none (G2B-07: invoices made out to the guardian).
 * @req U
 */
export async function firstGuardianName(
  db: repo.StudentsDb,
  studentId: string,
): Promise<string | null> {
  return (await repo.findFirstGuardian(db, studentId))?.fullName ?? null;
}

/**
 * [VI] Tìm HV theo tên (không dấu) hoặc mã, tối đa `take` người. Dưới 2 ký tự thì không tìm.
 * [EN] Finds students by name (accent-free) or code, at most `take`. Fewer than 2 characters finds nothing.
 * @req 3D
 */
export async function searchStudentBriefs(
  db: repo.StudentsDb,
  text: string,
  take = 8,
): Promise<StudentBrief[]> {
  const search = toSearchText(text.slice(0, 64));
  if (search.length < 2) return [];
  return repo.searchStudentBriefs(db, search, take);
}

/**
 * [VI] Hồ sơ HV của một tài khoản (HV xem "lớp của tôi"). / [EN] The student record of an account ("my classes").
 * @req 3D
 */
export async function studentIdOfUser(db: repo.StudentsDb, userId: string): Promise<string | null> {
  return (await repo.findStudentByUser(db, userId))?.id ?? null;
}

/**
 * [VI] Ngày sinh của HV theo mã tài khoản (G3-05): GV không kết bạn, chat 1-1 với HV dưới ngưỡng tuổi. Tài khoản không
 *      phải HV thì không có trong Map.
 * [EN] Students' birth dates by account id (G3-05): teachers may not befriend or chat 1-1 with students under the age
 *      threshold. Accounts that are not students are absent from the map.
 * @req 4N
 */
export async function birthDatesOfUsers(
  db: repo.StudentsDb,
  userIds: readonly string[],
): Promise<Map<string, Date>> {
  if (userIds.length === 0) return new Map();
  const rows = await repo.findBirthDatesByUsers(db, [...new Set(userIds)]);
  return new Map(
    rows.flatMap((row) => (row.userId ? [[row.userId, row.dateOfBirth] as const] : [])),
  );
}

/**
 * [VI] Số HV theo trạng thái (không tính hồ sơ đã ẩn danh) cho báo cáo (3L, G6-03). Hàm nhận DB, không nhận phiên: module
 *      gọi tự kiểm quyền trước.
 * [EN] Student count per status (anonymised profiles excluded) for reports (3L, G6-03). Takes the DB, not a session:
 *      callers check permissions first.
 * @req 3L
 */
export async function studentHeadcount(
  db: repo.StudentsDb,
): Promise<Record<StudentStatusId, number>> {
  const counts = Object.fromEntries(STUDENT_STATUSES.map((id) => [id, 0])) as Record<
    StudentStatusId,
    number
  >;
  for (const group of await repo.countStudentsByStatus(db)) {
    counts[group.status] = group._count._all;
  }
  return counts;
}
