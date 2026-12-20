/**
 * [VI] Chuyển lớp, bảo lưu, quay lại, nghỉ học kèm hoàn phí (mục R, G2-21). academic (tầng trên) điều phối trong MỘT
 *      transaction: classes đổi lượt học và phát `enrollment.*`, tuition tất toán khoản thu cũ, ghi sổ số dư và tạo
 *      khoản thu lớp mới, students đổi "Đang học" ↔ "Bảo lưu". Chốt (tạm): tiền tính đồng bộ thay vì qua consumer như
 *      bảng ADR-0003 ban đầu, để Giáo vụ thấy ngay con số sau khi bấm và không có lúc lệch giữa lớp và tiền.
 *      - Chuyển lớp: phần chưa học của lớp cũ (đã đóng − buổi đã qua × đơn giá) trả cho phần còn lại của lớp mới; thiếu
 *        thì sinh khoản đóng thêm, dư thì vào số dư.
 *      - Bảo lưu: tối đa N tháng theo quy định; tiền chưa dùng giữ trong số dư; HV không còn lớp nào thì chuyển "Bảo lưu"
 *        (nhắc học phí tự dừng vì chỉ nhắc HV "Đang học"). Job hằng ngày nhắc Giáo vụ trước 14 ngày và xử lý khi hết hạn
 *        theo quy định: giữ số dư, đề xuất hoàn một phần, hoặc hủy số dư.
 *      - Nghỉ học: tất toán, tiền chưa dùng vào số dư, đề xuất hoàn (gợi ý = chưa dùng − phí hủy %, Giáo vụ sửa được)
 *        chờ Chủ TT duyệt.
 * [EN] Transfers, reservations, resumes and withdrawals with refunds (section R, G2-21). academic (the upper tier)
 *      orchestrates in ONE transaction: classes changes enrollments and emits `enrollment.*`, tuition settles the old
 *      charge, writes the balance ledger and bills the new class, students switches studying ↔ reserved. Interim
 *      decision: money is applied synchronously instead of through consumers as first drafted in ADR-0003, so staff see
 *      the numbers right after confirming and class and money never drift.
 *      - Transfer: the unused part of the old class (paid − held × session price) pays for the rest of the new class; a
 *        shortfall becomes a top-up charge, a surplus stays in the balance.
 *      - Reservation: up to N months per policy; unused money stays in the balance; a student with no class left turns
 *        "reserved" (tuition reminders stop since only studying students are reminded). A daily job reminds staff 14
 *        days ahead and applies the policy on expiry: keep the balance, propose a partial refund, or cancel it.
 *      - Withdrawal: settles, unused money goes to the balance, a refund is proposed (suggestion = unused − fee %,
 *        editable by staff) for an owner to approve.
 * @req R, 14.1, 3D, 5
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { accountsWithRole, toActor, userDisplayNames, type SessionView } from "../accounts";
import {
  activeClassCount,
  announceReservation,
  announceResume,
  announceTransfer,
  announceWithdrawal,
  classNamesById,
  enrollmentForMove,
  joinClassForMove,
  leaveClassForMove,
  moveTarget,
  moveTargets,
  type MoveEnrollment,
  type MoveTarget,
} from "../classes";
import { emitEvent, uuidv7 } from "../kernel/events";
import { parseVndAmount } from "../kernel/money";
import type { DbClient, TxClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { notify } from "../notifications";
import { sessionsBetween } from "../schedule";
import { studentBriefs, switchReservedStatus } from "../students";
import {
  REFUND_DESK_HREF,
  balancesFor,
  billFromBalance,
  proposeRefund,
  refundSuggestion,
  settleEnrollment,
  settlementPreview,
  studentBalance,
  writeBalanceEntry,
  type EnrollmentSettlement,
  type MoneyActor,
  type RefundSuggestion,
} from "../tuition";
import * as repo from "./repo";
import {
  EXPIRY_EVENT_OUTCOME,
  RESERVATION_REMIND_DAYS,
  needsExpiryReminder,
  reservationExpiresOn,
  reserveIssue,
  transferQuote,
  type ReservationExpiryOutcomeId,
  type ReserveIssue,
  type TransferQuote,
} from "./rules";
import { loadAcademicPolicy, type AcademicDeps } from "./service";

const Uuid = z.uuid();
const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_CLASS = new Set(["RECRUITING", "ACTIVE"]);
/** [VI] Mốc xa để lấy mọi buổi của lớp. / [EN] Far bounds to fetch every session of a class. */
const ALL_TIME = { from: new Date(Date.UTC(2000, 0, 1)), to: new Date(Date.UTC(2100, 0, 1)) };

const vnd = (value: number) => `${value.toLocaleString("vi-VN")}đ`;
const vnDay = (day: Date) =>
  `${String(day.getUTCDate()).padStart(2, "0")}/${String(day.getUTCMonth() + 1).padStart(2, "0")}/${String(day.getUTCFullYear())}`;

function actorOf(session: SessionView): MoneyActor {
  const roles = session.user.roles;
  const role: Role | undefined = roles.includes("OWNER") ? "OWNER" : roles[0];
  if (!role) throw new Error("[academic] phiên không có vai trò / session without a role");
  return { userId: session.user.id, role };
}

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "academic.manage").allowed;

