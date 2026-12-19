/**
 * [VI] Truy cập DB của module academic qua `ModuleDb<"academic">`: bảng AcademicPolicy (một dòng, id = 1) và
 *      MakeupBooking. Mỗi buổi vắng chỉ một lượt bù đang hiệu lực (khóa riêng phần trong DB), hủy bằng UPDATE có điều
 *      kiện `status = SCHEDULED` nên hai người hủy cùng lúc chỉ một người thắng. Chỉ file service/consumer gọi file này.
 * [EN] DB access for the academic module via `ModuleDb<"academic">`: AcademicPolicy (one row, id = 1) and
 *      MakeupBooking. Each absence has at most one live booking (a partial unique index); cancelling is a conditional
 *      UPDATE on `status = SCHEDULED`, so concurrent cancels have one winner. Only service/consumer files call it.
 * @req R
 * @see ADR-0002
 */
import type { ModuleDb, TxClient } from "../kernel/runtime";
import type { AcademicPolicyData } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type AcademicDb = ModuleDb<"academic">;

/**
 * [VI] Quy định đã lưu (null khi Chủ TT chưa cài). / [EN] The stored policy (null until the owner sets it).
 * @req R
 */
export function findPolicy(db: AcademicDb | TxClient) {
  return db.academicPolicy.findUnique({
    where: { id: 1 },
    select: {
      makeupMaxPerCourse: true,
      makeupForUnexcused: true,
      reservationMaxMonths: true,
      cancellationFeePercent: true,
      reservationExpiry: true,
      updatedById: true,
      updatedAt: true,
    },
  });
}

/**
 * [VI] Lưu quy định (tạo dòng duy nhất nếu chưa có). / [EN] Saves the policy (creates the single row if missing).
 * @req R
 */
export function savePolicy(db: TxClient, data: AcademicPolicyData, byId: string) {
  return db.academicPolicy.upsert({
    where: { id: 1 },
    create: { id: 1, ...data, updatedById: byId },
    update: { ...data, updatedById: byId },
    select: { updatedAt: true },
  });
}

const BOOKING_SELECT = {
  id: true,
  studentId: true,
  absentSessionId: true,
  targetSessionId: true,
  status: true,
  needsReview: true,
  createdAt: true,
} as const;

/** [VI] Một lượt bù đã đọc. / [EN] One booking as read. */
export type BookingRow = NonNullable<Awaited<ReturnType<typeof findBooking>>>;

/**
 * [VI] Một lượt bù theo mã. / [EN] One booking by id.
 * @req R
 */
export function findBooking(db: AcademicDb | TxClient, id: string) {
  return db.makeupBooking.findUnique({ where: { id }, select: BOOKING_SELECT });
}

/**
 * [VI] Các lượt bù còn hiệu lực của nhiều HV. / [EN] Live bookings of several students.
 * @req R
 */
export function liveBookingsOfStudents(db: AcademicDb | TxClient, studentIds: readonly string[]) {
  if (studentIds.length === 0) return Promise.resolve([]);
  return db.makeupBooking.findMany({
    where: { studentId: { in: [...new Set(studentIds)] }, status: "SCHEDULED" },
    select: BOOKING_SELECT,
  });
}

/**
 * [VI] Các lượt bù còn hiệu lực, mới tạo trước (hàng chờ của Giáo vụ). / [EN] Live bookings, newest first (staff queue).
 * @req R
 */
export function liveBookings(db: AcademicDb, take: number) {
  return db.makeupBooking.findMany({
    where: { status: "SCHEDULED" },
    select: BOOKING_SELECT,
    orderBy: { createdAt: "desc" },
    take,
  });
}

/**
 * [VI] Các lượt bù còn hiệu lực xếp vào một buổi. / [EN] Live bookings into one session.
 * @req R
 */
export function liveBookingsInto(db: AcademicDb | TxClient, targetSessionId: string) {
  return db.makeupBooking.findMany({
    where: { targetSessionId, status: "SCHEDULED" },
    select: BOOKING_SELECT,
  });
}

/**
 * [VI] Tạo một lượt bù. / [EN] Creates a booking.
 * @req R
 */
export function insertBooking(
  db: TxClient,
  input: {
    studentId: string;
    absentSessionId: string;
    targetSessionId: string;
    createdById: string;
  },
) {
  return db.makeupBooking.create({ data: input, select: { id: true } });
}

/**
 * [VI] Hủy lượt bù nếu còn hiệu lực; trả số dòng đổi (0 = đã hủy trước đó).
 * [EN] Cancels a booking if still live; returns rows changed (0 = already cancelled).
 * @req R
 */
export async function cancelBooking(
  db: TxClient,
  input: { id: string; at: Date; byId: string | null; cause: "MANUAL" | "SESSION_CANCELLED" },
): Promise<number> {
  const result = await db.makeupBooking.updateMany({
    where: { id: input.id, status: "SCHEDULED" },
    data: {
      status: "CANCELLED",
      cancelledAt: input.at,
      cancelledById: input.byId,
      cancelCause: input.cause,
      needsReview: false,
    },
  });
  return result.count;
}

/**
 * [VI] Đặt/bỏ cờ "cần xem lại" của lượt bù còn hiệu lực. / [EN] Sets/clears "needs review" on a live booking.
 * @req R
 */
export async function setNeedsReview(db: TxClient, id: string, value: boolean): Promise<number> {
  const result = await db.makeupBooking.updateMany({
    where: { id, status: "SCHEDULED", needsReview: !value },
    data: { needsReview: value },
  });
  return result.count;
}
