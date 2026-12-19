/**
 * [VI] Truy cập DB của module holidays qua `ModuleDb<"holidays">`: bảng Holiday, mỗi ngày nghỉ một dòng (ngày là
 *      unique nên thêm trùng ngày bị DB chặn). Chỉ file service gọi file này.
 * [EN] DB access for the holidays module via `ModuleDb<"holidays">`: the Holiday table, one row per day off (the day is
 *      unique, so the DB blocks duplicates). Only service files call it.
 * @req S
 * @see ADR-0002
 */
import type { ModuleDb, TxClient } from "../kernel/runtime";
import type { HolidayKindId } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type HolidaysDb = ModuleDb<"holidays">;

const HOLIDAY_SELECT = {
  id: true,
  day: true,
  name: true,
  kind: true,
  createdById: true,
  createdAt: true,
} as const;

/**
 * [VI] Ngày nghỉ trong khoảng [from, to] (Date 00:00 UTC), theo ngày. / [EN] Days off within [from, to], by day.
 * @req S
 */
export function holidaysBetween(db: HolidaysDb | TxClient, from: Date, to: Date) {
  return db.holiday.findMany({
    where: { day: { gte: from, lte: to } },
    select: HOLIDAY_SELECT,
    orderBy: { day: "asc" },
  });
}

/**
 * [VI] Một ngày nghỉ theo mã. / [EN] One day off by id.
 * @req S
 */
export function findHoliday(db: HolidaysDb, id: string) {
  return db.holiday.findUnique({ where: { id }, select: HOLIDAY_SELECT });
}

/**
 * [VI] Thêm một ngày nghỉ; trùng ngày thì Prisma ném lỗi unique. / [EN] Inserts a day off; a duplicate day throws.
 * @req S
 */
export function insertHoliday(
  db: HolidaysDb,
  data: { day: Date; name: string; kind: HolidayKindId; createdById: string },
) {
  return db.holiday.create({ data, select: { id: true } });
}

/**
 * [VI] Xóa một ngày nghỉ; trả số dòng đã xóa. / [EN] Deletes a day off; returns rows deleted.
 * @req S
 */
export async function deleteHoliday(db: HolidaysDb, id: string): Promise<number> {
  const { count } = await db.holiday.deleteMany({ where: { id } });
  return count;
}
