/**
 * [VI] Cổng "khách của buổi" (mục R, G2-20): HV ngoài lớp ngồi học một buổi (học bù). academic thêm/bỏ khách trong
 *      transaction của nó; classes đọc để hiện buổi bù trong lịch HV và cho HV mở trang buổi; attendance đọc để đưa HV
 *      học bù vào danh sách điểm danh lớp kia. Hàm nhận DB, không kiểm quyền: module gọi đã kiểm.
 * [EN] The "session guest" port (section R, G2-20): a student from outside the class sitting in on one session
 *      (make-up). academic adds/removes guests inside its own transaction; classes reads them to show make-ups in the
 *      student's timetable and let the student open the session; attendance reads them to put make-up students on the
 *      other class's sheet. Functions take the DB and check no permission: callers already did.
 * @req R, 3E, 3F
 * @see ADR-0002
 */
import type { DbClient, TxClient } from "../kernel/runtime";
import * as repo from "./repo";

/** [VI] Một khách của buổi. / [EN] One session guest. */
export interface SessionGuestRow {
  studentId: string;
  /** [VI] Mã lượt học bù. / [EN] The make-up booking id. */
  refId: string;
}

/**
 * [VI] Thêm HV học bù vào buổi (gọi trong transaction của academic). / [EN] Adds a make-up student to a session.
 * @req R
 */
export async function addSessionGuest(
  tx: TxClient,
  input: { sessionId: string; studentId: string; refId: string },
): Promise<void> {
  await repo.insertGuest(tx, input);
}

/**
 * [VI] Bỏ HV học bù khỏi buổi theo mã lượt bù. / [EN] Removes a make-up student by booking id.
 * @req R
 */
export async function removeSessionGuest(tx: TxClient, refId: string): Promise<boolean> {
  return (await repo.deleteGuest(tx, refId)) > 0;
}

/**
 * [VI] Khách của một buổi. / [EN] A session's guests.
 * @req R, 3F
 */
export function sessionGuests(
  db: DbClient | TxClient,
  sessionId: string,
): Promise<SessionGuestRow[]> {
  return repo.guestsOf(db, sessionId);
}

/**
 * [VI] Mã các buổi HV ngồi học ké. / [EN] Ids of sessions the student sits in on.
 * @req R, 3E
 */
export async function guestSessionIdsOf(db: DbClient, studentId: string): Promise<string[]> {
  return (await repo.guestSessionsOf(db, studentId)).map((row) => row.sessionId);
}

/**
 * [VI] Số khách theo buổi (tính chỗ còn trống). / [EN] Guest counts per session (for free seats).
 * @req R
 */
export async function guestCounts(
  db: DbClient | TxClient,
  sessionIds: readonly string[],
): Promise<Map<string, number>> {
  const rows = await repo.guestCountsOf(db, [...new Set(sessionIds)]);
  return new Map(rows.map((row) => [row.sessionId, row._count._all]));
}