/** [VI] Lý do thao tác thất bại. / [EN] Failure reasons. */
export type MoveFailure =
  | "forbidden"
  | "not_found"
  | "not_active"
  | "class_closed"
  | "class_full"
  | "already_enrolled"
  | "same_class"
  | "has_reservation"
  | "no_account"
  | "amount_invalid"
  | "too_much"
  | "conflict"
  | ReserveIssue;

/** [VI] Thất bại. / [EN] A failure. */
export interface MoveFail {
  ok: false;
  reason: MoveFailure;
}

const fail = (reason: MoveFailure): MoveFail => ({ ok: false, reason });

/** [VI] Dừng transaction kèm lý do (rollback). / [EN] Aborts the transaction with a reason (rollback). */
class Abort extends Error {
  constructor(readonly reason: MoveFailure) {
    super(reason);
  }
}

async function guarded<T>(work: () => Promise<T>): Promise<T | MoveFail> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Abort) return fail(error.reason);
    if (error instanceof Error && error.name === "SettlementConflict") return fail("conflict");
    throw error;
  }
}

// ───────────── Báo giá / Quotes ─────────────

/** [VI] Một lớp đích kèm báo giá. / [EN] A target class with its quote. */
export interface TargetQuote extends MoveTarget {
  plannedSessions: number;
  remainingSessions: number;
  quote: TransferQuote;
}

/**
 * [VI] Đếm buổi (tổng, còn lại từ `now`) của nhiều lớp trong một truy vấn. / [EN] Session counts of several classes.
 */
async function classSessionCounts(
  db: DbClient | TxClient,
  classIds: readonly string[],
  now: Date,
): Promise<Map<string, { planned: number; remaining: number }>> {
  const counts = new Map(classIds.map((id) => [id, { planned: 0, remaining: 0 }]));
  if (classIds.length === 0) return counts;
  for (const row of await sessionsBetween(db, { ...ALL_TIME, classIds })) {
    const entry = counts.get(row.classId);
    if (!entry || row.status !== "SCHEDULED") continue;
    entry.planned += 1;
    if (row.startsAt.getTime() > now.getTime()) entry.remaining += 1;
  }
  return counts;
}

async function quoteTargets(
  db: DbClient | TxClient,
  targets: readonly MoveTarget[],
  creditVnd: number,
  now: Date,
): Promise<TargetQuote[]> {
  const counts = await classSessionCounts(
    db,
    targets.map((target) => target.classId),
    now,
  );
  return targets.map((target) => {
    const count = counts.get(target.classId) ?? { planned: 0, remaining: 0 };
    return {
      ...target,
      plannedSessions: count.planned,
      remainingSessions: count.remaining,
      quote: transferQuote({
        creditVnd,
        newTuitionVnd: target.tuitionVnd,
        newPlannedSessions: count.planned,
        newRemainingSessions: count.remaining,
      }),
    };
  });
}

/** [VI] Trang thao tác học vụ của một lượt học. / [EN] The move page of one enrollment. */
export interface EnrollmentMoveView {
  enrollment: MoveEnrollment;
  studentName: string;
  studentCode: string;
  studentStatus: string;
  settlement: EnrollmentSettlement;
  refund: RefundSuggestion;
  balanceVnd: number;
  reservationMaxMonths: number;
  cancellationFeePercent: number;
  reservationExpiry: ReservationExpiryOutcomeId;
  hasActiveReservation: boolean;
  targets: TargetQuote[];
}

/**
 * [VI] Dữ liệu trang chuyển lớp/bảo lưu/nghỉ học: tất toán dự kiến, gợi ý hoàn, báo giá từng lớp đích còn chỗ.
 * [EN] Data for the transfer/reserve/withdraw page: the expected settlement, the refund suggestion and a quote per
 *      open target class.
 * @req R
 */
export async function enrollmentMovePage(
  deps: AcademicDeps,
  session: SessionView,
  enrollmentId: string,
): Promise<{ ok: true; view: EnrollmentMoveView } | MoveFail> {
  const now = deps.now();
  if (!mayManage(session, now)) return fail("forbidden");
  if (!Uuid.safeParse(enrollmentId).success) return fail("not_found");
  const enrollment = await enrollmentForMove(deps.db, enrollmentId);
  if (!enrollment) return fail("not_found");
  const [students, policy, settlement, balanceVnd, reservation, targets] = await Promise.all([
    studentBriefs(deps.db, [enrollment.studentId]),
    loadAcademicPolicy(deps.db),
    settlementPreview(deps.db, { ...enrollment, at: now }),
    studentBalance(deps.db, enrollment.studentId),
    repo.activeReservationOf(deps.db, enrollment.studentId),
    moveTargets(deps.db, enrollment.classId),
  ]);
  const student = students.get(enrollment.studentId);
  if (!student) return fail("not_found");
  return {
    ok: true,
    view: {
      enrollment,
      studentName: student.fullName,
      studentCode: student.code,
      studentStatus: student.status,
      settlement,
      refund: refundSuggestion(settlement.creditVnd, policy.cancellationFeePercent),
      balanceVnd,
      reservationMaxMonths: policy.reservationMaxMonths,
      cancellationFeePercent: policy.cancellationFeePercent,
      reservationExpiry: policy.reservationExpiry,
      hasActiveReservation: reservation !== null,
      targets: await quoteTargets(deps.db, targets, settlement.creditVnd, now),
    },
  };
}

