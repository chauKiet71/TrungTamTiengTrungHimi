/**
 * [VI] Truy cập DB của module attendance qua `ModuleDb<"attendance">`: bảng AttendanceRecord và AttendanceSheet. Chỉ
 *      file service gọi file này. Lưu điểm danh và xác nhận đều có điều kiện "chưa xác nhận" (UPDATE … WHERE confirmedAt
 *      IS NULL), nên GV lưu cùng lúc Giáo vụ xác nhận thì chỉ một bên thắng, không bao giờ sửa được buổi đã xác nhận.
 * [EN] DB access for the attendance module via `ModuleDb<"attendance">`: AttendanceRecord and AttendanceSheet. Only
 *      service files call it. Saving and confirming are both guarded by "not confirmed" (UPDATE … WHERE confirmedAt IS
 *      NULL), so a teacher saving while staff confirm has one winner and a confirmed sheet never changes.
 * @req 3F
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type { AttendanceStatusId, Mark } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type AttendanceDb = ModuleDb<"attendance">;

const SHEET_SELECT = {
  sessionId: true,
  takenById: true,
  takenAt: true,
  savedAt: true,
  teacherId: true,
  confirmedAt: true,
  confirmedById: true,
} as const;

/** [VI] Một phiếu điểm danh. / [EN] One attendance sheet. */
export type SheetRow = NonNullable<Awaited<ReturnType<typeof findSheet>>>;

/**
 * [VI] Phiếu điểm danh của một buổi. / [EN] A session's attendance sheet.
 * @req 3F
 */
export function findSheet(db: AttendanceDb, sessionId: string) {
  return db.attendanceSheet.findUnique({ where: { sessionId }, select: SHEET_SELECT });
}

/**
 * [VI] Phiếu điểm danh của nhiều buổi. / [EN] Sheets of several sessions.
 * @req 3F
 */
export function sheetsOf(db: AttendanceDb, sessionIds: readonly string[]) {
  if (sessionIds.length === 0) return Promise.resolve([]);
  return db.attendanceSheet.findMany({
    where: { sessionId: { in: [...sessionIds] } },
    select: SHEET_SELECT,
  });
}

/**
 * [VI] Phiếu đã xác nhận từ `since`, mới nhất trước. / [EN] Sheets confirmed since `since`, newest first.
 * @req 3F
 */
export function confirmedSince(db: AttendanceDb, since: Date, take: number) {
  return db.attendanceSheet.findMany({
    where: { confirmedAt: { gte: since } },
    select: SHEET_SELECT,
    orderBy: [{ confirmedAt: "desc" }, { sessionId: "asc" }],
    take,
  });
}

/**
 * [VI] Điểm danh của một buổi. / [EN] A session's marks.
 * @req 3F
 */
export function recordsOf(db: AttendanceDb, sessionId: string) {
  return db.attendanceRecord.findMany({
    where: { sessionId },
    select: { studentId: true, status: true, recordedAt: true },
  });
}

/**
 * [VI] Điểm danh của nhiều buổi (chỉ mã buổi, mã HV, trạng thái). / [EN] Marks of several sessions.
 * @req 3F
 */
export function recordsOfSessions(db: AttendanceDb, sessionIds: readonly string[]) {
  if (sessionIds.length === 0) return Promise.resolve([]);
  return db.attendanceRecord.findMany({
    where: { sessionId: { in: [...sessionIds] } },
    select: { sessionId: true, studentId: true, status: true },
  });
}

/**
 * [VI] Điểm danh của một HV (có thể giới hạn trong các buổi cho trước). / [EN] A student's marks (optionally within
 *      the given sessions).
 * @req 3F
 */
export function recordsOfStudent(
  db: AttendanceDb,
  studentId: string,
  sessionIds?: readonly string[],
) {
  return db.attendanceRecord.findMany({
    where: { studentId, ...(sessionIds ? { sessionId: { in: [...sessionIds] } } : {}) },
    select: { sessionId: true, status: true },
  });
}

/**
 * [VI] Ghi lần lưu mới vào phiếu chưa xác nhận; trả false khi phiếu chưa có hoặc đã xác nhận.
 * [EN] Records a new save on an unconfirmed sheet; false when there is no sheet or it is confirmed.
 * @req 3F
 */
