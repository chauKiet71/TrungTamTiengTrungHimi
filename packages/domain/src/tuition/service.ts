/**
 * [VI] Học phí lõi (I.1–I.3, G2-07):
 *      - Tự tạo khoản thu và các đợt khi HV vào lớp đang học (`enrollment.added`, `billing=auto`) hoặc khi lớp "Đang
 *        tuyển" mở (`class.opened`). Giá gốc = học phí của lớp; HV nhập kèm công nợ đầu kỳ (`billing=none`) không bị thu.
 *      - Chủ TT, Giáo vụ: xem công nợ, ghi nhận tiền mặt (kèm biên nhận, phát `tuitionPayment.recorded`), gia hạn đợt,
 *        giảm giá trong mức cho phép. Giảm vượt mức và hủy khoản thu: Giáo vụ đề xuất, Chủ TT duyệt.
 *      - HV chỉ xem khoản thu, khoản đóng và biên nhận của mình.
 *      Mọi thao tác đổi tiền đều ghi audit và dùng UPDATE có điều kiện để chống ghi đè.
 * [EN] Core tuition (I.1–I.3, G2-07):
 *      - Creates the charge and installments when a student joins a running class (`enrollment.added`,
 *        `billing=auto`) or when a recruiting class opens (`class.opened`). List price = the class fee; imports carrying
 *        opening debt (`billing=none`) are never billed.
 *      - Owners and staff: see debts, record cash (with a receipt, emitting `tuitionPayment.recorded`), extend due
 *        dates, discount within the limit. Over-limit discounts and voids: staff propose, owners approve.
 *      - Students see only their own charges, payments and receipts.
 *      Every money change is audited and guarded by conditional UPDATEs.
 * @req I.1, I.2, I.3, Q, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can, type Actor } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import {
  billableEnrollmentsOf,
  classNamesById,
  enrollmentBillingFacts,
  type EnrollmentBillingFacts,
} from "../classes";
import { PermanentError } from "../kernel/consumers";
import { emitEvent } from "../kernel/events";
import { parseVndAmount } from "../kernel/money";
import { isUniqueViolation, type DbClient, type Transact, type TxClient } from "../kernel/runtime";
import { parseIsoDate, vnToday } from "../kernel/vn";
import { searchStudentBriefs, studentBriefs, studentIdOfUser } from "../students";
import { shiftPlanOffHolidays } from "./holiday-service";
import * as repo from "./repo";
import {
  TUITION_DEFAULTS,
  TUITION_LIMITS,
  billingStart,
  chargeState,
  extensionIssue,
  installmentPlan,
  installmentState,
  isDiscountKind,
  paymentIssue,
  receiptCode,
  spreadDiscount,
  vndInWords,
  withinStaffLimit,
  type ChargeDiscountKindId,
  type ChargeState,
  type DiscountKindId,
  type ExtensionIssue,
  type InstallmentState,
  type PaymentIssue,
  type TuitionSettingsData,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface TuitionDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

const Uuid = z.uuid();
const isUuid = (value: string) => Uuid.safeParse(value).success;

/** [VI] Lý do thất bại. / [EN] Failure reasons. */
export type TuitionFailureReason =
  | "forbidden"
  | "not_found"
  | "conflict"
  | "closed"
  | "cash_disabled"
  | "kind_invalid"
  | "reason_required"
  | "note_too_long"
  | "has_payments"
  | "pending_exists"
  | PaymentIssue
  | ExtensionIssue;

/** [VI] Kết quả thất bại chung. / [EN] A shared failure result. */
export interface TuitionFailure {
  ok: false;
  reason: TuitionFailureReason;
}

const fail = (reason: TuitionFailureReason): TuitionFailure => ({ ok: false, reason });

// ───────────── Cài đặt / Settings ─────────────

/**
 * [VI] Đọc cài đặt học phí; chưa lưu lần nào thì dùng mặc định.
 * [EN] Reads the tuition settings; defaults when never saved.
 * @req I.1
 */
export async function loadSettings(db: DbClient | TxClient): Promise<TuitionSettingsData> {
  const row = await repo.findSettings(db);
  if (!row) return TUITION_DEFAULTS;
  return {
    installmentCount: row.installmentCount,
    firstDueDays: row.firstDueDays,
    installmentGapDays: row.installmentGapDays,
    staffDiscountMaxPercent: row.staffDiscountMaxPercent,
    payOncePercent: row.payOncePercent,
    siblingPercent: row.siblingPercent,
    returningPercent: row.returningPercent,
    reminderDaysBefore: row.reminderDaysBefore,
    reminderHour: row.reminderHour,
    cashEnabled: row.cashEnabled,
    onlineEnabled: row.onlineEnabled,
    shiftDueOnHolidays: row.shiftDueOnHolidays,
  };
}

/** [VI] Tóm tắt một đợt cho module khác (payments, G2-15). / [EN] An installment summary for other modules (G2-15). */
export interface InstallmentBrief {
  id: string;
  chargeId: string;
  studentId: string;
  classId: string;
  className: string;
  seq: number;
  /** [VI] Số đợt của khoản thu. / [EN] Installments in the charge. */
  count: number;
  amountVnd: number;
  paidVnd: number;
  remainingVnd: number;
  dueOn: Date;
  chargeStatus: "OPEN" | "PAID" | "VOID";
}

/**
 * [VI] Một đợt kèm khoản thu và tên lớp; mã sai hoặc không có thì null. Bên gọi tự kiểm quyền.
 * [EN] One installment with its charge and class name; null for a bad or unknown id. The caller checks access.
 * @req I.5
 */
export async function installmentBrief(
  db: DbClient | TxClient,
  installmentId: string,
): Promise<InstallmentBrief | null> {
  if (!isUuid(installmentId)) return null;
  const row = await repo.findInstallment(db, installmentId);
  if (!row) return null;
  const names = await classNamesById(db, [row.charge.classId]);
  return {
    id: row.id,
    chargeId: row.charge.id,
    studentId: row.charge.studentId,
    classId: row.charge.classId,
    className: names.get(row.charge.classId) ?? "",
    seq: row.seq,
    count: row.charge.installments.length,
    amountVnd: row.amountVnd,
    paidVnd: row.paidVnd,
    remainingVnd: Math.max(0, row.amountVnd - row.paidVnd),
    dueOn: row.dueOn,
    chargeStatus: row.charge.status,
  };
}

/**
 * [VI] Còn khoản thu đang nợ nào không (G2-17 dùng để quyết định cảnh báo mất webhook SePay).
 * [EN] Whether any charge is still open (G2-17 uses it to decide the missing-SePay-webhook alert).
 * @req I.5, 9.1
 */
export async function hasOpenCharges(db: DbClient): Promise<boolean> {
  return (await repo.anyOpenCharge(db)) !== null;
}

// ───────────── Tạo khoản thu từ sự kiện / Billing from events ─────────────

/** [VI] Kết quả tạo khoản thu. / [EN] Billing outcome. */
export type BillOutcome = "created" | "exists" | "skipped";