async function checkMovable(
  deps: AcademicDeps,
  session: SessionView,
  enrollmentId: string,
  now: Date,
): Promise<{ enrollment: MoveEnrollment; userId: string; name: string } | MoveFail> {
  if (!mayManage(session, now)) return fail("forbidden");
  if (!Uuid.safeParse(enrollmentId).success) return fail("not_found");
  const enrollment = await enrollmentForMove(deps.db, enrollmentId);
  if (!enrollment) return fail("not_found");
  if (!enrollment.active) return fail("not_active");
  if (!OPEN_CLASS.has(enrollment.classStatus)) return fail("class_closed");
  const student = (await studentBriefs(deps.db, [enrollment.studentId])).get(enrollment.studentId);
  if (!student) return fail("not_found");
  if (!student.userId) return fail("no_account");
  return { enrollment, userId: student.userId, name: student.fullName };
}

async function checkTarget(
  db: DbClient,
  classId: string,
  exceptClassId: string | null,
): Promise<MoveTarget | MoveFail> {
  if (!Uuid.safeParse(classId).success) return fail("not_found");
  const target = await moveTarget(db, classId);
  if (!target) return fail("not_found");
  if (target.classId === exceptClassId) return fail("same_class");
  if (!OPEN_CLASS.has(target.status)) return fail("class_closed");
  if (target.seatsLeft <= 0) return fail("class_full");
  return target;
}

// ───────────── Chuyển lớp / Transfer ─────────────

/** [VI] Kết quả chuyển lớp. / [EN] Transfer outcome. */
export type TransferResult =
  { ok: true; transferId: string; enrollmentId: string; quote: TransferQuote } | MoveFail;

/**
 * [VI] Chuyển HV sang lớp khác giữa khóa trong một transaction: rời lớp cũ, vào lớp mới, tất toán, ghi số dư, tạo khoản
 *      thu lớp mới (trừ số dư trước), ghi ClassTransfer, phát `enrollment.transferred`, báo HV, audit.
 * [EN] Moves a student to another class mid-course in one transaction: leave, join, settle, write the ledger, bill the
 *      new class (balance first), store the ClassTransfer, emit `enrollment.transferred`, tell the student, audit.
 * @req R, 3D, 5
 */
export async function transferStudent(
  deps: AcademicDeps,
  session: SessionView,
  input: { enrollmentId: string; toClassId: string },
): Promise<TransferResult> {
  const now = deps.now();
  const checked = await checkMovable(deps, session, input.enrollmentId, now);
  if ("ok" in checked) return checked;
  const { enrollment, userId } = checked;
  const target = await checkTarget(deps.db, input.toClassId, enrollment.classId);
  if ("ok" in target) return target;
  const by = actorOf(session);
  const today = vnToday(now);
  return guarded(() =>
    deps.transact(async (tx) => {
      if (!(await leaveClassForMove(tx, { ...enrollment, reason: "TRANSFERRED", on: today }))) {
        throw new Abort("conflict");
      }
      const joined = await joinClassForMove(tx, {
        classId: target.classId,
        studentId: enrollment.studentId,
        on: today,
        byId: by.userId,
      });
      if (!joined.ok) throw new Abort(joined.reason);
      const transferId = uuidv7(now);
      const settlement = await settleEnrollment(tx, {
        ...enrollment,
        kind: "TRANSFER_CREDIT",
        refId: transferId,
        by,
        at: now,
      });
      const [quoted] = await quoteTargets(tx, [target], settlement.creditVnd, now);
      if (!quoted) throw new Abort("conflict");
      const { quote } = quoted;
      await repo.insertTransfer(tx, {
        id: transferId,
        studentId: enrollment.studentId,
        fromEnrollmentId: enrollment.enrollmentId,
        toEnrollmentId: joined.enrollmentId,
        fromClassId: enrollment.classId,
        toClassId: target.classId,
        sessionsRemaining: settlement.sessionsRemaining,
        sessionPriceVnd: settlement.sessionPriceVnd,
        creditVnd: settlement.creditVnd,
        newCostVnd: quote.newCostVnd,
        topUpVnd: quote.topUpVnd,
        toBalanceVnd: quote.toBalanceVnd,
        createdById: by.userId,
      });
      await billFromBalance(tx, {
        enrollmentId: joined.enrollmentId,
        studentId: enrollment.studentId,
        classId: target.classId,
        costVnd: quote.newCostVnd,
        useVnd: quote.useVnd,
        kind: "TRANSFER_USE",
        refId: transferId,
        sessions: quoted.remainingSessions,
        by,
        at: now,
      });
      await announceTransfer(
        tx,
        {
          transferId,
          studentId: enrollment.studentId,
          userId,
          fromEnrollmentId: enrollment.enrollmentId,
          fromClassId: enrollment.classId,
          toEnrollmentId: joined.enrollmentId,
          toClassId: target.classId,
          sessionsRemaining: settlement.sessionsRemaining,
          toSessionsPlanned: quoted.remainingSessions,
          effectiveOn: today.toISOString().slice(0, 10),
        },
        by.userId,
        now,
      );
      await recordAudit(tx, {
        actor: { kind: "user", userId: by.userId, role: by.role },
        action: "enrollment.transferred",
        resource: { type: "ClassTransfer", id: transferId },
        branchId: enrollment.branchId,
        metadata: {
          studentId: enrollment.studentId,
          fromClassId: enrollment.classId,
          toClassId: target.classId,
          creditVnd: settlement.creditVnd,
          newCostVnd: quote.newCostVnd,
          topUpVnd: quote.topUpVnd,
          toBalanceVnd: quote.toBalanceVnd,
        },
      });
      const money =
        quote.topUpVnd > 0
          ? ` Cần đóng thêm ${vnd(quote.topUpVnd)}.`
          : quote.toBalanceVnd > 0
            ? ` ${vnd(quote.toBalanceVnd)} còn dư đã vào số dư của bạn.`
            : "";
      await notify(tx, {
        userIds: [userId],
        kind: "SCHEDULE_CHANGED",
        title: "Bạn đã được chuyển lớp",
        body: `Từ lớp ${enrollment.className} sang lớp ${target.name}.${money}`,
        href: quote.topUpVnd > 0 ? "/hoc-phi" : "/lich-hoc",
        dedupeKey: `chuyen-lop:${transferId}`,
      });
      return { ok: true as const, transferId, enrollmentId: joined.enrollmentId, quote };
    }),
  );
}

