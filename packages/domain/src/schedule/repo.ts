/**
 * [VI] Truy cập DB của module schedule qua `ModuleDb<"schedule">`: chỉ bảng ClassSession. Chỉ file service gọi file này.
 *      Báo nghỉ, dời buổi có điều kiện trạng thái cũ (UPDATE … WHERE status = SCHEDULED) để hai người thao tác cùng lúc
 *      không chồng nhau.
 * [EN] DB access for the schedule module via `ModuleDb<"schedule">`: the ClassSession table only. Only service files
 *      call it. Cancelling and moving are guarded by the old status (UPDATE … WHERE status = SCHEDULED) so two people
 *      acting at once never overlap.
 * @req 3E
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type ScheduleDb = ModuleDb<"schedule">;

/** [VI] Các cột của một buổi mà module dùng. / [EN] The session columns the module uses. */
export const SESSION_SELECT = {
  id: true,
  classId: true,
  lessonNo: true,
  kind: true,
  status: true,
  startsAt: true,
  endsAt: true,
  teacherId: true,
  online: true,
  room: true,
  roomKey: true,
  movedFrom: true,
  makeupForId: true,
  cancelReason: true,
  cancelledAt: true,
  makeup: { select: { id: true, startsAt: true, status: true } },
} as const;

/** [VI] Một buổi đọc từ DB. / [EN] One session row. */
export type SessionRow = NonNullable<Awaited<ReturnType<typeof findSession>>>;

/** [VI] Bộ lọc buổi trong một khoảng giờ. / [EN] Filter for sessions within a time range. */
export interface RangeFilter {
  from: Date;
  to: Date;
  classIds?: readonly string[];
  teacherId?: string;
  roomKey?: string;
}

/**
 * [VI] Một buổi theo mã. / [EN] One session by id.
 * @req 3E
 */
export function findSession(db: ScheduleDb, id: string) {
  return db.classSession.findUnique({ where: { id }, select: SESSION_SELECT });
}

/**
 * [VI] Nhiều buổi theo mã, sắp theo giờ. / [EN] Several sessions by id, by start time.
 * @req 3F
 */