async function billFacts(tx: TxClient, facts: EnrollmentBillingFacts): Promise<BillOutcome> {
  // [VI] Lớp còn "Đang tuyển" thì chờ `class.opened`; HV nhập kèm công nợ đầu kỳ không thu trùng.
  // [EN] A recruiting class waits for `class.opened`; imports with opening debt are not billed twice.
  if (!facts.active || !facts.autoBilling || !facts.classActive || facts.tuitionVnd <= 0) {
    return "skipped";
  }
  if (await repo.findChargeByEnrollment(tx, facts.enrollmentId)) return "exists";
  const settings = await loadSettings(tx);
  const start = billingStart(facts.openedOn, facts.joinedOn);
  const planned = installmentPlan(facts.tuitionVnd, start, settings);
  // [VI] G2-19: hạn rơi vào ngày nghỉ thì lùi ngay khi tạo. / [EN] G2-19: shift due dates off days off at creation.
  const plan = settings.shiftDueOnHolidays ? await shiftPlanOffHolidays(tx, planned) : planned;
  const charge = await repo.insertCharge(tx, {
    enrollmentId: facts.enrollmentId,
    studentId: facts.studentId,
    classId: facts.classId,
    listPriceVnd: facts.tuitionVnd,
    billedFrom: start,
    plan,
  });
  await recordAudit(tx, {
    actor: { kind: "system", job: "tuition.createCharge" },
    action: "charge.created",
    resource: { type: "Charge", id: charge.id },
    metadata: {
      enrollmentId: facts.enrollmentId,
      classId: facts.classId,
      studentId: facts.studentId,
      amountVnd: facts.tuitionVnd,
      installments: plan.length,
    },
  });
  return "created";
}

/**
 * [VI] Tạo khoản thu cho một lượt xếp lớp (consumer `tuition.createCharge`). Đã có thì thôi; lớp chưa mở, lượt đã rời
 *      hoặc `billing=none` thì bỏ qua. Chạy trong transaction của consumer.
 * [EN] Bills one enrollment (consumer `tuition.createCharge`). No-op when already billed; skips recruiting classes,
 *      ended enrollments and `billing=none`. Runs inside the consumer's transaction.
 * @req I.2, Q, T
 */
export async function billEnrollment(tx: TxClient, enrollmentId: string): Promise<BillOutcome> {
  const facts = await enrollmentBillingFacts(tx, enrollmentId);
  if (!facts) throw new PermanentError("enrollment_missing");
  return billFacts(tx, facts);
}

/**
 * [VI] Lớp vừa mở: tạo khoản thu cho mọi HV đang học, tự tính phí, chưa có khoản thu (consumer
 *      `tuition.billOpenedClass`). Trả số khoản thu mới.
 * [EN] A class just opened: bills every active auto-billed enrollment without a charge (consumer
 *      `tuition.billOpenedClass`). Returns how many charges were created.
 * @req I.2, Q
 */
export async function billOpenedClass(tx: TxClient, classId: string): Promise<number> {
  const enrollments = await billableEnrollmentsOf(tx, classId);
  if (enrollments.length === 0) return 0;
  const charged = new Set(
    (
      await repo.chargedEnrollments(
        tx,
        enrollments.map((row) => row.enrollmentId),
      )
    ).map((row) => row.enrollmentId),
  );
  let created = 0;
  for (const facts of enrollments) {
    if (charged.has(facts.enrollmentId)) continue;
    if ((await billFacts(tx, facts)) === "created") created += 1;
  }
  return created;
}

// ───────────── Người xem / Viewer ─────────────

interface Viewer {
  actor: Actor;
  userId: string;
  role: Role;
  isOwner: boolean;
  isAdmin: boolean;
  studentId: string | null;
}

async function viewerOf(deps: TuitionDeps, session: SessionView): Promise<Viewer> {
  const roles = session.user.roles;
  const role = roles[0];
  if (!role) throw new Error("[tuition] phiên không có vai trò / session without a role");
  const actor = toActor(session, deps.now());
  return {
    actor,
    userId: session.user.id,
    role,
    isOwner: roles.includes("OWNER"),
    isAdmin: can(actor, "charge.manage").allowed,
    studentId: roles.includes("STUDENT") ? await studentIdOfUser(deps.db, session.user.id) : null,
  };
}

const auditActor = (viewer: Viewer) => ({
  kind: "user" as const,
  userId: viewer.userId,
  role: viewer.role,
});

// ───────────── Dạng hiện / Views ─────────────

/** [VI] Một đợt để hiện. / [EN] An installment for display. */
export interface InstallmentView {
  id: string;
  seq: number;
  amountVnd: number;
  paidVnd: number;
  remainingVnd: number;
  dueOn: Date;
  originalDueOn: Date;
  extendedCount: number;
  paidAt: Date | null;
  state: InstallmentState;
}

/** [VI] Một khoản thu để hiện. / [EN] A charge for display. */
export interface ChargeView {
  id: string;
  studentId: string;
  classId: string;
  className: string;
  listPriceVnd: number;
  discountVnd: number;
  amountVnd: number;
  paidVnd: number;
  remainingVnd: number;
  state: ChargeState;
  billedFrom: Date;
  createdAt: Date;
  voidedAt: Date | null;
  voidReason: string | null;
  installments: InstallmentView[];
  /** [VI] Đợt chưa đóng đủ gần hạn nhất. / [EN] The nearest unpaid installment. */
  next: InstallmentView | null;
}

function installmentView(row: repo.InstallmentRow, today: Date): InstallmentView {
  return {
    id: row.id,
    seq: row.seq,
    amountVnd: row.amountVnd,
    paidVnd: row.paidVnd,
    remainingVnd: Math.max(0, row.amountVnd - row.paidVnd),
    dueOn: row.dueOn,
    originalDueOn: row.originalDueOn,
    extendedCount: row.extendedCount,
    paidAt: row.paidAt,
    state: installmentState(row, today),
  };
}

function chargeView(row: repo.ChargeRow, className: string, today: Date): ChargeView {
  const installments = row.installments.map((item) => installmentView(item, today));
  const unpaid = installments
    .filter((item) => item.state !== "paid")
    .sort((a, b) => a.dueOn.getTime() - b.dueOn.getTime() || a.seq - b.seq);
  return {
    id: row.id,
    studentId: row.studentId,
    classId: row.classId,
    className,
    listPriceVnd: row.listPriceVnd,
    discountVnd: row.discountVnd,
    amountVnd: row.amountVnd,
    paidVnd: row.paidVnd,
    remainingVnd: row.status === "VOID" ? 0 : Math.max(0, row.amountVnd - row.paidVnd),
    state: chargeState(row, row.installments, today),
    billedFrom: row.billedFrom,
    createdAt: row.createdAt,
    voidedAt: row.voidedAt,
    voidReason: row.voidReason,
    installments,
    next: row.status === "OPEN" ? (unpaid[0] ?? null) : null,
  };
}

async function chargeViews(
  deps: TuitionDeps,
  rows: readonly repo.ChargeRow[],
): Promise<ChargeView[]> {
  const today = vnToday(deps.now());
  const names = await classNamesById(
    deps.db,
    rows.map((row) => row.classId),
  );
  return rows.map((row) => chargeView(row, names.get(row.classId) ?? "—", today));
}

/** [VI] Cách đóng. / [EN] Payment method. */
export type PaymentMethodId = "CASH" | "BANK_TRANSFER" | "BALANCE";

