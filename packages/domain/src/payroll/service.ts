/**
 * [VI] Lương GV (3J, G6-02):
 *      - Lương một tháng = các buổi Giáo vụ đã xác nhận (G2-06) × mức lương của GV dạy buổi đó vào ngày dạy (theo giờ
 *        hoặc theo buổi, G2-02). Buổi chưa xác nhận không vào lương.
 *      - Chỉ Chủ TT xem bảng lương cả trung tâm và chốt; chốt khi tháng đã qua hết; chốt rồi thì số liệu đóng băng (sau
 *        đó có buổi bị bỏ xác nhận cũng không đổi), màn hình báo nếu số tính lại khác bản đã chốt. Chủ TT mở lại được để
 *        tính lại. Chốt và mở lại đều ghi audit.
 *      - GV xem lương của chính mình (tháng đang tính tạm và các tháng đã chốt); Giáo vụ, HV không xem được (mục 7).
 * [EN] Teacher payroll (3J, G6-02):
 *      - A month's pay = staff-confirmed sessions (G2-06) × the teaching teacher's rate on that day (hourly or per
 *        session, G2-02). Unconfirmed sessions never count.
 *      - Only owners see the centre's payroll and close it; a month closes once it is over; closing freezes the numbers
 *        (later unconfirmations do not change them) and the screen flags when a recomputation differs. Owners may
 *        reopen to recompute. Closing and reopening are audited.
 *      - Teachers see their own pay (the running month and closed months); staff and students cannot (section 7).
 * @req 3J, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { toActor, type SessionView } from "../accounts";
import { confirmedSessionsBetween } from "../attendance";
import { classNamesById } from "../classes";
import { isUniqueViolation, type DbClient, type Transact } from "../kernel/runtime";
import { payRateHistory, teacherBriefs, teacherIdOfUser } from "../teachers";
import * as repo from "./repo";
import {
  canCloseMonth,
  computePayroll,
  monthKey,
  monthRange,
  type PayItem,
  type PayLine,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface PayrollDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/** [VI] Số tháng đã chốt hiện trong lịch sử. / [EN] Closed months shown in history. */
const HISTORY_LIMIT = 12;

const auditActor = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] as Role,
});

/** [VI] Một buổi trên bảng lương, kèm tên lớp. / [EN] One payroll session, with its class name. */
export interface PayItemView extends PayItem {
  className: string;
}

/** [VI] Một dòng lương kèm tên GV. / [EN] A payroll line with the teacher's name. */
export interface PayLineView extends Omit<PayLine, "items"> {
  teacherName: string;
  items: PayItemView[];
  /** [VI] Số đã chốt của GV này (tháng đã chốt). / [EN] This teacher's frozen amount (closed months). */
  frozenVnd: number | null;
}

/** [VI] Bảng lương một tháng cho Chủ TT. / [EN] A month's payroll for owners. */
export interface MonthPayroll {
  month: Date;
  lines: PayLineView[];
  totalVnd: number;
  unpriced: number;
  closed: { closedAt: Date; totalVnd: number } | null;
  /** [VI] Số tính lại khác bản đã chốt. / [EN] The recomputation differs from the frozen numbers. */
  drift: boolean;
  canClose: boolean;
  /** [VI] Tháng chưa qua hết (chưa chốt được). / [EN] The month is not over yet (cannot close). */
  running: boolean;
  history: { month: Date; totalVnd: number; closedAt: Date }[];
}

/** [VI] Tính lương sống của một tháng, kèm tên. / [EN] Computes a month's live pay, with names. */
async function livePayroll(
  db: DbClient,
  month: Date,
  teacherId?: string,
): Promise<{ lines: PayLineView[]; totalVnd: number }> {
  const range = monthRange(month);
  const sessions = await confirmedSessionsBetween(db, {
    from: range.from,
    to: range.to,
    ...(teacherId ? { teacherId } : {}),
  });
  const teacherIds = [...new Set(sessions.flatMap((s) => (s.teacherId ? [s.teacherId] : [])))];
  const lastDay = new Date(range.to.getTime() + 7 * 60 * 60 * 1000 - 86_400_000);
  const [rates, briefs, classNames] = await Promise.all([
    payRateHistory(db, teacherIds, lastDay),
    teacherBriefs(db, teacherIds),
    classNamesById(
      db,
      sessions.map((s) => s.classId),
    ),
  ]);
  const computed = computePayroll(sessions, rates);
  const lines = computed.lines
    .map((line) => ({
      ...line,
      teacherName: briefs.get(line.teacherId)?.fullName ?? "—",
      frozenVnd: null,
      items: line.items.map((item) => ({
        ...item,
        className: classNames.get(item.classId) ?? "—",
      })),
    }))
    .sort((a, b) => a.teacherName.localeCompare(b.teacherName, "vi"));
  return { lines, totalVnd: computed.totalVnd };
}