// ───────────── Bảo lưu / Reservation ─────────────

/** [VI] Kết quả bảo lưu. / [EN] Reservation outcome. */
export type ReserveResult =
  { ok: true; reservationId: string; expiresOn: Date; creditVnd: number } | MoveFail;

/**
 * [VI] Bảo lưu: rời lớp, tất toán (tiền chưa dùng giữ trong số dư), ghi Reservation, HV không còn lớp nào thì chuyển
 *      "Bảo lưu", phát `enrollment.reserved`, báo HV, audit. Mỗi HV một bảo lưu đang hiệu lực.
 * [EN] Reserves: leaves the class, settles (unused money stays in the balance), stores the Reservation, switches the
 *      student to "reserved" when no class is left, emits `enrollment.reserved`, tells the student, audits. One active
 *      reservation per student.
 * @req R, 3B, 5
 */
export async function reserveEnrollment(
  deps: AcademicDeps,
  session: SessionView,
  input: { enrollmentId: string; months: string },
): Promise<ReserveResult> {
  const now = deps.now();
  const checked = await checkMovable(deps, session, input.enrollmentId, now);
  if ("ok" in checked) return checked;
  const { enrollment, userId } = checked;
  const policy = await loadAcademicPolicy(deps.db);
  const issue = reserveIssue(input.months, policy.reservationMaxMonths);
  if (issue) return fail(issue);
  if (await repo.activeReservationOf(deps.db, enrollment.studentId)) return fail("has_reservation");
  const by = actorOf(session);
  const today = vnToday(now);
  const expiresOn = reservationExpiresOn(today, Number(input.months.trim()));
  return guarded(() =>
    deps.transact(async (tx) => {
      if (!(await leaveClassForMove(tx, { ...enrollment, reason: "RESERVED", on: today }))) {
        throw new Abort("conflict");
      }
      const reservationId = uuidv7(now);
      const settlement = await settleEnrollment(tx, {
        ...enrollment,
        kind: "RESERVATION_HOLD",
        refId: reservationId,
        by,
        at: now,
      });
      await repo.insertReservation(tx, {
        id: reservationId,
        enrollmentId: enrollment.enrollmentId,
        studentId: enrollment.studentId,
        classId: enrollment.classId,
        sessionsRemaining: settlement.sessionsRemaining,
        creditVnd: settlement.creditVnd,
        startsOn: today,
        expiresOn,
        createdById: by.userId,
      });
      if ((await activeClassCount(tx, enrollment.studentId)) === 0) {
        await switchReservedStatus(tx, {
          studentId: enrollment.studentId,
          to: "RESERVED",
          reason: `Bảo lưu đến ${vnDay(expiresOn)}`,
          by,
          now,
        });
      }
      await announceReservation(
        tx,
        {
          reservationId,
          enrollmentId: enrollment.enrollmentId,
          studentId: enrollment.studentId,
          userId,
          classId: enrollment.classId,
          sessionsRemaining: settlement.sessionsRemaining,
          startsOn: today.toISOString().slice(0, 10),
          expiresOn: expiresOn.toISOString().slice(0, 10),
        },
        by.userId,
        now,
      );
      await recordAudit(tx, {
        actor: { kind: "user", userId: by.userId, role: by.role },
        action: "enrollment.reserved",
        resource: { type: "Reservation", id: reservationId },
        branchId: enrollment.branchId,
        metadata: {
          studentId: enrollment.studentId,
          classId: enrollment.classId,
          creditVnd: settlement.creditVnd,
          sessionsRemaining: settlement.sessionsRemaining,
        },
      });
      await notify(tx, {
        userIds: [userId],
        kind: "SCHEDULE_CHANGED",
        title: "Đã bảo lưu việc học",
        body: `Lớp ${enrollment.className}: bảo lưu đến ${vnDay(expiresOn)}. ${
          settlement.creditVnd > 0
            ? `${vnd(settlement.creditVnd)} chưa học được giữ trong số dư.`
            : ""
        }`.trim(),
        href: "/hoc-phi",
        dedupeKey: `bao-luu:${reservationId}`,
      });
      return {
        ok: true as const,
        reservationId,
        expiresOn,
        creditVnd: settlement.creditVnd,
      };
    }),
  );
}

