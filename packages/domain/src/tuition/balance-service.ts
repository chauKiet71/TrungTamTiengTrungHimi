/**
 * [VI] Sổ số dư và tất toán khi rời lớp (mục R, G2-21). Mọi thay đổi số dư đều là một bút toán có loại và mã tham chiếu
 *      (unique), không sửa số dư trực tiếp:
 *      - `settlementPreview`/`settleEnrollment`: quy phần chưa học của khoản thu cũ ra tiền. Khoản thu chỉ còn
 *        max(đã đóng, đã dùng) bằng một dòng giảm "Tất toán khi rời lớp"; tiền đã đóng dư vào số dư.
 *      - `billFromBalance`: tạo khoản thu cho lớp mới; đợt 1 trừ thẳng từ số dư (biên nhận, cách đóng "Trừ số dư"),
 *        phần còn thiếu chia đợt như thường.
 *      - `studentBalance`, `balanceLedger`: số dư và lịch sử cho Giáo vụ, Chủ TT và chính HV.
 *      academic gọi các hàm ghi trong transaction của nó (academic ở tầng trên tuition).
 * [EN] The balance ledger and leaving-class settlement (section R, G2-21). Every balance change is an entry with a kind
 *      and a reference (unique); balances are never edited directly:
 *      - `settlementPreview`/`settleEnrollment`: turns the unused part of the old charge into money. The charge keeps
 *        max(paid, used) through a "settlement" discount line; money paid beyond that goes to the balance.
 *      - `billFromBalance`: bills the new class; installment 1 is paid straight from the balance (receipt, method
 *        "balance"), the rest is split into installments as usual.
 *      - `studentBalance`, `balanceLedger`: the balance and its history for staff, owners and the student.
 *      academic calls the writers inside its own transaction (academic sits above tuition).
 * @req R, I.2
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { toActor, type SessionView } from "../accounts";
import { emitEvent } from "../kernel/events";
import type { DbClient, TxClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { classSessions } from "../schedule";
import { studentBriefs, studentIdOfUser } from "../students";
import { shiftPlanOffHolidays } from "./holiday-service";
import * as repo from "./repo";
import {
  installmentPlan,
  sessionCounts,
  settlementOf,
  spreadDiscount,
  type BalanceEntryKindId,
} from "./rules";
import { loadSettings, type TuitionDeps } from "./service";

/** [VI] Người bấm. / [EN] The acting user. */
export interface MoneyActor {
  userId: string;
  role: Role;
}

/** [VI] Kết quả tất toán một lượt học. / [EN] The settlement of one enrollment. */
export interface EnrollmentSettlement {
  chargeId: string | null;
  amountVnd: number;
  paidVnd: number;
  plannedSessions: number;
  usedSessions: number;
  sessionsRemaining: number;
  sessionPriceVnd: number;
  consumedVnd: number;
  creditVnd: number;
  owedVnd: number;
  reduceVnd: number;
}

/** [VI] Khoản thu đổi giữa lúc đọc và lúc ghi. / [EN] The charge changed between read and write. */
export class SettlementConflict extends Error {
  constructor() {
    super("[tuition] khoản thu vừa đổi / charge changed");
    this.name = "SettlementConflict";
  }
}

/**
 * [VI] Tính tất toán của một lượt học mà không ghi gì (để hiện trước khi bấm). Chưa có khoản thu (lớp chưa mở, HV nhập
 *      kèm công nợ đầu kỳ) hoặc khoản thu đã hủy thì tiền = 0, vẫn đếm buổi từ ngày vào lớp.
 * [EN] Computes an enrollment's settlement without writing (shown before confirming). No charge (class not opened,
 *      imported with opening debt) or a void charge means zero money; sessions still count from the join day.
 * @req R
 */