/**
 * [VI] Bảng lương một tháng cho Chủ TT: số tính từ buổi đã xác nhận, bản đã chốt (nếu có) và lệch giữa hai bản, có
 *      chốt được chưa, lịch sử các tháng đã chốt. Không phải Chủ TT thì null.
 * [EN] A month's payroll for owners: numbers from confirmed sessions, the frozen close (if any) and any drift, whether
 *      it can close, and the closed-month history. Null for anyone but owners.
 * @req 3J, 7
 */
export async function monthPayroll(
  deps: PayrollDeps,
  session: SessionView,
  month: Date,
): Promise<MonthPayroll | null> {
  if (!can(toActor(session, deps.now()), "payroll.manage").allowed) return null;
  const [live, run, history] = await Promise.all([
    livePayroll(deps.db, month),
    repo.findRun(deps.db, month),
    repo.recentRuns(deps.db, HISTORY_LIMIT),
  ]);
  const frozen = new Map((run?.lines ?? []).map((line) => [line.teacherId, line.amountVnd]));
  const lines: PayLineView[] = live.lines.map((line) => ({
    ...line,
    frozenVnd: run ? (frozen.get(line.teacherId) ?? 0) : null,
  }));
  // [VI] GV có trong bản chốt nhưng nay không còn buổi nào. / [EN] Teachers frozen but with no sessions now.
  if (run) {
    const missing = run.lines.filter((l) => !live.lines.some((x) => x.teacherId === l.teacherId));
    const names = await teacherBriefs(
      deps.db,
      missing.map((l) => l.teacherId),
    );
    for (const line of missing) {
      lines.push({
        teacherId: line.teacherId,
        teacherName: names.get(line.teacherId)?.fullName ?? "—",
        sessions: 0,
        minutes: 0,
        unpriced: 0,
        amountVnd: 0,
        items: [],
        frozenVnd: line.amountVnd,
      });
    }
  }
  const drift = run !== null && lines.some((line) => line.amountVnd !== line.frozenVnd);
  const running = !canCloseMonth(month, deps.now());
  return {
    month,
    lines,
    totalVnd: live.totalVnd,
    unpriced: live.lines.reduce((sum, line) => sum + line.unpriced, 0),
    closed: run ? { closedAt: run.closedAt, totalVnd: run.totalVnd } : null,
    drift,
    canClose: run === null && !running,
    running,
    history,
  };
}

/** [VI] Lý do thao tác lương không thành. / [EN] Why a payroll action failed. */
export type PayrollFailure = {
  ok: false;
  reason: "forbidden" | "not_over" | "already_closed" | "not_closed";
};

/** [VI] Kết quả chốt lương. / [EN] Close outcome. */
export type ClosePayrollResult = { ok: true; totalVnd: number; teachers: number } | PayrollFailure;

/**
 * [VI] Chủ TT chốt lương một tháng đã qua hết: đóng băng số buổi, phút, tiền từng GV. Hai người chốt cùng lúc thì một
 *      người thắng (ngày tháng là khóa duy nhất). Ghi audit (tháng, số GV, tổng tiền, số buổi chưa có đơn giá).
 * [EN] An owner closes a finished month: each teacher's sessions, minutes and amount are frozen. Two closes at once
 *      leave one winner (the month is unique). Audited (month, teacher count, total, unpriced sessions).
 * @req 3J, 7
 */