/** [VI] Một khoản đóng để hiện. / [EN] A payment for display. */
export interface PaymentView {
  id: string;
  chargeId: string;
  className: string;
  installmentSeq: number;
  amountVnd: number;
  method: PaymentMethodId;
  receivedAt: Date;
  receiptId: string | null;
  receiptCode: string | null;
  recordedByName: string | null;
  /** [VI] Ghi chú nội bộ; HV không thấy. / [EN] Internal note; hidden from students. */
  note: string | null;
}

type PaymentRow = Awaited<ReturnType<typeof repo.paymentsOfCharge>>[number];

async function paymentViews(
  deps: TuitionDeps,
  rows: readonly PaymentRow[],
  classNames: Map<string, string>,
  staffView: boolean,
): Promise<PaymentView[]> {
  const people = staffView
    ? await userDisplayNames(
        deps.db,
        rows.map((row) => row.recordedById),
      )
    : new Map<string, string>();
  return rows.map((row) => ({
    id: row.id,
    chargeId: row.chargeId,
    className: classNames.get(row.chargeId) ?? "—",
    installmentSeq: row.installment.seq,
    amountVnd: row.amountVnd,
    method: row.method,
    receivedAt: row.receivedAt,
    receiptId: row.receipt?.id ?? null,
    receiptCode: row.receipt ? receiptCode(row.receipt.number) : null,
    recordedByName: row.recordedById ? (people.get(row.recordedById) ?? null) : null,
    note: staffView ? row.note : null,
  }));
}

// ───────────── HV xem học phí / Student view ─────────────

/** [VI] Học phí của HV. / [EN] A student's tuition. */
export interface MyTuitionView {
  /** [VI] Tổng còn phải đóng. / [EN] Total still owed. */
  dueVnd: number;
  overdueVnd: number;
  next: (InstallmentView & { chargeId: string; className: string; count: number }) | null;
  charges: ChargeView[];
  payments: PaymentView[];
}

/** [VI] Kết quả xem học phí của mình. / [EN] Own-tuition result. */
export type MyTuitionResult = { ok: true; view: MyTuitionView } | TuitionFailure;

/**
 * [VI] HV xem các khoản phải đóng, hạn từng đợt, số đã đóng, số còn nợ, lịch sử đóng và biên nhận của mình (I.3).
 *      Khoản thu đã hủy không hiện.
 * [EN] A student sees their charges, installment due dates, paid and owed amounts, payment history and receipts
 *      (I.3). Void charges are hidden.
 * @req I.3, 7
 */
export async function myTuition(deps: TuitionDeps, session: SessionView): Promise<MyTuitionResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.studentId) return fail("forbidden");
  if (!can(viewer.actor, "tuition.view", { ownerUserId: viewer.userId }).allowed) {
    return fail("forbidden");
  }
  const [rows, paymentRows] = await Promise.all([
    repo.chargesOfStudent(deps.db, viewer.studentId),
    repo.paymentsOfStudent(deps.db, viewer.studentId, 100),
  ]);
  const charges = (await chargeViews(deps, rows)).filter((charge) => charge.state !== "void");
  const classOfCharge = new Map(charges.map((charge) => [charge.id, charge.className]));
  const payments = await paymentViews(deps, paymentRows, classOfCharge, false);
  let next: MyTuitionView["next"] = null;
  for (const charge of charges) {
    if (!charge.next) continue;
    if (!next || charge.next.dueOn.getTime() < next.dueOn.getTime()) {
      next = {
        ...charge.next,
        chargeId: charge.id,
        className: charge.className,
        count: charge.installments.length,
      };
    }
  }
  return {
    ok: true,
    view: {
      dueVnd: charges.reduce((sum, charge) => sum + charge.remainingVnd, 0),
      overdueVnd: charges
        .flatMap((charge) => charge.installments)
        .filter((item) => item.state === "overdue")
        .reduce((sum, item) => sum + item.remainingVnd, 0),
      next,
      charges,
      payments,
    },
  };
}

// ───────────── Công nợ / Debts (admin) ─────────────

/** [VI] Các thẻ của trang công nợ. / [EN] Tabs of the debt page. */
export const DEBT_TABS = ["open", "overdue", "paid", "void"] as const;
/** [VI] Một thẻ. / [EN] One tab. */
export type DebtTab = (typeof DEBT_TABS)[number];

/** [VI] Đếm cho thẻ và trang chủ. / [EN] Counts for tabs and the home page. */
export interface TuitionCounts {
  open: number;
  overdue: number;
  paid: number;
  void: number;
  approvals: number;
  outstandingVnd: number;
  overdueVnd: number;
  /** [VI] Đã thu trong tháng này (giờ VN). / [EN] Collected this month (Vietnam time). */
  collectedVnd: number;
  /** [VI] Số khoản đóng trong tháng này. / [EN] Payments this month. */
  collectedCount: number;
  /** [VI] Đã thu tháng trước, để so sánh. / [EN] Collected last month, for comparison. */
  collectedLastMonthVnd: number;
}

/**
 * [VI] Mốc đầu tháng này, đầu tháng trước và đầu tháng sau theo giờ VN (dạng thời điểm UTC).
 * [EN] Starts of this, last and next month in Vietnam time (as UTC instants).
 */
function vnMonthBounds(now: Date): { last: Date; start: Date; next: Date } {
  const offset = 7 * 3_600_000;
  const local = new Date(now.getTime() + offset);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const at = (m: number) => new Date(Date.UTC(year, m, 1) - offset);
  return { last: at(month - 1), start: at(month), next: at(month + 1) };
}

/** [VI] Một dòng công nợ. / [EN] One debt row. */
export interface DebtRow {
  charge: ChargeView;
  studentName: string;
  studentCode: string;
  /** [VI] Loại yêu cầu đang chờ duyệt của khoản thu. / [EN] Pending request kinds on the charge. */
  pending: ("DISCOUNT" | "VOID")[];
}

/** [VI] Danh sách công nợ. / [EN] The debt list. */
export interface DebtList {
  tab: DebtTab;
  search: string;
  rows: DebtRow[];
  total: number;
  page: number;
  pageCount: number;
  counts: TuitionCounts;
}

/** [VI] Kết quả danh sách công nợ. / [EN] Debt list result. */
export type DebtListResult = { ok: true; list: DebtList } | TuitionFailure;

async function countsOf(deps: TuitionDeps): Promise<TuitionCounts> {
  const today = vnToday(deps.now());
  const month = vnMonthBounds(deps.now());
  const [groups, overdue, totals, approvals, thisMonth, lastMonth] = await Promise.all([
    repo.countCharges(deps.db),
    repo.overdueInstallments(deps.db, today),
    repo.openTotals(deps.db),
    repo.countPendingApprovals(deps.db),
    repo.paymentTotalBetween(deps.db, month.start, month.next),
    repo.paymentTotalBetween(deps.db, month.last, month.start),
  ]);
  const byStatus = new Map(groups.map((group) => [group.status, group._count._all]));
  return {
    open: byStatus.get("OPEN") ?? 0,
    overdue: new Set(overdue.map((row) => row.chargeId)).size,
    paid: byStatus.get("PAID") ?? 0,
    void: byStatus.get("VOID") ?? 0,
    approvals,
    outstandingVnd: (totals._sum.amountVnd ?? 0) - (totals._sum.paidVnd ?? 0),
    overdueVnd: overdue.reduce((sum, row) => sum + (row.amountVnd - row.paidVnd), 0),
    collectedVnd: thisMonth._sum.amountVnd ?? 0,
    collectedCount: thisMonth._count._all,
    collectedLastMonthVnd: lastMonth._sum.amountVnd ?? 0,
  };
}