export async function settlementPreview(
  db: DbClient | TxClient,
  input: { enrollmentId: string; classId: string; joinedOn: Date; at: Date },
): Promise<EnrollmentSettlement> {
  const ref = await repo.findChargeByEnrollment(db, input.enrollmentId);
  const charge = ref ? await repo.findCharge(db, ref.id) : null;
  const live = charge && charge.status !== "VOID" ? charge : null;
  const from = live ? live.billedFrom : input.joinedOn;
  const counts = sessionCounts(await classSessions(db, input.classId), from, input.at);
  const amountVnd = live?.amountVnd ?? 0;
  const paidVnd = live?.paidVnd ?? 0;
  const result = settlementOf({
    amountVnd,
    paidVnd,
    plannedSessions: counts.planned,
    usedSessions: counts.used,
  });
  return {
    chargeId: live?.id ?? null,
    amountVnd,
    paidVnd,
    plannedSessions: counts.planned,
    usedSessions: Math.min(counts.used, counts.planned),
    sessionsRemaining: result.sessionsRemaining,
    sessionPriceVnd: result.sessionPriceVnd,
    consumedVnd: result.consumedVnd,
    creditVnd: result.creditVnd,
    owedVnd: result.owedVnd,
    reduceVnd: result.reduceVnd,
  };
}

/** [VI] Loại bút toán ghi có khi rời lớp. / [EN] Credit kinds written when leaving a class. */
export type SettleKind = "TRANSFER_CREDIT" | "RESERVATION_HOLD" | "WITHDRAWAL_CREDIT";

/**
 * [VI] Tất toán khoản thu của lượt học đang rời: giảm phần chưa học (dòng "Tất toán khi rời lớp"; chưa đóng đồng nào và
 *      chưa học buổi nào thì hủy khoản thu), ghi có phần đã đóng dư vào số dư (loại `kind`, mã `refId`). Ghi audit.
 * [EN] Settles the charge of the enrollment being left: removes the unused part (a "settlement" line; nothing paid and
 *      nothing held voids the charge) and credits money paid beyond use to the balance (kind `kind`, ref `refId`).
 *      Audited.
 * @req R
 */
export async function settleEnrollment(
  tx: TxClient,
  input: {
    enrollmentId: string;
    classId: string;
    studentId: string;
    joinedOn: Date;
    kind: SettleKind;
    refId: string;
    by: MoneyActor;
    at: Date;
  },
): Promise<EnrollmentSettlement> {
  const result = await settlementPreview(tx, input);
  if (result.chargeId && result.reduceVnd > 0) {
    const charge = await repo.findCharge(tx, result.chargeId);
    if (!charge || charge.status !== "OPEN") throw new SettlementConflict();
    if (result.paidVnd === 0 && result.consumedVnd === 0) {
      const voided = await repo.voidCharge(tx, charge.id, {
        at: input.at,
        byId: input.by.userId,
        reason: "Rời lớp trước buổi học đầu tiên (chuyển lớp, bảo lưu hoặc nghỉ học).",
      });
      if (voided === 0) throw new SettlementConflict();
    } else {
      const spread = spreadDiscount(charge.installments, result.reduceVnd);
      if (!spread) throw new SettlementConflict();
      if ((await repo.discountCharge(tx, charge, result.reduceVnd)) === 0) {
        throw new SettlementConflict();
      }
      for (const item of charge.installments) {
        const amount = spread.get(item.id);
        if (amount !== undefined) await repo.setInstallmentAmount(tx, item, amount, input.at);
      }
      await repo.insertDiscount(tx, {
        chargeId: charge.id,
        kind: "SETTLEMENT",
        amountVnd: result.reduceVnd,
        note: null,
        appliedById: input.by.userId,
        approvalId: null,
      });
    }
  }
  if (result.creditVnd > 0) {
    await repo.insertBalanceEntry(tx, {
      studentId: input.studentId,
      kind: input.kind,
      amountVnd: result.creditVnd,
      sessions: result.sessionsRemaining,
      refId: input.refId,
      createdById: input.by.userId,
    });
  }
  await recordAudit(tx, {
    actor: { kind: "user", userId: input.by.userId, role: input.by.role },
    action: "charge.settled",
    resource: { type: "Enrollment", id: input.enrollmentId },
    metadata: {
      kind: input.kind,
      refId: input.refId,
      ...(result.chargeId ? { chargeId: result.chargeId } : {}),
      reduceVnd: result.reduceVnd,
      creditVnd: result.creditVnd,
      sessionsRemaining: result.sessionsRemaining,
    },
  });
  return result;
}

/** [VI] Kết quả tạo khoản thu từ số dư. / [EN] Billing-from-balance outcome. */
export interface BalanceBill {
  chargeId: string | null;
  usedVnd: number;
  receiptId: string | null;
}