export async function closePayroll(
  deps: PayrollDeps,
  session: SessionView,
  month: Date,
): Promise<ClosePayrollResult> {
  if (!can(toActor(session, deps.now()), "payroll.manage").allowed) {
    return { ok: false, reason: "forbidden" };
  }
  if (!canCloseMonth(month, deps.now())) return { ok: false, reason: "not_over" };
  if (await repo.findRun(deps.db, month)) return { ok: false, reason: "already_closed" };
  const live = await livePayroll(deps.db, month);
  const unpriced = live.lines.reduce((sum, line) => sum + line.unpriced, 0);
  try {
    await deps.transact(async (tx) => {
      const id = await repo.insertRun(tx, {
        month,
        totalVnd: live.totalVnd,
        closedById: session.user.id,
        at: deps.now(),
        lines: live.lines.map((line) => ({
          teacherId: line.teacherId,
          sessions: line.sessions,
          minutes: line.minutes,
          unpriced: line.unpriced,
          amountVnd: line.amountVnd,
        })),
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "payroll.closed",
        resource: { type: "PayrollRun", id },
        metadata: {
          month: monthKey(month),
          teachers: live.lines.length,
          totalVnd: live.totalVnd,
          unpriced,
        },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "already_closed" };
    throw error;
  }
  return { ok: true, totalVnd: live.totalVnd, teachers: live.lines.length };
}

/** [VI] Kết quả mở lại. / [EN] Reopen outcome. */
export type ReopenPayrollResult = { ok: true } | PayrollFailure;

/**
 * [VI] Chủ TT mở lại tháng đã chốt để tính lại (ví dụ Giáo vụ bỏ xác nhận một buổi sai). Ghi audit (tháng, tổng cũ).
 * [EN] An owner reopens a closed month to recompute (e.g. staff unconfirmed a wrong session). Audited (month, old
 *      total).
 * @req 3J, 7
 */
export async function reopenPayroll(
  deps: PayrollDeps,
  session: SessionView,
  month: Date,
): Promise<ReopenPayrollResult> {
  if (!can(toActor(session, deps.now()), "payroll.manage").allowed) {
    return { ok: false, reason: "forbidden" };
  }
  const run = await repo.findRun(deps.db, month);
  if (!run) return { ok: false, reason: "not_closed" };
  return deps.transact(async (tx) => {
    const deleted = await repo.deleteRun(tx, month);
    if (deleted === 0) return { ok: false as const, reason: "not_closed" as const };
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "payroll.reopened",
      resource: { type: "PayrollRun", id: run.id },
      metadata: { month: monthKey(month), totalVnd: run.totalVnd },
    });
    return { ok: true as const };
  });
}

/** [VI] Lương của chính GV. / [EN] A teacher's own pay. */
export interface MyPayroll {
  month: Date;
  line: PayLineView | null;
  /** [VI] Số đã chốt của tháng này (null nếu chưa chốt). / [EN] This month's frozen amount (null if open). */
  closedVnd: number | null;
  running: boolean;
  history: { month: Date; sessions: number; minutes: number; amountVnd: number }[];
}

/**
 * [VI] GV xem lương của mình một tháng (các buổi đã xác nhận, đơn giá, số tiền; số đã chốt nếu có) và các tháng đã
 *      chốt. Không phải GV thì null.
 * [EN] A teacher's own pay for one month (confirmed sessions, rates, amounts; the frozen amount if closed) plus closed
 *      months. Null for non-teachers.
 * @req 3J, 7
 */
export async function myPayroll(
  deps: PayrollDeps,
  session: SessionView,
  month: Date,
): Promise<MyPayroll | null> {
  if (!session.user.roles.includes("TEACHER")) return null;
  const actor = toActor(session, deps.now());
  if (!can(actor, "payroll.view", { ownerUserId: session.user.id }).allowed) return null;
  const teacherId = await teacherIdOfUser(deps.db, session.user.id);
  if (!teacherId) return null;
  const [live, history] = await Promise.all([
    livePayroll(deps.db, month, teacherId),
    repo.linesOfTeacher(deps.db, teacherId, HISTORY_LIMIT),
  ]);
  const closed = history.find((row) => row.month.getTime() === month.getTime());
  return {
    month,
    line: live.lines[0] ?? null,
    closedVnd: closed ? closed.amountVnd : null,
    running: !canCloseMonth(month, deps.now()),
    history: history.map((row) => ({
      month: row.month,
      sessions: row.sessions,
      minutes: row.minutes,
      amountVnd: row.amountVnd,
    })),
  };
}