/**
 * [VI] Số liệu học phí cho trang chủ Chủ TT, Giáo vụ: còn nợ, quá hạn, chờ duyệt, tổng còn phải thu, đã thu tháng này
 *      và tháng trước (giờ VN). Người khác null.
 * [EN] Tuition figures for the owner/staff home: open, overdue, pending approvals, total owed, collected this and last
 *      month (Vietnam time). Others get null.
 * @req I.2, 10
 */
export async function tuitionCounts(
  deps: TuitionDeps,
  session: SessionView,
): Promise<TuitionCounts | null> {
  const viewer = await viewerOf(deps, session);
  return viewer.isAdmin ? countsOf(deps) : null;
}

/** [VI] Tiền thu và hoàn của một khoảng thời gian. / [EN] Money in and out for one period. */
export interface CashFlow {
  from: Date;
  to: Date;
  collectedVnd: number;
  payments: number;
  refundedVnd: number;
  refunds: number;
}

/**
 * [VI] Tiền học phí đã thu và tiền đã hoàn của từng khoảng (ví dụ từng tháng) cho báo cáo doanh thu (3L, G6-03). Hàm
 *      nhận DB, không nhận phiên: module gọi phải kiểm `finance.viewReports` trước.
 * [EN] Tuition collected and refunds paid per period (e.g. per month) for the revenue report (3L, G6-03). Takes the DB,
 *      not a session: callers must check `finance.viewReports` first.
 * @req 3L, I.2
 */
export async function cashFlowBetween(
  db: DbClient,
  ranges: readonly { from: Date; to: Date }[],
): Promise<CashFlow[]> {
  return Promise.all(
    ranges.map(async ({ from, to }) => {
      const [paid, refunded] = await Promise.all([
        repo.paymentTotalBetween(db, from, to),
        repo.refundTotalBetween(db, from, to),
      ]);
      return {
        from,
        to,
        collectedVnd: paid._sum.amountVnd ?? 0,
        payments: paid._count._all,
        refundedVnd: refunded._sum.amountVnd ?? 0,
        refunds: refunded._count._all,
      };
    }),
  );
}

/**
 * [VI] Danh sách công nợ cho Chủ TT, Giáo vụ: còn nợ (hạn gần trước), quá hạn, đã đóng đủ, đã hủy; tìm theo tên hoặc mã
 *      HV; 30 dòng một trang.
 * [EN] The debt list for owners and staff: open (nearest due first), overdue, paid, void; search by student name or
 *      code; 30 rows a page.
 * @req I.2, I.4, 7
 */
export async function debtList(
  deps: TuitionDeps,
  session: SessionView,
  input: { tab?: string; search?: string; page?: number },
): Promise<DebtListResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  const tab: DebtTab = (DEBT_TABS as readonly string[]).includes(input.tab ?? "")
    ? (input.tab as DebtTab)
    : "open";
  const search = (input.search ?? "").trim().slice(0, 64);
  const studentIds =
    search.length >= 2
      ? (await searchStudentBriefs(deps.db, search, 50)).map((student) => student.id)
      : null;
  const size = TUITION_LIMITS.pageSize;
  const wanted = Math.max(1, Math.floor(input.page ?? 1));
  let charges: ChargeView[];
  let total: number;
  if (studentIds?.length === 0) {
    charges = [];
    total = 0;
  } else if (tab === "open" || tab === "overdue") {
    const all = (
      await chargeViews(
        deps,
        await repo.openCharges(deps.db, studentIds, TUITION_LIMITS.maxOpenScan),
      )
    )
      .filter((charge) => tab === "open" || charge.state === "overdue")
      .sort(
        (a, b) =>
          (a.next?.dueOn.getTime() ?? Infinity) - (b.next?.dueOn.getTime() ?? Infinity) ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      );
    total = all.length;
    charges = all.slice((wanted - 1) * size, wanted * size);
  } else {
    const [rows, count] = await repo.closedCharges(
      deps.db,
      tab === "paid" ? "PAID" : "VOID",
      studentIds,
      { skip: (wanted - 1) * size, take: size },
    );
    charges = await chargeViews(deps, rows);
    total = count;
  }
  const [students, pending, counts] = await Promise.all([
    studentBriefs(
      deps.db,
      charges.map((charge) => charge.studentId),
    ),
    repo.chargesWithPending(
      deps.db,
      charges.map((charge) => charge.id),
    ),
    countsOf(deps),
  ]);
  const pendingOf = new Map<string, ("DISCOUNT" | "VOID")[]>();
  for (const row of pending)
    pendingOf.set(row.chargeId, [...(pendingOf.get(row.chargeId) ?? []), row.kind]);
  return {
    ok: true,
    list: {
      tab,
      search,
      rows: charges.map((charge) => ({
        charge,
        studentName: students.get(charge.studentId)?.fullName ?? "—",
        studentCode: students.get(charge.studentId)?.code ?? "",
        pending: pendingOf.get(charge.id) ?? [],
      })),
      total,
      page: Math.min(wanted, Math.max(1, Math.ceil(total / size))),
      pageCount: Math.max(1, Math.ceil(total / size)),
      counts,
    },
  };
}

// ───────────── Yêu cầu duyệt / Approvals ─────────────

/** [VI] Một yêu cầu duyệt để hiện. / [EN] An approval request for display. */
export interface ApprovalView {
  id: string;
  kind: "DISCOUNT" | "VOID";
  status: "PENDING" | "APPROVED" | "REJECTED";
  chargeId: string;
  studentName: string;
  studentCode: string;
  className: string;
  discountKind: ChargeDiscountKindId | null;
  amountVnd: number | null;
  /** [VI] Tổng giảm sau khi duyệt, tính theo % giá gốc. / [EN] Total discount after approval, as % of list price. */
  percentAfter: number | null;
  listPriceVnd: number;
  reason: string;
  requestedByName: string;
  requestedAt: Date;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
}

async function approvalViews(
  deps: TuitionDeps,
  rows: readonly repo.ApprovalRow[],
): Promise<ApprovalView[]> {
  if (rows.length === 0) return [];
  const charges = (
    await Promise.all(
      [...new Set(rows.map((row) => row.chargeId))].map((id) => repo.findCharge(deps.db, id)),
    )
  ).filter((row): row is repo.ChargeRow => row !== null);
  const chargeOf = new Map(charges.map((row) => [row.id, row]));
  const [students, classes, people] = await Promise.all([
    studentBriefs(
      deps.db,
      charges.map((row) => row.studentId),
    ),
    classNamesById(
      deps.db,
      charges.map((row) => row.classId),
    ),
    userDisplayNames(deps.db, [
      ...rows.map((row) => row.requestedById),
      ...rows.map((row) => row.decidedById),
    ]),
  ]);
  return rows.flatMap((row) => {
    const charge = chargeOf.get(row.chargeId);
    if (!charge) return [];
    const student = students.get(charge.studentId);
    return [
      {
        id: row.id,
        kind: row.kind,
        status: row.status,
        chargeId: row.chargeId,
        studentName: student?.fullName ?? "—",
        studentCode: student?.code ?? "",
        className: classes.get(charge.classId) ?? "—",
        discountKind: row.discountKind,
        amountVnd: row.amountVnd,
        percentAfter:
          row.kind === "DISCOUNT" && row.amountVnd !== null && charge.listPriceVnd > 0
            ? Math.round(
                ((charge.discountVnd + (row.status === "PENDING" ? row.amountVnd : 0)) * 1000) /
                  charge.listPriceVnd,
              ) / 10
            : null,
        listPriceVnd: charge.listPriceVnd,
        reason: row.reason,
        requestedByName: people.get(row.requestedById) ?? "—",
        requestedAt: row.requestedAt,
        decidedByName: row.decidedById ? (people.get(row.decidedById) ?? null) : null,
        decidedAt: row.decidedAt,
        decisionNote: row.decisionNote,
      },
    ];
  });
}