export function sessionsByIds(db: ScheduleDb, ids: readonly string[]) {
  return db.classSession.findMany({
    where: { id: { in: [...ids] } },
    select: SESSION_SELECT,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
}

/**
 * [VI] Các buổi chồng lên khoảng [from, to), theo bộ lọc, sắp theo giờ. / [EN] Sessions overlapping [from, to), by filter.
 * @req 3E
 */
export function sessionsInRange(db: ScheduleDb, filter: RangeFilter) {
  return db.classSession.findMany({
    where: {
      startsAt: { lt: filter.to },
      endsAt: { gt: filter.from },
      ...(filter.classIds ? { classId: { in: [...filter.classIds] } } : {}),
      ...(filter.teacherId ? { teacherId: filter.teacherId } : {}),
      ...(filter.roomKey ? { roomKey: filter.roomKey } : {}),
    },
    select: SESSION_SELECT,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
}

/**
 * [VI] Buổi còn diễn ra có thể trùng với các buổi đang xét: chồng khoảng giờ và cùng một trong các GV/phòng.
 * [EN] Live sessions that may clash with candidates: overlapping the time span and sharing one of the teachers/rooms.
 * @req 3E
 */
export function liveSessionsFor(
  db: ScheduleDb,
  input: { from: Date; to: Date; teacherIds: readonly string[]; roomKeys: readonly string[] },
) {
  const or = [
    ...(input.teacherIds.length > 0 ? [{ teacherId: { in: [...input.teacherIds] } }] : []),
    ...(input.roomKeys.length > 0 ? [{ roomKey: { in: [...input.roomKeys] } }] : []),
  ];
  if (or.length === 0) return Promise.resolve([]);
  return db.classSession.findMany({
    where: { status: "SCHEDULED", startsAt: { lt: input.to }, endsAt: { gt: input.from }, OR: or },
    select: {
      id: true,
      classId: true,
      startsAt: true,
      endsAt: true,
      teacherId: true,
      roomKey: true,
    },
  });
}

/**
 * [VI] Mọi buổi của một lớp, theo giờ. / [EN] Every session of a class, by time.
 * @req 3E
 */
export function sessionsOfClass(db: ScheduleDb, classId: string) {
  return db.classSession.findMany({
    where: { classId },
    select: SESSION_SELECT,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
}

/** [VI] Dữ liệu một buổi mới. / [EN] Data for a new session. */
export interface NewSession {
  classId: string;
  lessonNo: number;
  kind: "REGULAR" | "MAKEUP";
  startsAt: Date;
  endsAt: Date;
  teacherId: string | null;
  online: boolean;
  room: string | null;
  roomKey: string | null;
  makeupForId?: string;
  createdById: string | null;
}

/**
 * [VI] Thêm nhiều buổi. / [EN] Inserts sessions.
 * @req 3E
 */
export function insertSessions(db: ScheduleDb, rows: readonly NewSession[]) {
  if (rows.length === 0) return Promise.resolve({ count: 0 });
  return db.classSession.createMany({ data: [...rows] });
}

/**
 * [VI] Thêm một buổi, trả mã. / [EN] Inserts one session, returning its id.
 * @req 3E
 */
export function insertSession(db: ScheduleDb, row: NewSession) {
  return db.classSession.create({ data: row, select: { id: true } });
}

/**
 * [VI] Đổi giờ/GV/phòng của một buổi thường do sửa lịch lớp. / [EN] Updates a regular session after a class edit.
 * @req 3E
 */
export function updatePlannedSession(
  db: ScheduleDb,
  id: string,
  data: Pick<NewSession, "startsAt" | "endsAt" | "teacherId" | "online" | "room" | "roomKey">,
) {
  return db.classSession.update({ where: { id }, data, select: { id: true } });
}

/**
 * [VI] Xóa các buổi theo mã. / [EN] Deletes sessions by id.
 * @req 3E
 */
export function deleteSessions(db: ScheduleDb, ids: readonly string[]) {
  if (ids.length === 0) return Promise.resolve({ count: 0 });
  return db.classSession.deleteMany({ where: { id: { in: [...ids] } } });
}

/**
 * [VI] Xóa buổi của lớp bắt đầu từ `from` (không truyền thì xóa hết). / [EN] Deletes a class's sessions from `from` on.
 * @req 3E
 */
export function deleteClassSessions(db: ScheduleDb, classId: string, from?: Date) {
  return db.classSession.deleteMany({
    where: { classId, ...(from ? { startsAt: { gte: from } } : {}) },
  });
}

/**
 * [VI] Đổi GV cho các buổi còn diễn ra của lớp từ `from`. / [EN] Sets the teacher of the class's live sessions from `from`.
 * @req 3E
 */
export function setTeacherFrom(
  db: ScheduleDb,
  classId: string,
  teacherId: string | null,
  from: Date,
) {
  return db.classSession.updateMany({
    where: { classId, status: "SCHEDULED", startsAt: { gte: from } },
    data: { teacherId },
  });
}

/**
 * [VI] Báo nghỉ một buổi đang diễn ra; trả false nếu ai đó đã đổi nó trước.
 * [EN] Cancels a live session; false when someone changed it first.
 * @req 3E
 */
export async function cancelSession(
  db: ScheduleDb,
  id: string,
  data: { reason: string; at: Date; byId: string },
): Promise<boolean> {
  const { count } = await db.classSession.updateMany({
    where: { id, status: "SCHEDULED" },
    data: {
      status: "CANCELLED",
      cancelReason: data.reason,
      cancelledAt: data.at,
      cancelledById: data.byId,
    },
  });
  return count === 1;
}

/**
 * [VI] Dời một buổi đang diễn ra sang giờ khác; giữ giờ gốc đầu tiên ở movedFrom.
 * [EN] Moves a live session; keeps the very first original time in movedFrom.
 * @req 3E
 */
export async function moveSession(
  db: ScheduleDb,
  id: string,
  data: {
    startsAt: Date;
    endsAt: Date;
    room: string | null;
    roomKey: string | null;
    movedFrom: Date;
  },
): Promise<boolean> {
  const { count } = await db.classSession.updateMany({
    where: { id, status: "SCHEDULED" },
    data,
  });
  return count === 1;
}

// ───────────── Khách của buổi (G2-20) / Session guests (G2-20) ─────────────

/**
 * [VI] Thêm một HV ngồi học ké buổi (học bù). / [EN] Adds a student sitting in on a session (make-up).
 * @req R
 */
export function insertGuest(
  db: ScheduleDb,
  data: { sessionId: string; studentId: string; refId: string },
) {
  return db.sessionGuest.create({ data, select: { id: true } });
}

/**
 * [VI] Bỏ khách theo mã lượt học bù; trả số dòng xóa. / [EN] Removes a guest by booking id; returns rows deleted.
 * @req R
 */
export async function deleteGuest(db: ScheduleDb, refId: string): Promise<number> {
  return (await db.sessionGuest.deleteMany({ where: { refId } })).count;
}

/**
 * [VI] Khách của một buổi. / [EN] A session's guests.
 * @req R
 */
export function guestsOf(db: ScheduleDb, sessionId: string) {
  return db.sessionGuest.findMany({
    where: { sessionId },
    select: { studentId: true, refId: true },
  });
}

/**
 * [VI] Các buổi mà HV ngồi học ké. / [EN] Sessions a student sits in on.
 * @req R
 */
export function guestSessionsOf(db: ScheduleDb, studentId: string) {
  return db.sessionGuest.findMany({ where: { studentId }, select: { sessionId: true } });
}

/**
 * [VI] Đếm khách theo buổi. / [EN] Guest counts per session.
 * @req R
 */
export function guestCountsOf(db: ScheduleDb, sessionIds: readonly string[]) {
  if (sessionIds.length === 0) return Promise.resolve([]);
  return db.sessionGuest.groupBy({
    by: ["sessionId"],
    where: { sessionId: { in: [...sessionIds] } },
    _count: { _all: true },
  });
}