/**
 * [VI] Tạo khoản thu cho lượt học mới (chuyển lớp, quay lại sau bảo lưu) với giá `costVnd`. Trừ `useVnd` từ số dư vào
 *      đợt 1 (đã đóng đủ ngay, có biên nhận "Trừ số dư", phát `tuitionPayment.recorded`); phần còn lại chia đợt theo
 *      cài đặt, hạn tính từ hôm nay. Số dư không đủ thì ném lỗi (người gọi đã kiểm trong cùng transaction).
 * [EN] Bills the new enrollment (transfer, resume) at `costVnd`. Takes `useVnd` from the balance into installment 1
 *      (paid at once, a "balance" receipt, emits `tuitionPayment.recorded`); the rest is split per settings, due from
 *      today. Throws when the balance is short (the caller checked in the same transaction).
 * @req R, I.2
 */
export async function billFromBalance(
  tx: TxClient,
  input: {
    enrollmentId: string;
    studentId: string;
    classId: string;
    costVnd: number;
    useVnd: number;
    kind: "TRANSFER_USE" | "RESUME_USE";
    refId: string;
    sessions: number;
    by: MoneyActor;
    at: Date;
  },
): Promise<BalanceBill> {
  if (input.costVnd <= 0) return { chargeId: null, usedVnd: 0, receiptId: null };
  const useVnd = Math.min(Math.max(0, input.useVnd), input.costVnd);
  if (useVnd > (await repo.balanceOf(tx, input.studentId))) {
    throw new Error("[tuition] số dư không đủ / balance too low");
  }
  const settings = await loadSettings(tx);
  const start = vnToday(input.at);
  const topUp = input.costVnd - useVnd;
  const planned = topUp > 0 ? installmentPlan(topUp, start, settings) : [];
  const shifted = settings.shiftDueOnHolidays ? await shiftPlanOffHolidays(tx, planned) : planned;
  const offset = useVnd > 0 ? 1 : 0;
  const plan = [
    ...(useVnd > 0 ? [{ seq: 1, amountVnd: useVnd, dueOn: start }] : []),
    ...shifted.map((row) => ({ ...row, seq: row.seq + offset })),
  ];
  const created = await repo.insertCharge(tx, {
    enrollmentId: input.enrollmentId,
    studentId: input.studentId,
    classId: input.classId,
    listPriceVnd: input.costVnd,
    billedFrom: start,
    plan,
  });
  await recordAudit(tx, {
    actor: { kind: "user", userId: input.by.userId, role: input.by.role },
    action: "charge.created",
    resource: { type: "Charge", id: created.id },
    metadata: {
      enrollmentId: input.enrollmentId,
      classId: input.classId,
      studentId: input.studentId,
      amountVnd: input.costVnd,
      installments: plan.length,
      fromBalanceVnd: useVnd,
    },
  });
  if (useVnd === 0) return { chargeId: created.id, usedVnd: 0, receiptId: null };

  const charge = await repo.findCharge(tx, created.id);
  const first = charge?.installments[0];
  if (!charge || !first) throw new Error("[tuition] thiếu đợt 1 / installment 1 missing");
  if ((await repo.addInstallmentPayment(tx, first, useVnd, input.at)) === 0) {
    throw new SettlementConflict();
  }
  if ((await repo.addChargePayment(tx, charge, useVnd)) === 0) throw new SettlementConflict();
  const payment = await repo.insertPayment(tx, {
    chargeId: charge.id,
    installmentId: first.id,
    studentId: input.studentId,
    amountVnd: useVnd,
    method: "BALANCE",
    receivedAt: input.at,
    recordedById: input.by.userId,
    note: null,
  });
  if (!payment.receipt) throw new Error("[tuition] thiếu biên nhận / receipt missing");
  await repo.insertBalanceEntry(tx, {
    studentId: input.studentId,
    kind: input.kind,
    amountVnd: -useVnd,
    sessions: input.sessions,
    refId: input.refId,
    createdById: input.by.userId,
  });
  const userId = (await studentBriefs(tx, [input.studentId])).get(input.studentId)?.userId;
  if (!userId) throw new Error("[tuition] HV không có tài khoản / student has no account");
  await emitEvent(tx, {
    type: "tuitionPayment.recorded",
    aggregateId: payment.id,
    payload: {
      tuitionPaymentId: payment.id,
      receiptId: payment.receipt.id,
      chargeId: charge.id,
      installmentId: first.id,
      studentId: input.studentId,
      userId,
      amountVnd: useVnd,
      method: "balance",
      installmentStatus: "paid",
    },
    actor: { kind: "user", id: input.by.userId },
    occurredAt: input.at,
  });
  await recordAudit(tx, {
    actor: { kind: "user", userId: input.by.userId, role: input.by.role },
    action: "tuition.balanceUsed",
    resource: { type: "TuitionPayment", id: payment.id },
    metadata: { chargeId: charge.id, amountVnd: useVnd, kind: input.kind, refId: input.refId },
  });
  return { chargeId: charge.id, usedVnd: useVnd, receiptId: payment.receipt.id };
}