/** [VI] Hàng chờ duyệt. / [EN] The approval queue. */
export type ApprovalQueueResult =
  { ok: true; rows: ApprovalView[]; canDecide: boolean } | TuitionFailure;

/**
 * [VI] Các yêu cầu đang chờ duyệt (cũ trước). Chủ TT duyệt được; Giáo vụ chỉ xem.
 * [EN] Pending requests, oldest first. Owners can decide; staff only see them.
 * @req I.1, I.2
 */
export async function approvalQueue(
  deps: TuitionDeps,
  session: SessionView,
): Promise<ApprovalQueueResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  const rows = await approvalViews(deps, await repo.pendingApprovals(deps.db, 100));
  return { ok: true, rows, canDecide: can(viewer.actor, "charge.voidApprove").allowed };
}

// ───────────── Chi tiết khoản thu / Charge detail ─────────────

/** [VI] Một lần giảm giá để hiện. / [EN] A discount for display. */
export interface DiscountView {
  id: string;
  kind: ChargeDiscountKindId;
  amountVnd: number;
  note: string | null;
  appliedByName: string;
  createdAt: Date;
}

/** [VI] Chi tiết khoản thu cho Chủ TT, Giáo vụ. / [EN] Charge detail for owners and staff. */
export interface ChargeDetailView {
  charge: ChargeView;
  student: { id: string; fullName: string; code: string };
  discounts: DiscountView[];
  approvals: ApprovalView[];
  payments: PaymentView[];
  can: {
    recordCash: boolean;
    extend: boolean;
    discount: boolean;
    voidDirect: boolean;
    voidPropose: boolean;
    decide: boolean;
  };
  /** [VI] Giáo vụ còn tự giảm được bao nhiêu. / [EN] How much more staff may discount alone. */
  staffLimitLeftVnd: number;
  staffLimitPercent: number;
  /** [VI] % giảm gợi ý theo loại (G2-12); 0 = không gợi ý. / [EN] Suggested % per discount kind (G2-12); 0 = none. */
  discountPresets: Partial<Record<DiscountKindId, number>>;
  isOwner: boolean;
}

/** [VI] Kết quả chi tiết. / [EN] Detail result. */
export type ChargeDetailResult = { ok: true; view: ChargeDetailView } | TuitionFailure;

/**
 * [VI] Chi tiết một khoản thu: các đợt, giảm giá, yêu cầu duyệt, khoản đóng, và những việc người xem được làm.
 * [EN] One charge in detail: installments, discounts, requests, payments, and what the viewer may do.
 * @req I.1, I.2, 7
 */
export async function chargeDetail(
  deps: TuitionDeps,
  session: SessionView,
  chargeId: string,
): Promise<ChargeDetailResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  if (!isUuid(chargeId)) return fail("not_found");
  const row = await repo.findCharge(deps.db, chargeId);
  if (!row) return fail("not_found");
  const [settings, [charge], students, discountRows, approvalRows, paymentRows] = await Promise.all(
    [
      loadSettings(deps.db),
      chargeViews(deps, [row]),
      studentBriefs(deps.db, [row.studentId]),
      repo.discountsOf(deps.db, row.id),
      repo.approvalsOf(deps.db, row.id),
      repo.paymentsOfCharge(deps.db, row.id),
    ],
  );
  if (!charge) return fail("not_found");
  const [people, approvals, payments] = await Promise.all([
    userDisplayNames(
      deps.db,
      discountRows.map((item) => item.appliedById),
    ),
    approvalViews(deps, approvalRows),
    paymentViews(deps, paymentRows, new Map([[row.id, charge.className]]), true),
  ]);
  const open = row.status === "OPEN";
  const pendingKinds = new Set(
    approvalRows.filter((item) => item.status === "PENDING").map((item) => item.kind),
  );
  const limitTotal = Math.floor((row.listPriceVnd * settings.staffDiscountMaxPercent) / 100);
  const student = students.get(row.studentId);
  return {
    ok: true,
    view: {
      charge,
      student: { id: row.studentId, fullName: student?.fullName ?? "—", code: student?.code ?? "" },
      discounts: discountRows.map((item) => ({
        id: item.id,
        kind: item.kind,
        amountVnd: item.amountVnd,
        note: item.note,
        appliedByName: people.get(item.appliedById) ?? "—",
        createdAt: item.createdAt,
      })),
      approvals,
      payments,
      can: {
        recordCash: open && settings.cashEnabled,
        extend: open,
        discount: open && !pendingKinds.has("DISCOUNT") && charge.remainingVnd > 0,
        voidDirect: open && row.paidVnd === 0 && can(viewer.actor, "charge.voidApprove").allowed,
        voidPropose:
          open &&
          row.paidVnd === 0 &&
          !pendingKinds.has("VOID") &&
          !can(viewer.actor, "charge.voidApprove").allowed &&
          can(viewer.actor, "charge.voidPropose").allowed,
        decide: can(viewer.actor, "charge.voidApprove").allowed,
      },
      staffLimitLeftVnd: Math.max(0, limitTotal - row.discountVnd),
      staffLimitPercent: settings.staffDiscountMaxPercent,
      discountPresets: {
        PAY_ONCE: settings.payOncePercent,
        SIBLING: settings.siblingPercent,
        RETURNING: settings.returningPercent,
      },
      isOwner: viewer.isOwner,
    },
  };
}

// ───────────── Ghi nhận tiền mặt / Cash ─────────────

/** [VI] Kết quả ghi nhận tiền. / [EN] Payment outcome. */
export type RecordPaymentResult =
  | { ok: true; receiptId: string; receiptCode: string; installmentStatus: "paid" | "partial" }
  | TuitionFailure;

/** [VI] Ghi chú đã cắt khoảng trắng; quá dài thì `tooLong`. / [EN] A trimmed note; `tooLong` when over the limit. */
function cleanNote(text: string | undefined): { note: string | null; tooLong: boolean } {
  const note = (text ?? "").trim();
  if (note.length > TUITION_LIMITS.noteMax) return { note: null, tooLong: true };
  return { note: note.length > 0 ? note : null, tooLong: false };
}

