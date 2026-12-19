/**
 * [VI] Cổng của classes cho academic (mục R, G2-21): chuyển lớp, bảo lưu, quay lại, nghỉ học. academic điều phối trong
 *      một transaction và gọi các hàm này để đổi lượt học (giữ/trả chỗ có điều kiện như khi thêm/rút HV) và phát
 *      `enrollment.transferred`/`reserved`/`resumed` (classes vẫn là module duy nhất phát `enrollment.*`, ADR-0003).
 *      Lượt mới luôn `billing=none`: academic tự tính tiền qua tuition, không để `tuition.createCharge` thu trùng.
 * [EN] The classes port for academic (section R, G2-21): transfers, reservations, resumes and withdrawals. academic
 *      orchestrates in one transaction and calls these to change enrollments (conditional seat take/free as in
 *      add/remove) and emit `enrollment.transferred`/`reserved`/`resumed` (classes stays the only `enrollment.*` emitter,
 *      ADR-0003). New rows are always `billing=none`: academic bills through tuition so `tuition.createCharge` never
 *      bills twice.
 * @req R, 3D, 5
 * @see ADR-0002, ADR-0003
 */
import type { EventPayload } from "@ttt/shared/events";
import type { DbClient, TxClient } from "../kernel/runtime";
import { emitClassEvent } from "./events";
import * as repo from "./repo";
import type { ClassStatusId } from "./rules";

/** [VI] Một lượt học để chuyển/bảo lưu/nghỉ. / [EN] An enrollment to move. */
export interface MoveEnrollment {
  enrollmentId: string;
  classId: string;
  className: string;
  courseName: string;
  classStatus: ClassStatusId;
  branchId: string;
  studentId: string;
  active: boolean;
  joinedOn: Date;
  tuitionVnd: number;
}

/**
 * [VI] Lượt học kèm lớp; không có thì null. / [EN] The enrollment with its class; null when missing.
 * @req R
 */
export async function enrollmentForMove(
  db: DbClient | TxClient,
  enrollmentId: string,
): Promise<MoveEnrollment | null> {
  const row = await repo.enrollmentForMove(db, enrollmentId);
  if (!row) return null;
  return {
    enrollmentId: row.id,
    classId: row.classId,
    className: row.class.name,
    courseName: row.class.course.name,
    classStatus: row.class.status,
    branchId: row.class.branchId,
    studentId: row.studentId,
    active: row.status === "ACTIVE",
    joinedOn: row.joinedOn,
    tuitionVnd: row.class.tuitionVnd,
  };
}

/** [VI] Một lớp có thể chuyển vào. / [EN] A class one can move into. */
export interface MoveTarget {
  classId: string;
  name: string;
  courseName: string;
  status: ClassStatusId;
  tuitionVnd: number;
  seatsLeft: number;
  startsOn: Date;
  endsOn: Date;
}

type TargetRow = NonNullable<Awaited<ReturnType<typeof repo.classForMove>>>;

function targetOf(row: TargetRow): MoveTarget {
  return {
    classId: row.id,
    name: row.name,
    courseName: row.course.name,
    status: row.status,
    tuitionVnd: row.tuitionVnd,
    seatsLeft: Math.max(0, row.maxStudents - row.enrolledCount),
    startsOn: row.startsOn,
    endsOn: row.endsOn,
  };
}

/**
 * [VI] Lớp đang tuyển/đang học còn chỗ, trừ lớp hiện tại. / [EN] Open classes with seats, except the current one.
 * @req R
 */
export async function moveTargets(
  db: DbClient | TxClient,
  exceptClassId: string | null,
): Promise<MoveTarget[]> {
  return (await repo.openClassesWithSeats(db, exceptClassId)).map(targetOf);
}

/**
 * [VI] Một lớp (mọi trạng thái) để kiểm trước khi chuyển vào. / [EN] One class (any status) to check before moving in.
 * @req R
 */
export async function moveTarget(
  db: DbClient | TxClient,
  classId: string,
): Promise<MoveTarget | null> {
  const row = await repo.classForMove(db, classId);
  return row ? targetOf(row) : null;
}

/**
 * [VI] Số lớp HV đang học (để biết còn lớp nào khi bảo lưu). / [EN] How many classes the student is active in.
 * @req R
 */
