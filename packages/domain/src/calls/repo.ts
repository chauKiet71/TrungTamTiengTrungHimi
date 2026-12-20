/**
 * [VI] Truy cập DB của module calls: phòng gọi theo buổi và nhật ký vào/ra. Chỉ service.ts gọi (ADR-0002).
 * [EN] DB access for the calls module: per-session call rooms and the join/leave log. Only service.ts calls it.
 * @req 4P, 3F
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";

/** [VI] DB mà module được dùng. / [EN] The DB slice this module may use. */
export type CallsDb = ModuleDb<"calls">;

const ROOM_SELECT = {
  id: true,
  sessionId: true,
  classId: true,
  roomName: true,
  status: true,
  opensAt: true,
  closesAt: true,
  openedById: true,
  openedAt: true,
  endedAt: true,
  endCause: true,
  screenShareUserIds: true,
} as const;

/** [VI] Một phòng đọc từ DB. / [EN] One room row. */
export type RoomRow = NonNullable<Awaited<ReturnType<typeof findRoomBySession>>>;

/** [VI] Phòng của một buổi. / [EN] A session's room. */
export function findRoomBySession(db: CallsDb, sessionId: string) {
  return db.callRoom.findUnique({ where: { sessionId }, select: ROOM_SELECT });
}

/** [VI] Phòng theo tên LiveKit. / [EN] A room by LiveKit name. */
export function findRoomByName(db: CallsDb, roomName: string) {
  return db.callRoom.findUnique({ where: { roomName }, select: ROOM_SELECT });
}

/** [VI] Phòng của nhiều buổi. / [EN] Rooms of several sessions. */
export function roomsBySessions(db: CallsDb, sessionIds: readonly string[]) {
  return db.callRoom.findMany({
    where: { sessionId: { in: [...sessionIds] } },
    select: ROOM_SELECT,
  });
}

/** [VI] Số phòng đang mở của buổi khác. / [EN] Open rooms of other sessions. */
export function countOtherOpenRooms(db: CallsDb, now: Date, sessionId: string): Promise<number> {
  return db.callRoom.count({
    where: { status: "OPEN", closesAt: { gt: now }, sessionId: { not: sessionId } },
  });
}

/** [VI] Dữ liệu mở phòng. / [EN] Data for opening a room. */
export interface OpenRoomData {
  sessionId: string;
  classId: string;
  roomName: string;
  opensAt: Date;
  closesAt: Date;
  openedById: string;
  openedAt: Date;
}

/** [VI] Tạo phòng mới. / [EN] Creates a room. */
export function createRoom(db: CallsDb, data: OpenRoomData) {
  return db.callRoom.create({ data, select: ROOM_SELECT });
}

/** [VI] Mở lại phòng đã đóng (khung giờ tính lại theo buổi). / [EN] Reopens a closed room (window recomputed). */
export function reopenRoom(db: CallsDb, id: string, data: OpenRoomData) {
  return db.callRoom.update({
    where: { id },
    data: {
      status: "OPEN",
      opensAt: data.opensAt,
      closesAt: data.closesAt,
      openedById: data.openedById,
      openedAt: data.openedAt,
      endedAt: null,
      endedById: null,
      endCause: null,
    },
    select: ROOM_SELECT,
  });
}

/** [VI] Đóng phòng nếu còn mở; trả true khi lần gọi này đóng. / [EN] Closes an open room; true when this call closed it. */
export async function closeRoom(
  db: CallsDb,
  id: string,
  data: { endedAt: Date; endedById: string | null; cause: "MANUAL" | "EXPIRED" | "EMPTY" },
): Promise<boolean> {
  const result = await db.callRoom.updateMany({
    where: { id, status: "OPEN" },
    data: {
      status: "ENDED",
      endedAt: data.endedAt,
      endedById: data.endedById,
      endCause: data.cause,
    },
  });
  return result.count === 1;
}

/** [VI] Phòng còn mở mà đã hết khung giờ. / [EN] Open rooms past their window. */
export function expiredRooms(db: CallsDb, now: Date) {
  return db.callRoom.findMany({
    where: { status: "OPEN", closesAt: { lte: now } },
    select: ROOM_SELECT,
    take: 50,
  });
}

/** [VI] Đặt danh sách HV được chia sẻ màn hình. / [EN] Sets the screen-share list. */
export function setScreenShareUsers(db: CallsDb, id: string, userIds: readonly string[]) {
  return db.callRoom.update({
    where: { id },
    data: { screenShareUserIds: { set: [...userIds] } },
    select: ROOM_SELECT,
  });
}

/**
 * [VI] Ghi một dòng nhật ký; trùng mã webhook thì bỏ qua (không làm hỏng transaction), trả false.
 * [EN] Logs one line; a duplicate webhook id is skipped (without aborting the transaction) and returns false.
 */
export async function insertLog(
  db: CallsDb,
  data: { roomId: string; userId: string; event: "JOINED" | "LEFT"; at: Date; webhookId: string },
): Promise<boolean> {
  const result = await db.callParticipantLog.createMany({ data: [data], skipDuplicates: true });
  return result.count === 1;
}

/**
 * [VI] Nhật ký của một phòng, theo giờ. LiveKit chỉ ghi giờ tới giây nên sự kiện cùng giây xếp theo thứ tự nhận.
 * [EN] A room's log, by time. LiveKit stamps whole seconds, so same-second events keep their arrival order.
 */
export function logsOf(db: CallsDb, roomId: string) {
  return db.callParticipantLog.findMany({
    where: { roomId },
    orderBy: [{ at: "asc" }, { createdAt: "asc" }],
    select: { userId: true, event: true, at: true },
  });
}