/**
 * [VI] Giáo vụ, Chủ TT ghi nhận tiền mặt vào một đợt: không quá số còn thiếu, tạo biên nhận, phát
 *      `tuitionPayment.recorded` (hóa đơn điện tử nghe sự kiện này), ghi audit.
 * [EN] Staff or owners record cash into one installment: at most what is owed, with a receipt, emitting
 *      `tuitionPayment.recorded` (e-invoicing listens to it), audited.
 * @req I.2, I.3, U, 7
 */
export async function recordCashPayment(
  deps: TuitionDeps,
  session: SessionView,
  input: { installmentId: string; amount: string; note?: string },
): Promise<RecordPaymentResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  if (!isUuid(input.installmentId)) return fail("not_found");
  const settings = await loadSettings(deps.db);
  if (!settings.cashEnabled) return fail("cash_disabled");
  const row = await repo.findInstallment(deps.db, input.installmentId);
  if (!row) return fail("not_found");
  if (row.charge.status !== "OPEN") return fail("closed");
  const amountVnd = parseVndAmount(input.amount);
  const issue = paymentIssue(row, amountVnd);
  if (issue || amountVnd === null) return fail(issue ?? "amount_invalid");
  const { note, tooLong } = cleanNote(input.note);
  if (tooLong) return fail("note_too_long");
  const userId = (await studentBriefs(deps.db, [row.charge.studentId])).get(
    row.charge.studentId,
  )?.userId;
  if (!userId) return fail("conflict");
  const now = deps.now();
  return deps
    .transact(async (tx) => {
      if ((await repo.addInstallmentPayment(tx, row, amountVnd, now)) === 0)
        return fail("conflict");
      if ((await repo.addChargePayment(tx, row.charge, amountVnd)) === 0) {
        throw new ConflictAbort();
      }
      const payment = await repo.insertPayment(tx, {
        chargeId: row.chargeId,
        installmentId: row.id,
        studentId: row.charge.studentId,
        amountVnd,
        method: "CASH",
        receivedAt: now,
        recordedById: viewer.userId,
        note,
      });
      if (!payment.receipt) throw new Error("[tuition] thiếu biên nhận / receipt missing");
      const installmentStatus: "paid" | "partial" =
        row.paidVnd + amountVnd >= row.amountVnd ? "paid" : "partial";
      await emitEvent(tx, {
        type: "tuitionPayment.recorded",
        aggregateId: payment.id,
        payload: {
          tuitionPaymentId: payment.id,
          receiptId: payment.receipt.id,
          chargeId: row.chargeId,
          installmentId: row.id,
          studentId: row.charge.studentId,
          userId,
          amountVnd,
          method: "cash",
          installmentStatus,
        },
        actor: { kind: "user", id: viewer.userId },
        occurredAt: now,
      });
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: "tuition.cashRecorded",
        resource: { type: "TuitionPayment", id: payment.id },
        metadata: { chargeId: row.chargeId, installmentId: row.id, amountVnd },
      });
      return {
        ok: true as const,
        receiptId: payment.receipt.id,
        receiptCode: receiptCode(payment.receipt.number),
        installmentStatus,
      };
    })
    .catch(conflictToFailure);
}

/** [VI] Hủy transaction khi bước sau thấy dữ liệu đã đổi. / [EN] Aborts a transaction on a mid-way conflict. */
class ConflictAbort extends Error {
  override name = "ConflictAbort";
}

function conflictToFailure(error: unknown): TuitionFailure {
  if (error instanceof ConflictAbort || isUniqueViolation(error)) return fail("conflict");
  throw error;
}

// ───────────── Gia hạn / Extensions ─────────────

/** [VI] Kết quả gia hạn. / [EN] Extension outcome. */
export type ExtendResult = { ok: true; dueOn: Date } | TuitionFailure;

/**
 * [VI] Gia hạn một đợt chưa đóng đủ (Giáo vụ, Chủ TT): hạn mới sau hạn cũ, không trong quá khứ, tối đa 180 ngày tới;
 *      cần lý do; giữ hạn gốc; ghi audit. Nhắc học phí tính lại theo hạn mới (G2-14).
 * [EN] Extends an unpaid installment (staff, owners): later than before, not in the past, within 180 days; needs a
 *      reason; keeps the original due date; audited. Reminders follow the new date (G2-14).
 * @req I.2, I.4, 7
 */
export async function extendInstallment(
  deps: TuitionDeps,
  session: SessionView,
  input: { installmentId: string; dueOn: string; reason: string },
): Promise<ExtendResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  if (!isUuid(input.installmentId)) return fail("not_found");
  const row = await repo.findInstallment(deps.db, input.installmentId);
  if (!row) return fail("not_found");
  if (row.charge.status !== "OPEN") return fail("closed");
  const now = deps.now();
  const next = parseIsoDate(input.dueOn);
  const issue = extensionIssue(row, next, vnToday(now));
  if (issue || !next) return fail(issue ?? "date_invalid");
  const reason = input.reason.trim();
  if (reason.length < TUITION_LIMITS.reasonMin) return fail("reason_required");
  if (reason.length > TUITION_LIMITS.reasonMax) return fail("note_too_long");
  return deps.transact(async (tx) => {
    if ((await repo.moveDueDate(tx, row, next)) === 0) return fail("conflict");
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "tuition.dueExtended",
      resource: { type: "Installment", id: row.id },
      metadata: {
        chargeId: row.chargeId,
        from: row.dueOn.toISOString().slice(0, 10),
        to: next.toISOString().slice(0, 10),
        reason,
      },
    });
    return { ok: true as const, dueOn: next };
  });
}

// ───────────── Giảm giá / Discounts ─────────────

/** [VI] Kết quả giảm giá: đã áp, hoặc đã gửi Chủ TT duyệt. / [EN] Applied, or sent to an owner. */
export type DiscountResult = { ok: true; outcome: "applied" | "requested" } | TuitionFailure;

async function applyDiscountTx(
  tx: TxClient,
  charge: repo.ChargeRow,
  input: {
    kind: ChargeDiscountKindId;
    amountVnd: number;
    note: string | null;
    byId: string;
    approvalId: string | null;
    at: Date;
  },
): Promise<boolean> {
  const spread = spreadDiscount(charge.installments, input.amountVnd);
  if (!spread) return false;
  if ((await repo.discountCharge(tx, charge, input.amountVnd)) === 0) return false;
  for (const item of charge.installments) {
    const amount = spread.get(item.id);
    if (amount !== undefined) await repo.setInstallmentAmount(tx, item, amount, input.at);
  }
  await repo.insertDiscount(tx, {
    chargeId: charge.id,
    kind: input.kind,
    amountVnd: input.amountVnd,
    note: input.note,
    appliedById: input.byId,
    approvalId: input.approvalId,
  });
  return true;
}

/**
 * [VI] Áp giảm giá vào phần chưa đóng của khoản thu. Chủ TT áp thẳng. Giáo vụ áp thẳng nếu tổng giảm trong mức cho
 *      phép (mặc định 10% giá gốc); vượt mức thì thành yêu cầu chờ Chủ TT duyệt (cần ghi chú làm lý do). Ghi audit.
 * [EN] Discounts the unpaid part of a charge. Owners apply directly. Staff apply directly within the limit (10% of
 *      the list price by default); beyond it the discount becomes a request for an owner (the note is the reason).
 *      Audited.
 * @req I.1, I.2, 7
 */