export function activeClassCount(db: DbClient | TxClient, studentId: string): Promise<number> {
  return repo.activeEnrollmentCount(db, studentId);
}

/**
 * [VI] Cho HV rời lớp vì chuyển lớp, bảo lưu hay nghỉ học, trả một chỗ. Lượt đã rời thì false.
 * [EN] Ends an enrollment for a transfer, reservation or withdrawal and frees the seat. False when already ended.
 * @req R, 3D
 */
export async function leaveClassForMove(
  tx: TxClient,
  input: {
    enrollmentId: string;
    classId: string;
    reason: "TRANSFERRED" | "RESERVED" | "WITHDRAWN";
    on: Date;
  },
): Promise<boolean> {
  if (!(await repo.removeEnrollment(tx, input.enrollmentId, input.on, input.reason))) return false;
  await repo.freeSeat(tx, input.classId);
  return true;
}

/** [VI] Kết quả vào lớp mới. / [EN] Joining outcome. */
export type JoinForMoveResult =
  { ok: true; enrollmentId: string } | { ok: false; reason: "class_full" | "already_enrolled" };

/**
 * [VI] Xếp HV vào lớp mới (`billing=none`), giữ chỗ có điều kiện. Kiểm trùng trước khi ghi để không làm hỏng
 *      transaction của người gọi.
 * [EN] Enrolls the student in the new class (`billing=none`), taking a seat conditionally. Checks duplicates before
 *      writing so the caller's transaction is never aborted.
 * @req R, 3D
 */
export async function joinClassForMove(
  tx: TxClient,
  input: { classId: string; studentId: string; on: Date; byId: string },
): Promise<JoinForMoveResult> {
  if (await repo.activeEnrollmentIn(tx, input.classId, input.studentId)) {
    return { ok: false, reason: "already_enrolled" };
  }
  if (!(await repo.takeSeat(tx, input.classId))) return { ok: false, reason: "class_full" };
  const { id } = await repo.insertEnrollment(tx, {
    classId: input.classId,
    studentId: input.studentId,
    joinedOn: input.on,
    createdById: input.byId,
    billing: "NONE",
  });
  return { ok: true, enrollmentId: id };
}

/**
 * [VI] Phát `enrollment.transferred` (chat G3 chuyển nhóm). / [EN] Emits `enrollment.transferred` (chat G3 moves groups).
 * @req R, 5
 */
export function announceTransfer(
  tx: TxClient,
  payload: EventPayload<"enrollment.transferred">,
  actorUserId: string,
  at: Date,
): Promise<string> {
  return emitClassEvent(tx, {
    type: "enrollment.transferred",
    aggregateId: payload.toEnrollmentId,
    payload,
    actorUserId,
    at,
  });
}

/**
 * [VI] Phát `enrollment.reserved`. / [EN] Emits `enrollment.reserved`.
 * @req R, 5
 */
export function announceReservation(
  tx: TxClient,
  payload: EventPayload<"enrollment.reserved">,
  actorUserId: string,
  at: Date,
): Promise<string> {
  return emitClassEvent(tx, {
    type: "enrollment.reserved",
    aggregateId: payload.enrollmentId,
    payload,
    actorUserId,
    at,
  });
}

/**
 * [VI] Phát `enrollment.resumed`. / [EN] Emits `enrollment.resumed`.
 * @req R, 5
 */
export function announceResume(
  tx: TxClient,
  payload: EventPayload<"enrollment.resumed">,
  actorUserId: string,
  at: Date,
): Promise<string> {
  return emitClassEvent(tx, {
    type: "enrollment.resumed",
    aggregateId: payload.enrollmentId,
    payload,
    actorUserId,
    at,
  });
}

/**
 * [VI] Phát `enrollment.removed` khi HV nghỉ học kèm hoàn phí (chat rời nhóm). / [EN] Emits `enrollment.removed` on
 *      withdrawal with a refund (chat leaves the group).
 * @req R, 5
 */
export function announceWithdrawal(
  tx: TxClient,
  payload: EventPayload<"enrollment.removed">,
  actorUserId: string,
  at: Date,
): Promise<string> {
  return emitClassEvent(tx, {
    type: "enrollment.removed",
    aggregateId: payload.enrollmentId,
    payload,
    actorUserId,
    at,
  });
}
