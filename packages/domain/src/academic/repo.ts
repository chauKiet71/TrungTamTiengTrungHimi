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

// ───────────── Chuyển lớp, bảo lưu (G2-21) / Transfers, reservations ─────────────

/** [VI] Ghi một lần chuyển lớp. / [EN] Records one transfer. */
export function insertTransfer(
  db: TxClient,
  data: {
    id: string;
    studentId: string;
    fromEnrollmentId: string;
    toEnrollmentId: string;
    fromClassId: string;
    toClassId: string;
    sessionsRemaining: number;
    sessionPriceVnd: number;
    creditVnd: number;
    newCostVnd: number;
    topUpVnd: number;
    toBalanceVnd: number;
    createdById: string;
  },
) {
  return db.classTransfer.create({ data, select: { id: true } });
}

/** [VI] Các lần chuyển lớp gần đây. / [EN] Recent transfers. */
export function recentTransfers(db: AcademicDb, take: number) {
  return db.classTransfer.findMany({
    select: {
      id: true,
      studentId: true,
      fromClassId: true,
      toClassId: true,
      topUpVnd: true,
      toBalanceVnd: true,
      createdById: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take,
  });
}

const RESERVATION_SELECT = {
  id: true,
  enrollmentId: true,
  studentId: true,
  classId: true,
  sessionsRemaining: true,
  creditVnd: true,
  startsOn: true,
  expiresOn: true,
  status: true,
  remindedAt: true,
  resumedEnrollmentId: true,
  resolvedAt: true,
  outcome: true,
  createdById: true,
  createdAt: true,
} as const;

/** [VI] Kiểu bảo lưu đọc từ DB. / [EN] The reservation row type. */
export type ReservationRow = NonNullable<Awaited<ReturnType<typeof findReservation>>>;

/** [VI] Một lần bảo lưu. / [EN] One reservation. */
export function findReservation(db: AcademicDb | TxClient, id: string) {
  return db.reservation.findUnique({ where: { id }, select: RESERVATION_SELECT });
}

/** [VI] Ghi một lần bảo lưu. / [EN] Records a reservation. */
export function insertReservation(
  db: TxClient,
  data: {
    id: string;
    enrollmentId: string;
    studentId: string;
    classId: string;
    sessionsRemaining: number;
    creditVnd: number;
    startsOn: Date;
    expiresOn: Date;
    createdById: string;
  },
) {
  return db.reservation.create({ data, select: { id: true } });
}

/** [VI] Bảo lưu đang hiệu lực của một HV. / [EN] A student's active reservation. */
export function activeReservationOf(db: AcademicDb | TxClient, studentId: string) {
  return db.reservation.findFirst({
    where: { studentId, status: "ACTIVE" },
    select: RESERVATION_SELECT,
  });
}

/** [VI] Các bảo lưu đang hiệu lực, sắp hết hạn trước. / [EN] Active reservations, soonest expiry first. */
export function activeReservations(db: AcademicDb, take: number) {
  return db.reservation.findMany({
    where: { status: "ACTIVE" },
    select: RESERVATION_SELECT,
    orderBy: [{ expiresOn: "asc" }, { createdAt: "asc" }],
    take,
  });
}

/** [VI] Bảo lưu hết hạn trước `day` (job). / [EN] Reservations that expired before `day` (job). */
export function expiredReservations(db: AcademicDb | TxClient, day: Date, take: number) {
  return db.reservation.findMany({
    where: { status: "ACTIVE", expiresOn: { lte: day } },
    select: RESERVATION_SELECT,
    orderBy: { expiresOn: "asc" },
    take,
  });
}

/** [VI] Bảo lưu hết hạn đến `day` mà chưa nhắc (job). / [EN] Unreminded reservations expiring by `day` (job). */
export function reservationsToRemind(db: AcademicDb, day: Date, take: number) {
  return db.reservation.findMany({
    where: { status: "ACTIVE", remindedAt: null, expiresOn: { lte: day } },
    select: RESERVATION_SELECT,
    orderBy: { expiresOn: "asc" },
    take,
  });
}

/** [VI] Đếm bảo lưu đang hiệu lực hết hạn đến `day`. / [EN] Counts active reservations expiring by `day`. */
export function countExpiringReservations(db: AcademicDb, day: Date) {
  return db.reservation.count({ where: { status: "ACTIVE", expiresOn: { lte: day } } });
}

/** [VI] Đánh dấu đã nhắc. / [EN] Marks reminded. */
export async function markReminded(db: TxClient, id: string, at: Date): Promise<boolean> {
  const { count } = await db.reservation.updateMany({
    where: { id, status: "ACTIVE", remindedAt: null },
    data: { remindedAt: at },
  });
  return count === 1;
}

/** [VI] Kết thúc bảo lưu vì HV quay lại. / [EN] Ends a reservation because the student came back. */
export async function resumeReservationRow(
  db: TxClient,
  id: string,
  input: { enrollmentId: string; at: Date },
): Promise<boolean> {
  const { count } = await db.reservation.updateMany({
    where: { id, status: "ACTIVE" },
    data: { status: "RESUMED", resumedEnrollmentId: input.enrollmentId, resolvedAt: input.at },
  });
  return count === 1;
}

/** [VI] Kết thúc bảo lưu vì hết hạn. / [EN] Ends a reservation because it expired. */
export async function expireReservationRow(
  db: TxClient,
  id: string,
  input: { outcome: "KEEP_BALANCE" | "PARTIAL_REFUND" | "CANCEL"; at: Date },
): Promise<boolean> {
  const { count } = await db.reservation.updateMany({
    where: { id, status: "ACTIVE" },
    data: { status: "EXPIRED", outcome: input.outcome, resolvedAt: input.at },
  });
  return count === 1;
}