export async function applyDiscount(
  deps: TuitionDeps,
  session: SessionView,
  input: { chargeId: string; kind: string; amount: string; note?: string },
): Promise<DiscountResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  if (!isUuid(input.chargeId)) return fail("not_found");
  if (!isDiscountKind(input.kind)) return fail("kind_invalid");
  const kind = input.kind;
  const charge = await repo.findCharge(deps.db, input.chargeId);
  if (!charge) return fail("not_found");
  if (charge.status !== "OPEN") return fail("closed");
  const amountVnd = parseVndAmount(input.amount);
  if (amountVnd === null || amountVnd <= 0) return fail("amount_invalid");
  if (amountVnd > charge.amountVnd - charge.paidVnd) return fail("too_much");
  const { note, tooLong } = cleanNote(input.note);
  if (tooLong) return fail("note_too_long");
  const settings = await loadSettings(deps.db);
  const within = withinStaffLimit({
    listPriceVnd: charge.listPriceVnd,
    discountVnd: charge.discountVnd,
    addVnd: amountVnd,
    maxPercent: settings.staffDiscountMaxPercent,
  });
  const now = deps.now();
  if (can(viewer.actor, "discount.apply", { withinStaffDiscountLimit: within }).allowed) {
    return deps
      .transact(async (tx) => {
        if (
          !(await applyDiscountTx(tx, charge, {
            kind,
            amountVnd,
            note,
            byId: viewer.userId,
            approvalId: null,
            at: now,
          }))
        ) {
          throw new ConflictAbort();
        }
        await recordAudit(tx, {
          actor: auditActor(viewer),
          action: "tuition.discountApplied",
          resource: { type: "Charge", id: charge.id },
          metadata: { kind, amountVnd, withinStaffLimit: within },
        });
        return { ok: true as const, outcome: "applied" as const };
      })
      .catch(conflictToFailure);
  }
  // [VI] Giáo vụ giảm vượt mức: gửi Chủ TT duyệt, phải có lý do. / [EN] Over the limit: an owner decides; needs a reason.
  if (!note || note.length < TUITION_LIMITS.reasonMin) return fail("reason_required");
  return deps
    .transact(async (tx) => {
      const request = await repo.insertApproval(tx, {
        kind: "DISCOUNT",
        chargeId: charge.id,
        discountKind: kind,
        amountVnd,
        reason: note,
        requestedById: viewer.userId,
        requestedAt: now,
      });
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: "tuition.discountRequested",
        resource: { type: "ApprovalRequest", id: request.id },
        metadata: { chargeId: charge.id, kind, amountVnd },
      });
      return { ok: true as const, outcome: "requested" as const };
    })
    .catch((error: unknown) => {
      if (isUniqueViolation(error)) return fail("pending_exists");
      throw error;
    });
}

// ───────────── Hủy khoản thu / Voids ─────────────

/** [VI] Kết quả hủy: đã hủy (Chủ TT) hoặc đã gửi duyệt (Giáo vụ). / [EN] Voided (owner) or requested (staff). */
export type VoidResult = { ok: true; outcome: "voided" | "requested" } | TuitionFailure;

/**
 * [VI] Hủy khoản thu chưa có tiền đóng. Chủ TT hủy thẳng; Giáo vụ gửi đề xuất chờ Chủ TT duyệt. Cần lý do; ghi audit.
 *      Khoản thu đã có tiền thì dùng hoàn phí (G2-21).
 * [EN] Voids a charge with no money in. Owners void directly; staff send a request. Needs a reason; audited. Charges
 *      with money in go through refunds (G2-21).
 * @req I.1, I.2, 7
 */
export async function requestVoid(
  deps: TuitionDeps,
  session: SessionView,
  input: { chargeId: string; reason: string },
): Promise<VoidResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  if (!isUuid(input.chargeId)) return fail("not_found");
  const charge = await repo.findCharge(deps.db, input.chargeId);
  if (!charge) return fail("not_found");
  if (charge.status !== "OPEN") return fail("closed");
  if (charge.paidVnd > 0) return fail("has_payments");
  const reason = input.reason.trim();
  if (reason.length < TUITION_LIMITS.reasonMin) return fail("reason_required");
  if (reason.length > TUITION_LIMITS.reasonMax) return fail("note_too_long");
  const now = deps.now();
  if (can(viewer.actor, "charge.voidApprove").allowed) {
    return deps.transact(async (tx) => {
      if ((await repo.voidCharge(tx, charge.id, { at: now, byId: viewer.userId, reason })) === 0) {
        return fail("conflict");
      }
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: "charge.voided",
        resource: { type: "Charge", id: charge.id },
        metadata: { enrollmentId: charge.enrollmentId, amountVnd: charge.amountVnd, reason },
      });
      return { ok: true as const, outcome: "voided" as const };
    });
  }
  if (!can(viewer.actor, "charge.voidPropose").allowed) return fail("forbidden");
  return deps
    .transact(async (tx) => {
      const request = await repo.insertApproval(tx, {
        kind: "VOID",
        chargeId: charge.id,
        discountKind: null,
        amountVnd: null,
        reason,
        requestedById: viewer.userId,
        requestedAt: now,
      });
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: "charge.voidRequested",
        resource: { type: "ApprovalRequest", id: request.id },
        metadata: { chargeId: charge.id },
      });
      return { ok: true as const, outcome: "requested" as const };
    })
    .catch((error: unknown) => {
      if (isUniqueViolation(error)) return fail("pending_exists");
      throw error;
    });
}

// ───────────── Duyệt / Decisions ─────────────

/** [VI] Kết quả duyệt. / [EN] Decision outcome. */
export type DecideResult = { ok: true; approved: boolean } | TuitionFailure;

/**
 * [VI] Chủ TT duyệt hoặc từ chối một yêu cầu. Duyệt giảm giá thì áp ngay (phải còn đủ phần chưa đóng); duyệt hủy thì
 *      hủy khoản thu (phải chưa có tiền). Không còn áp được thì báo xung đột, yêu cầu vẫn chờ. Ghi audit.
 * [EN] An owner approves or rejects a request. An approved discount applies at once (enough must still be unpaid);
 *      an approved void voids the charge (no money in yet). If it no longer applies, a conflict is reported and the
 *      request stays pending. Audited.
 * @req I.1, 7
 */