/** [VI] Một bảo lưu để hiện. / [EN] A reservation for display. */
export interface ReservationView {
  id: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  classId: string;
  className: string;
  startsOn: Date;
  expiresOn: Date;
  daysLeft: number;
  sessionsRemaining: number;
  creditVnd: number;
  balanceVnd: number;
}

async function reservationViews(
  db: DbClient,
  rows: readonly repo.ReservationRow[],
  today: Date,
): Promise<ReservationView[]> {
  const [students, classes, balances] = await Promise.all([
    studentBriefs(
      db,
      rows.map((row) => row.studentId),
    ),
    classNamesById(
      db,
      rows.map((row) => row.classId),
    ),
    balancesFor(
      db,
      rows.map((row) => row.studentId),
    ),
  ]);
  return rows.map((row) => {
    const student = students.get(row.studentId);
    return {
      id: row.id,
      studentId: row.studentId,
      studentName: student?.fullName ?? "HV đã ẩn danh",
      studentCode: student?.code ?? "",
      classId: row.classId,
      className: classes.get(row.classId) ?? "",
      startsOn: row.startsOn,
      expiresOn: row.expiresOn,
      daysLeft: Math.round((row.expiresOn.getTime() - today.getTime()) / DAY_MS),
      sessionsRemaining: row.sessionsRemaining,
      creditVnd: row.creditVnd,
      balanceVnd: balances.get(row.studentId) ?? 0,
    };
  });
}

/** [VI] Trang cho HV quay lại sau bảo lưu. / [EN] The resume page. */
export interface ResumePageView {
  reservation: ReservationView;
  targets: TargetQuote[];
}

/**
 * [VI] Dữ liệu trang cho HV quay lại: bảo lưu, số dư, báo giá từng lớp còn chỗ (kể cả lớp cũ nếu còn mở).
 * [EN] Data for the resume page: the reservation, the balance, a quote per open class (the old one too if still open).
 * @req R
 */
export async function resumePage(
  deps: AcademicDeps,
  session: SessionView,
  reservationId: string,
): Promise<{ ok: true; view: ResumePageView } | MoveFail> {
  const now = deps.now();
  if (!mayManage(session, now)) return fail("forbidden");
  if (!Uuid.safeParse(reservationId).success) return fail("not_found");
  const row = await repo.findReservation(deps.db, reservationId);
  if (!row || row.status !== "ACTIVE") return fail("not_found");
  const [view] = await reservationViews(deps.db, [row], vnToday(now));
  if (!view) return fail("not_found");
  const targets = await moveTargets(deps.db, null);
  return {
    ok: true,
    view: {
      reservation: view,
      targets: await quoteTargets(deps.db, targets, view.balanceVnd, now),
    },
  };
}

/** [VI] Kết quả quay lại. / [EN] Resume outcome. */
export type ResumeResult = { ok: true; enrollmentId: string; quote: TransferQuote } | MoveFail;

/**
 * [VI] HV quay lại sau bảo lưu vào một lớp còn chỗ: vào lớp, trừ số dư vào khoản thu mới (thiếu thì đóng thêm), kết
 *      thúc bảo lưu, HV về "Đang học", phát `enrollment.resumed`, báo HV, audit.
 * [EN] A student returns from a reservation into an open class: joins, pays the new charge from the balance first
 *      (top-up for the rest), ends the reservation, sets the student studying, emits `enrollment.resumed`, tells the
 *      student, audits.
 * @req R, 3B, 5
 */
