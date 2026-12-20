/**
 * [VI] Gợi ý lớp cho test xếp lớp (mục Q, G2B-03): lớp "Đang tuyển" hoặc "Đang học", chưa kết thúc, còn chỗ, có khóa
 *      đúng trình độ đề xuất, kèm lịch tuần để Giáo vụ đối chiếu với khung giờ lead mong muốn. Lớp đang tuyển lên trước,
 *      rồi lớp khai giảng sớm hơn. Module leads gọi qua index; quyền xem đã kiểm ở leads.
 * [EN] Class suggestions for placement tests (section Q, G2B-03): "recruiting" or "active" classes, not yet over, with
 *      seats, whose course has the recommended level, with their weekly slots so staff can match the lead's preferred
 *      times. Recruiting classes come first, then earlier starts. The leads module calls it via the index; it checks
 *      permissions itself.
 * @req Q, 3D
 */
import type { DbClient, TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import type { ClassStatusId } from "./rules";

/** [VI] Một lớp gợi ý. / [EN] One suggested class. */
export interface LevelClassSuggestion {
  classId: string;
  name: string;
  courseName: string;
  status: ClassStatusId;
  tuitionVnd: number;
  seatsLeft: number;
  startsOn: Date;
  endsOn: Date;
  slots: { weekday: number; startMinute: number; durationMinutes: number }[];
}

/**
 * [VI] Lớp đang mở còn chỗ theo trình độ (tối đa 20), `today` là ngày VN hôm nay (UTC nửa đêm).
 * [EN] Open classes with seats for a level (at most 20); `today` is today's Vietnam date (UTC midnight).
 * @req Q
 */
export async function classesForLevel(
  db: DbClient | TxClient,
  level: "HSK1" | "HSK2" | "HSK3" | "HSK4" | "HSK5" | "HSK6" | "CONVERSATION",
  today: Date,
): Promise<LevelClassSuggestion[]> {
  const rows = await repo.openClassesForLevel(db, level, today);
  return rows.map((row) => ({
    classId: row.id,
    name: row.name,
    courseName: row.course.name,
    status: row.status,
    tuitionVnd: row.tuitionVnd,
    seatsLeft: Math.max(0, row.maxStudents - row.enrolledCount),
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    slots: row.slots,
  }));
}