export async function decideApproval(
  deps: TuitionDeps,
  session: SessionView,
  input: { approvalId: string; approve: boolean; note?: string },
): Promise<DecideResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  if (!can(viewer.actor, "charge.voidApprove").allowed) return fail("forbidden");
  if (!isUuid(input.approvalId)) return fail("not_found");
  const request = await repo.findApproval(deps.db, input.approvalId);
  if (!request) return fail("not_found");
  if (request.status !== "PENDING") return fail("closed");
  const { note, tooLong } = cleanNote(input.note);
  if (tooLong) return fail("note_too_long");
  const charge = await repo.findCharge(deps.db, request.chargeId);
  if (!charge) return fail("not_found");
  const now = deps.now();
  return deps
    .transact(async (tx) => {
      if (input.approve) {
        if (charge.status !== "OPEN") throw new ConflictAbort();
        if (request.kind === "DISCOUNT") {
          if (!request.discountKind || request.amountVnd === null) throw new ConflictAbort();
          const applied = await applyDiscountTx(tx, charge, {
            kind: request.discountKind,
            amountVnd: request.amountVnd,
            note: request.reason,
            byId: viewer.userId,
            approvalId: request.id,
            at: now,
          });
          if (!applied) throw new ConflictAbort();
        } else {
          const voided = await repo.voidCharge(tx, charge.id, {
            at: now,
            byId: viewer.userId,
            reason: request.reason,
          });
          if (voided === 0) throw new ConflictAbort();
        }
      }
      if (
        (await repo.decideApproval(tx, request.id, {
          approved: input.approve,
          byId: viewer.userId,
          at: now,
          note,
        })) === 0
      ) {
        throw new ConflictAbort();
      }
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: input.approve ? "tuition.approvalGranted" : "tuition.approvalRejected",
        resource: { type: "ApprovalRequest", id: request.id },
        metadata: { chargeId: charge.id, kind: request.kind, amountVnd: request.amountVnd },
      });
      return { ok: true as const, approved: input.approve };
    })
    .catch(conflictToFailure);
}

// ───────────── Biên nhận / Receipts ─────────────

/** [VI] Một biên nhận để in. / [EN] A receipt to print. */
export interface ReceiptView {
  id: string;
  code: string;
  issuedAt: Date;
  amountVnd: number;
  amountWords: string;
  method: PaymentMethodId;
  studentName: string;
  studentCode: string;
  className: string;
  installmentSeq: number;
  installmentCount: number;
  chargeAmountVnd: number;
  chargePaidVnd: number;
  chargeRemainingVnd: number;
  recordedByName: string | null;
  chargeId: string;
  /** [VI] Người xem là Chủ TT/Giáo vụ (hiện link về khoản thu). / [EN] Viewer is staff (shows the charge link). */
  staffView: boolean;
}

/** [VI] Kết quả xem biên nhận. / [EN] Receipt result. */
export type ReceiptResult = { ok: true; view: ReceiptView } | TuitionFailure;

/**
 * [VI] Xem, in biên nhận: Chủ TT, Giáo vụ xem mọi biên nhận; HV chỉ xem của mình (của người khác thì như không có).
 * [EN] View/print a receipt: owners and staff see any; students only their own (others' look missing).
 * @req I.2, I.3, 7
 */
export async function receiptView(
  deps: TuitionDeps,
  session: SessionView,
  receiptId: string,
): Promise<ReceiptResult> {
  const viewer = await viewerOf(deps, session);
  if (!isUuid(receiptId)) return fail("not_found");
  const row = await repo.findReceipt(deps.db, receiptId);
  if (!row) return fail("not_found");
  const payment = row.payment;
  const own = viewer.studentId !== null && payment.studentId === viewer.studentId;
  if (!viewer.isAdmin && !own) return fail("not_found");
  const [students, classes, people] = await Promise.all([
    studentBriefs(deps.db, [payment.studentId]),
    classNamesById(deps.db, [payment.charge.classId]),
    viewer.isAdmin
      ? userDisplayNames(deps.db, [payment.recordedById])
      : Promise.resolve(new Map<string, string>()),
  ]);
  const student = students.get(payment.studentId);
  return {
    ok: true,
    view: {
      id: row.id,
      code: receiptCode(row.number),
      issuedAt: row.issuedAt,
      amountVnd: payment.amountVnd,
      amountWords: vndInWords(payment.amountVnd),
      method: payment.method,
      studentName: student?.fullName ?? "—",
      studentCode: student?.code ?? "",
      className: classes.get(payment.charge.classId) ?? "—",
      installmentSeq: payment.installment.seq,
      installmentCount: payment.charge.installments.length,
      chargeAmountVnd: payment.charge.amountVnd,
      chargePaidVnd: payment.charge.paidVnd,
      chargeRemainingVnd: Math.max(0, payment.charge.amountVnd - payment.charge.paidVnd),
      recordedByName: payment.recordedById ? (people.get(payment.recordedById) ?? null) : null,
      chargeId: payment.chargeId,
      staffView: viewer.isAdmin,
    },
  };
}

// ───────────── Học phí của một HV (admin) / One student's tuition ─────────────

/** [VI] Kết quả học phí của một HV cho trang hồ sơ. / [EN] One student's charges for the profile page. */
export type StudentChargesResult = { ok: true; charges: ChargeView[] } | TuitionFailure;

/**
 * [VI] Các khoản thu của một HV cho trang hồ sơ HV (Chủ TT, Giáo vụ). / [EN] A student's charges for staff.
 * @req I.2, 7
 */
export async function studentCharges(
  deps: TuitionDeps,
  session: SessionView,
  studentId: string,
): Promise<StudentChargesResult> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.isAdmin) return fail("forbidden");
  if (!isUuid(studentId)) return fail("not_found");
  return {
    ok: true,
    charges: await chargeViews(deps, await repo.chargesOfStudent(deps.db, studentId)),
  };
}

// ───────────── G2-22: công nợ đầu kỳ từ file nhập / opening debt from imports ─────────────

/**
 * [VI] Ghi công nợ đầu kỳ của HV nhập từ file: một khoản thu bằng số còn nợ, một đợt, hạn theo file. Lượt học đi kèm có
 *      `billing=none` nên tuition không tự thu thêm. Chạy trong transaction của module `imports`.
 * [EN] Records an imported student's opening debt: one charge for the amount owed, one installment due on the file's
 *      date. The enrollment has `billing=none`, so tuition never bills it again. Runs inside the `imports` transaction.
 * @req T, I.2
 */
export async function insertOpeningDebt(
  tx: TxClient,
  input: {
    enrollmentId: string;
    studentId: string;
    classId: string;
    amountVnd: number;
    billedFrom: Date;
    dueOn: Date;
    batchId: string;
    actorUserId: string;
  },
): Promise<string> {
  const charge = await repo.insertCharge(tx, {
    enrollmentId: input.enrollmentId,
    studentId: input.studentId,
    classId: input.classId,
    listPriceVnd: input.amountVnd,
    billedFrom: input.billedFrom,
    plan: [{ seq: 1, amountVnd: input.amountVnd, dueOn: input.dueOn }],
  });
  await recordAudit(tx, {
    actor: { kind: "system", job: "imports.openingDebt" },
    action: "charge.created",
    resource: { type: "Charge", id: charge.id },
    metadata: {
      enrollmentId: input.enrollmentId,
      classId: input.classId,
      studentId: input.studentId,
      amountVnd: input.amountVnd,
      installments: 1,
      importBatchId: input.batchId,
      byUserId: input.actorUserId,
    },
  });
  return charge.id;
}

/**
 * [VI] Hủy lô nhập: xóa khoản thu của lượt học nếu chưa đóng đồng nào. Trả false khi đã có tiền đóng (không hủy được).
 * [EN] Import undo: deletes the enrollment's charge if nothing was paid. Returns false once money came in.
 * @req T
 */
export async function dropUnpaidCharge(tx: TxClient, enrollmentId: string): Promise<boolean> {
  const charge = await repo.chargeWithPayments(tx, enrollmentId);
  if (!charge) return true;
  if (charge.paidVnd > 0 || charge._count.payments > 0) return false;
  await repo.deleteCharge(tx, charge.id);
  return true;
}