export async function resumeReservation(
  deps: AcademicDeps,
  session: SessionView,
  input: { reservationId: string; classId: string },
): Promise<ResumeResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return fail("forbidden");
  if (!Uuid.safeParse(input.reservationId).success) return fail("not_found");
  const row = await repo.findReservation(deps.db, input.reservationId);
  if (!row) return fail("not_found");
  if (row.status !== "ACTIVE") return fail("conflict");
  const target = await checkTarget(deps.db, input.classId, null);
  if ("ok" in target) return target;
  const student = (await studentBriefs(deps.db, [row.studentId])).get(row.studentId);
  if (!student) return fail("not_found");
  const userId = student.userId;
  if (!userId) return fail("no_account");
  const by = actorOf(session);
  const today = vnToday(now);
  return guarded(() =>
    deps.transact(async (tx) => {
      const joined = await joinClassForMove(tx, {
        classId: target.classId,
        studentId: row.studentId,
        on: today,
        byId: by.userId,
      });
      if (!joined.ok) throw new Abort(joined.reason);
      const resumed = await repo.resumeReservationRow(tx, row.id, {
        enrollmentId: joined.enrollmentId,
        at: now,
      });
      if (!resumed) throw new Abort("conflict");
      const balance = await studentBalance(tx, row.studentId);
      const [quoted] = await quoteTargets(tx, [target], balance, now);
      if (!quoted) throw new Abort("conflict");
      await billFromBalance(tx, {
        enrollmentId: joined.enrollmentId,
        studentId: row.studentId,
        classId: target.classId,
        costVnd: quoted.quote.newCostVnd,
        useVnd: quoted.quote.useVnd,
        kind: "RESUME_USE",
        refId: row.id,
        sessions: quoted.remainingSessions,
        by,
        at: now,
      });
      await switchReservedStatus(tx, {
        studentId: row.studentId,
        to: "STUDYING",
        reason: `Quay lại học lớp ${target.name}`,
        by,
        now,
      });
      await announceResume(
        tx,
        {
          reservationId: row.id,
          studentId: row.studentId,
          userId,
          previousEnrollmentId: row.enrollmentId,
          enrollmentId: joined.enrollmentId,
          classId: target.classId,
          sessionsPlanned: quoted.remainingSessions,
        },
        by.userId,
        now,
      );
      await recordAudit(tx, {
        actor: { kind: "user", userId: by.userId, role: by.role },
        action: "enrollment.resumed",
        resource: { type: "Reservation", id: row.id },
        metadata: {
          studentId: row.studentId,
          classId: target.classId,
          newCostVnd: quoted.quote.newCostVnd,
          fromBalanceVnd: quoted.quote.useVnd,
          topUpVnd: quoted.quote.topUpVnd,
        },
      });
      await notify(tx, {
        userIds: [userId],
        kind: "SCHEDULE_CHANGED",
        title: "Chào mừng bạn quay lại học",
        body: `Bạn đã vào lớp ${target.name}.${
          quoted.quote.topUpVnd > 0 ? ` Cần đóng thêm ${vnd(quoted.quote.topUpVnd)}.` : ""
        }`,
        href: quoted.quote.topUpVnd > 0 ? "/hoc-phi" : "/lich-hoc",
        dedupeKey: `quay-lai:${row.id}`,
      });
      return { ok: true as const, enrollmentId: joined.enrollmentId, quote: quoted.quote };
    }),
  );
}

// ───────────── Nghỉ học, hoàn phí / Withdrawal with refund ─────────────

/** [VI] Kết quả nghỉ học. / [EN] Withdrawal outcome. */
export type WithdrawResult =
  { ok: true; refundProposed: boolean; creditVnd: number; amountVnd: number } | MoveFail;

/**
 * [VI] HV nghỉ học: rời lớp, tất toán (tiền chưa dùng vào số dư), có tiền chưa dùng thì đề xuất hoàn (số Giáo vụ nhập,
 *      bỏ trống = gợi ý; tối đa = tiền chưa dùng; nhập 0 = không hoàn, tiền giữ trong số dư) chờ Chủ TT duyệt. Phát
 *      `enrollment.removed` (withdrawn), audit.
 * [EN] A student withdraws: leaves, settles (unused money to the balance) and, if there is unused money, proposes a
 *      refund (staff's amount, blank = suggestion; max = unused; 0 = no refund, the money stays in the balance) for an
 *      owner to approve. Emits `enrollment.removed` (withdrawn), audited.
 * @req R, 3D, 5
 */
export async function withdrawEnrollment(
  deps: AcademicDeps,
  session: SessionView,
  input: { enrollmentId: string; amount?: string },
): Promise<WithdrawResult> {
  const now = deps.now();
  const checked = await checkMovable(deps, session, input.enrollmentId, now);
  if ("ok" in checked) return checked;
  const { enrollment, userId } = checked;
  const typed = input.amount?.trim() ?? "";
  const asked = typed === "" ? null : parseVndAmount(typed);
  if (typed !== "" && asked === null) return fail("amount_invalid");
  const policy = await loadAcademicPolicy(deps.db);
  const by = actorOf(session);
  const today = vnToday(now);
  return guarded(() =>
    deps.transact(async (tx) => {
      if (!(await leaveClassForMove(tx, { ...enrollment, reason: "WITHDRAWN", on: today }))) {
        throw new Abort("conflict");
      }
      const settlement = await settleEnrollment(tx, {
        ...enrollment,
        kind: "WITHDRAWAL_CREDIT",
        refId: enrollment.enrollmentId,
        by,
        at: now,
      });
      const suggestion = refundSuggestion(settlement.creditVnd, policy.cancellationFeePercent);
      const amountVnd = asked ?? suggestion.suggestedVnd;
      if (amountVnd > suggestion.baseVnd) throw new Abort("too_much");
      if (amountVnd > 0) {
        await proposeRefund(tx, {
          studentId: enrollment.studentId,
          enrollmentId: enrollment.enrollmentId,
          source: "WITHDRAWAL",
          paidVnd: settlement.paidVnd,
          sessionsUsed: settlement.usedSessions,
          sessionPriceVnd: settlement.sessionPriceVnd,
          feePercent: policy.cancellationFeePercent,
          feeVnd: suggestion.feeVnd,
          baseVnd: suggestion.baseVnd,
          amountVnd,
          proposedById: by.userId,
          by,
          at: now,
        });
      }
      await announceWithdrawal(
        tx,
        {
          enrollmentId: enrollment.enrollmentId,
          classId: enrollment.classId,
          studentId: enrollment.studentId,
          userId,
          reason: "withdrawn",
        },
        by.userId,
        now,
      );
      await recordAudit(tx, {
        actor: { kind: "user", userId: by.userId, role: by.role },
        action: "enrollment.removed",
        resource: { type: "Enrollment", id: enrollment.enrollmentId },
        branchId: enrollment.branchId,
        metadata: {
          classId: enrollment.classId,
          studentId: enrollment.studentId,
          reason: "WITHDRAWN",
          creditVnd: settlement.creditVnd,
          refundVnd: amountVnd,
        },
      });
      return {
        ok: true as const,
        refundProposed: amountVnd > 0,
        creditVnd: settlement.creditVnd,
        amountVnd,
      };
    }),
  );
}