/**
 * [VI] Số dư hiện tại (cổng cho academic). / [EN] The current balance (port for academic).
 * @req R
 */
export function studentBalance(db: DbClient | TxClient, studentId: string): Promise<number> {
  return repo.balanceOf(db, studentId);
}

/**
 * [VI] Số dư của nhiều HV (HV chưa có bút toán = 0). / [EN] Balances of several students (no entries = 0).
 * @req R
 */
export async function balancesFor(
  db: DbClient | TxClient,
  studentIds: readonly string[],
): Promise<Map<string, number>> {
  const rows = await repo.balancesOf(db, [...new Set(studentIds)]);
  return new Map(rows.map((row) => [row.studentId, row._sum.amountVnd ?? 0]));
}

/**
 * [VI] Ghi một bút toán (cổng cho academic khi hết hạn bảo lưu: giữ số dư = ghi chú 0đ, hủy số dư = trừ hết).
 * [EN] Writes one entry (port for academic on reservation expiry: keep = a 0đ note, cancel = take it all).
 * @req R, 14.1
 */
export async function writeBalanceEntry(
  tx: TxClient,
  input: {
    studentId: string;
    kind: "EXPIRY_KEEP" | "EXPIRY_CANCEL";
    amountVnd: number;
    refId: string;
    by: MoneyActor | null;
  },
): Promise<void> {
  await repo.insertBalanceEntry(tx, {
    studentId: input.studentId,
    kind: input.kind,
    amountVnd: input.amountVnd,
    sessions: 0,
    refId: input.refId,
    createdById: input.by?.userId ?? null,
  });
}

/** [VI] Một bút toán để hiện. / [EN] A ledger entry for display. */
export interface LedgerEntryView {
  id: string;
  kind: BalanceEntryKindId;
  amountVnd: number;
  sessions: number;
  createdAt: Date;
}

/** [VI] Số dư kèm lịch sử. / [EN] A balance with its history. */
export interface BalanceLedgerView {
  studentId: string;
  balanceVnd: number;
  entries: LedgerEntryView[];
}

/** [VI] Số bút toán hiện tối đa. / [EN] Most entries shown. */
export const LEDGER_TAKE = 30;

/**
 * [VI] Số dư và lịch sử bút toán: Chủ TT, Giáo vụ xem mọi HV; HV chỉ xem của mình (bỏ trống `studentId`).
 * [EN] The balance and its entries: owners and staff see any student; a student sees only their own (no `studentId`).
 * @req R, 7
 */
export async function balanceLedger(
  deps: TuitionDeps,
  session: SessionView,
  input: { studentId?: string },
): Promise<{ ok: true; view: BalanceLedgerView } | { ok: false; reason: "forbidden" }> {
  const actor = toActor(session, deps.now());
  const isAdmin = can(actor, "charge.manage").allowed;
  let studentId: string | null = null;
  if (isAdmin && input.studentId) studentId = input.studentId;
  else if (session.user.roles.includes("STUDENT")) {
    // [VI] G2-11: số dư do chuyển lớp, bảo lưu sinh ra; ma trận "academic.view" cho HV xem của mình.
    // [EN] G2-11: the balance comes from transfers and reservations; "academic.view" lets a student see their own.
    const own = await studentIdOfUser(deps.db, session.user.id);
    if (own && can(actor, "academic.view", { ownerUserId: session.user.id }).allowed)
      studentId = own;
  }
  if (!studentId) return { ok: false, reason: "forbidden" };
  const [balanceVnd, rows] = await Promise.all([
    repo.balanceOf(deps.db, studentId),
    repo.ledgerOf(deps.db, studentId, LEDGER_TAKE),
  ]);
  return {
    ok: true,
    view: {
      studentId,
      balanceVnd,
      entries: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        amountVnd: row.amountVnd,
        sessions: row.sessions,
        createdAt: row.createdAt,
      })),
    },
  };
}
