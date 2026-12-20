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

/** [VI] Một lớp nhận đăng ký (G2B-05). / [EN] One class taking enrolments (G2B-05). */
export interface EnrolmentClassChoice extends LevelClassSuggestion {
  level: "HSK1" | "HSK2" | "HSK3" | "HSK4" | "HSK5" | "HSK6" | "CONVERSATION" | null;
  minStudents: number;
  enrolledCount: number;
}

/**
 * [VI] Lớp nhận đăng ký (đang tuyển/đang học, chưa kết thúc, tối đa 80), kể cả lớp đầy để đưa vào danh sách chờ.
 * [EN] Classes taking enrolments (recruiting/active, not over, at most 80), full ones included for the waiting list.
 * @req Q, 3D
 */
export async function enrolmentClassChoices(
  db: DbClient | TxClient,
  today: Date,
): Promise<EnrolmentClassChoice[]> {
  const rows = await repo.enrolmentClasses(db, today);
  return rows.map((row) => ({
    classId: row.id,
    name: row.name,
    courseName: row.course.name,
    level: row.course.level,
    status: row.status,
    tuitionVnd: row.tuitionVnd,
    seatsLeft: Math.max(0, row.maxStudents - row.enrolledCount),
    minStudents: row.minStudents,
    enrolledCount: row.enrolledCount,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    slots: row.slots,
  }));
}

/** [VI] Sĩ số một lớp. / [EN] One class's seats. */
export interface ClassSeatFacts {
  name: string;
  status: ClassStatusId;
  seatsLeft: number;
}

/**
 * [VI] Sĩ số nhiều lớp theo mã (G2B-05: danh sách chờ). / [EN] Seats of several classes by id (G2B-05: waiting list).
 * @req Q
 */
export async function classSeatsOf(
  db: DbClient | TxClient,
  ids: readonly string[],
): Promise<Map<string, ClassSeatFacts>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await repo.classSeats(db, unique);
  return new Map(
    rows.map((row) => [
      row.id,
      {
        name: row.name,
        status: row.status,
        seatsLeft: Math.max(0, row.maxStudents - row.enrolledCount),
      },
    ]),
  );
}