// ───────────── Bàn học vụ / Academic desk ─────────────

/** [VI] Một lần chuyển lớp để hiện. / [EN] A transfer for display. */
export interface TransferView {
  id: string;
  studentId: string;
  studentName: string;
  fromClassName: string;
  toClassName: string;
  topUpVnd: number;
  toBalanceVnd: number;
  byName: string;
  createdAt: Date;
}

/** [VI] Bàn học vụ: bảo lưu đang hiệu lực, chuyển lớp gần đây. / [EN] The academic desk. */
export interface AcademicDeskView {
  reservations: ReservationView[];
  transfers: TransferView[];
}

/** [VI] Số dòng mỗi nhóm. / [EN] Rows per group. */
export const DESK_TAKE = 50;

/**
 * [VI] Dữ liệu bàn học vụ cho Chủ TT, Giáo vụ. / [EN] Academic desk data for owners and staff.
 * @req R
 */
export async function academicDesk(
  deps: AcademicDeps,
  session: SessionView,
): Promise<{ ok: true; view: AcademicDeskView } | MoveFail> {
  // [VI] G2-11: trang chỉ đọc nên kiểm "academic.view" (Chủ TT, Giáo vụ); HV không có dữ kiện chủ nên bị từ chối.
  // [EN] G2-11: a read-only page checks "academic.view" (owners, staff); students lack the owner fact and are denied.
  const now = deps.now();
  if (!can(toActor(session, now), "academic.view").allowed) return fail("forbidden");
  const [reservations, transfers] = await Promise.all([
    repo.activeReservations(deps.db, DESK_TAKE),
    repo.recentTransfers(deps.db, 20),
  ]);
  const [reservationRows, students, classes, names] = await Promise.all([
    reservationViews(deps.db, reservations, vnToday(now)),
    studentBriefs(
      deps.db,
      transfers.map((row) => row.studentId),
    ),
    classNamesById(
      deps.db,
      transfers.flatMap((row) => [row.fromClassId, row.toClassId]),
    ),
    userDisplayNames(
      deps.db,
      transfers.map((row) => row.createdById),
    ),
  ]);
  return {
    ok: true,
    view: {
      reservations: reservationRows,
      transfers: transfers.map((row) => ({
        id: row.id,
        studentId: row.studentId,
        studentName: students.get(row.studentId)?.fullName ?? "HV đã ẩn danh",
        fromClassName: classes.get(row.fromClassId) ?? "",
        toClassName: classes.get(row.toClassId) ?? "",
        topUpVnd: row.topUpVnd,
        toBalanceVnd: row.toBalanceVnd,
        byName: names.get(row.createdById) ?? "",
        createdAt: row.createdAt,
      })),
    },
  };
}

/**
 * [VI] Số bảo lưu sắp hết hạn (≤ 14 ngày) cho thẻ việc trang chủ. / [EN] Reservations expiring within 14 days.
 * @req R
 */
export async function expiringReservationCount(db: DbClient, now: Date): Promise<number> {
  return repo.countExpiringReservations(
    db,
    new Date(vnToday(now).getTime() + RESERVATION_REMIND_DAYS * DAY_MS),
  );
}

// ───────────── Job hằng ngày / Daily job ─────────────

/** [VI] Kết quả một lần quét. / [EN] One sweep's outcome. */
export interface ReservationSweepResult {
  reminded: number;
  expired: number;
}

/** [VI] Số dòng tối đa mỗi lần quét. / [EN] Most rows per sweep. */
const SWEEP_TAKE = 200;

async function adminIds(tx: TxClient): Promise<string[]> {
  const [owners, staff] = await Promise.all([
    accountsWithRole(tx, "OWNER", []),
    accountsWithRole(tx, "STAFF", []),
  ]);
  return [...new Set([...owners, ...staff].map((account) => account.id))];
}