export async function touchSheet(
  db: AttendanceDb,
  sessionId: string,
  input: { at: Date; byId: string },
): Promise<boolean> {
  const { count } = await db.attendanceSheet.updateMany({
    where: { sessionId, confirmedAt: null },
    data: { savedAt: input.at, savedById: input.byId },
  });
  return count === 1;
}

/**
 * [VI] Tạo phiếu khi GV điểm danh lần đầu. / [EN] Creates the sheet on the first attendance.
 * @req 3F
 */
export function insertSheet(
  db: AttendanceDb,
  input: { sessionId: string; at: Date; byId: string },
) {
  return db.attendanceSheet.create({
    data: {
      sessionId: input.sessionId,
      takenAt: input.at,
      takenById: input.byId,
      savedAt: input.at,
      savedById: input.byId,
    },
    select: { sessionId: true },
  });
}

/**
 * [VI] Ghi điểm danh của từng HV (dòng cũ thì sửa, chỉ đổi giờ ghi khi trạng thái đổi).
 * [EN] Writes each student's mark (updates existing rows; the recorded time changes only with the mark).
 * @req 3F
 */
export async function writeMarks(
  db: AttendanceDb,
  input: {
    sessionId: string;
    marks: readonly Mark[];
    previous: ReadonlyMap<string, AttendanceStatusId>;
    at: Date;
    byId: string;
  },
): Promise<number> {
  let changed = 0;
  for (const mark of input.marks) {
    const before = input.previous.get(mark.studentId);
    if (before === mark.status) continue;
    changed += 1;
    if (before === undefined) {
      await db.attendanceRecord.create({
        data: {
          sessionId: input.sessionId,
          studentId: mark.studentId,
          status: mark.status,
          recordedAt: input.at,
          recordedById: input.byId,
        },
        select: { id: true },
      });
    } else {
      await db.attendanceRecord.update({
        where: { sessionId_studentId: { sessionId: input.sessionId, studentId: mark.studentId } },
        data: { status: mark.status, recordedAt: input.at, recordedById: input.byId },
        select: { id: true },
      });
    }
  }
  return changed;
}

/**
 * [VI] Xác nhận phiếu chưa xác nhận, chép GV của buổi; trả false khi đã có người xác nhận trước.
 * [EN] Confirms an unconfirmed sheet, copying the session's teacher; false when someone confirmed it first.
 * @req 3F, 3J
 */
export async function confirmSheet(
  db: AttendanceDb,
  sessionId: string,
  input: { at: Date; byId: string; teacherId: string | null },
): Promise<boolean> {
  const { count } = await db.attendanceSheet.updateMany({
    where: { sessionId, confirmedAt: null },
    data: { confirmedAt: input.at, confirmedById: input.byId, teacherId: input.teacherId },
  });
  return count === 1;
}

/**
 * [VI] Bỏ xác nhận phiếu đã xác nhận (để GV sửa điểm danh). / [EN] Unconfirms a confirmed sheet (so the teacher can fix
 *      attendance).
 * @req 3F
 */
export async function unconfirmSheet(db: AttendanceDb, sessionId: string): Promise<boolean> {
  const { count } = await db.attendanceSheet.updateMany({
    where: { sessionId, confirmedAt: { not: null } },
    data: { confirmedAt: null, confirmedById: null, teacherId: null },
  });
  return count === 1;
}

/**
 * [VI] Các lượt vắng (theo trạng thái) ghi từ một mốc, cho hàng chờ học bù (G2-20).
 * [EN] Absences (by status) recorded since a moment, for the make-up queue (G2-20).
 * @req R
 */
export function absencesSince(
  db: AttendanceDb,
  input: { since: Date; statuses: readonly AttendanceStatusId[]; studentId?: string },
) {
  return db.attendanceRecord.findMany({
    where: {
      status: { in: [...input.statuses] },
      recordedAt: { gte: input.since },
      ...(input.studentId ? { studentId: input.studentId } : {}),
    },
    select: { sessionId: true, studentId: true, status: true },
    orderBy: { recordedAt: "asc" },
    take: 500,
  });
}

/**
 * [VI] Số dòng điểm danh của một HV trong các buổi của một lớp (hủy lô nhập kiểm tra đã học chưa).
 * [EN] Counts a student's attendance rows across a class's sessions (import undo checks this).
 * @req 3F
 */
export function countStudentAttendanceInClass(
  db: AttendanceDb,
  studentId: string,
  classId: string,
) {
  return db.attendanceRecord.count({ where: { studentId, session: { classId } } });
}