async function expireOne(
  tx: TxClient,
  row: repo.ReservationRow,
  outcome: ReservationExpiryOutcomeId,
  feePercent: number,
  at: Date,
): Promise<boolean> {
  if (!(await repo.expireReservationRow(tx, row.id, { outcome, at }))) return false;
  const balance = await studentBalance(tx, row.studentId);
  let note = "Số dư được giữ lại.";
  if (outcome === "KEEP_BALANCE") {
    await writeBalanceEntry(tx, {
      studentId: row.studentId,
      kind: "EXPIRY_KEEP",
      amountVnd: 0,
      refId: row.id,
      by: null,
    });
  } else if (outcome === "CANCEL" && balance > 0) {
    await writeBalanceEntry(tx, {
      studentId: row.studentId,
      kind: "EXPIRY_CANCEL",
      amountVnd: -balance,
      refId: row.id,
      by: null,
    });
    note = `Đã hủy số dư ${vnd(balance)} theo quy định.`;
  } else if (outcome === "PARTIAL_REFUND" && balance > 0) {
    const suggestion = refundSuggestion(balance, feePercent);
    if (suggestion.suggestedVnd > 0) {
      await proposeRefund(tx, {
        studentId: row.studentId,
        enrollmentId: row.enrollmentId,
        source: "RESERVATION_EXPIRY",
        paidVnd: balance,
        sessionsUsed: 0,
        sessionPriceVnd: 0,
        feePercent,
        feeVnd: suggestion.feeVnd,
        baseVnd: suggestion.baseVnd,
        amountVnd: suggestion.suggestedVnd,
        proposedById: row.createdById,
        by: null,
        at,
      });
      note = `Đã tạo đề xuất hoàn ${vnd(suggestion.suggestedVnd)} chờ Chủ TT duyệt.`;
    }
  }
  await emitEvent(tx, {
    type: "reservation.expired",
    aggregateId: row.id,
    payload: {
      reservationId: row.id,
      enrollmentId: row.enrollmentId,
      studentId: row.studentId,
      outcome: EXPIRY_EVENT_OUTCOME[outcome],
    },
    actor: { kind: "system", id: "academic.sweep" },
    occurredAt: at,
  });
  await recordAudit(tx, {
    actor: { kind: "system", job: "academic.sweep" },
    action: "reservation.expired",
    resource: { type: "Reservation", id: row.id },
    metadata: { studentId: row.studentId, outcome, balanceVnd: balance },
  });
  const name = (await studentBriefs(tx, [row.studentId])).get(row.studentId)?.fullName ?? "HV";
  await notify(tx, {
    userIds: await adminIds(tx),
    kind: "GENERAL",
    title: "Hết hạn bảo lưu",
    body: `${name} hết hạn bảo lưu mà chưa quay lại. ${note} Xem và đổi trạng thái HV nếu cần.`,
    href: REFUND_DESK_HREF,
    dedupeKey: `bao-luu-het:${row.id}`,
  });
  return true;
}

/**
 * [VI] Job hằng ngày (`academic-sweep`): nhắc Chủ TT, Giáo vụ các bảo lưu còn ≤ 14 ngày (mỗi bảo lưu một lần), và xử lý
 *      bảo lưu đã qua ngày hết hạn theo quy định học vụ. Mỗi bảo lưu một transaction; chạy lại không làm hai lần.
 * [EN] Daily job (`academic-sweep`): reminds owners and staff of reservations with ≤ 14 days left (once each) and applies
 *      the academic policy to reservations past their expiry. One transaction per reservation; re-runs do nothing twice.
 * @req R, 14.1
 */
export async function sweepReservations(deps: AcademicDeps): Promise<ReservationSweepResult> {
  const now = deps.now();
  const today = vnToday(now);
  const policy = await loadAcademicPolicy(deps.db);
  let reminded = 0;
  const due = await repo.reservationsToRemind(
    deps.db,
    new Date(today.getTime() + RESERVATION_REMIND_DAYS * DAY_MS),
    SWEEP_TAKE,
  );
  for (const row of due) {
    if (!needsExpiryReminder({ expiresOn: row.expiresOn, today, remindedAt: row.remindedAt })) {
      continue;
    }
    const done = await deps.transact(async (tx) => {
      if (!(await repo.markReminded(tx, row.id, now))) return false;
      const name = (await studentBriefs(tx, [row.studentId])).get(row.studentId)?.fullName ?? "HV";
      await notify(tx, {
        userIds: await adminIds(tx),
        kind: "GENERAL",
        title: "Bảo lưu sắp hết hạn",
        body: `${name} hết hạn bảo lưu ngày ${vnDay(row.expiresOn)}. Liên hệ để xếp lớp quay lại.`,
        href: REFUND_DESK_HREF,
        dedupeKey: `bao-luu-nhac:${row.id}`,
      });
      return true;
    });
    if (done) reminded += 1;
  }
  let expired = 0;
  const yesterday = new Date(today.getTime() - DAY_MS);
  for (const row of await repo.expiredReservations(deps.db, yesterday, SWEEP_TAKE)) {
    const done = await deps.transact((tx) =>
      expireOne(tx, row, policy.reservationExpiry, policy.cancellationFeePercent, now),
    );
    if (done) expired += 1;
  }
  return { reminded, expired };
}
