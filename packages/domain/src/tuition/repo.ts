/**
 * [VI] Truy cập DB của module tuition qua `ModuleDb<"tuition">`: cài đặt, khoản thu, đợt, giảm giá, yêu cầu duyệt,
 *      khoản đóng, biên nhận. Chỉ service gọi file này. Mọi thay đổi tiền dùng UPDATE có điều kiện trên số cũ
 *      (`paidVnd`, `discountVnd`, `status`) để hai người thao tác cùng lúc không ghi đè nhau.
 * [EN] DB access for the tuition module via `ModuleDb<"tuition">`: settings, charges, installments, discounts,
 *      approval requests, payments, receipts. Only the service calls it. Every money change is a conditional UPDATE on
 *      the old value (`paidVnd`, `discountVnd`, `status`) so two concurrent admins never overwrite each other.
 * @req I.1, I.2, I.3
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type {
  BalanceEntryKindId,
  ChargeDiscountKindId,
  DiscountKindId,
  PlannedInstallment,
  TuitionSettingsData,
} from "./rules";
import type { BankAccountData } from "./settings-rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type TuitionDb = ModuleDb<"tuition">;

/** [VI] Đọc cài đặt (chưa có dòng thì null). / [EN] Reads the settings row (null when never saved). */
export function findSettings(db: TuitionDb) {
  return db.tuitionSettings.findUnique({ where: { id: 1 } });
}

/**
 * [VI] Lưu cài đặt (dòng duy nhất id = 1). / [EN] Saves the settings (the single row id = 1).
 */
export function saveSettings(db: TuitionDb, data: TuitionSettingsData, userId: string) {
  return db.tuitionSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data, updatedById: userId },
    update: { ...data, updatedById: userId },
  });
}

/** [VI] Tài khoản ngân hàng nhận tiền (chưa cài thì null). / [EN] The receiving bank account (null when unset). */
export function findBankAccount(db: TuitionDb) {
  return db.bankAccount.findUnique({
    where: { id: 1 },
    select: {
      bankBin: true,
      accountNumber: true,
      accountName: true,
      updatedById: true,
      updatedAt: true,
    },
  });
}

/** [VI] Lưu tài khoản nhận tiền. / [EN] Saves the receiving account. */
export function saveBankAccount(db: TuitionDb, data: BankAccountData, userId: string) {
  return db.bankAccount.upsert({
    where: { id: 1 },
    create: { id: 1, ...data, updatedById: userId },
    update: { ...data, updatedById: userId },
  });
}

const INSTALLMENT_SELECT = {
  id: true,
  chargeId: true,
  seq: true,
  amountVnd: true,
  paidVnd: true,
  dueOn: true,
  originalDueOn: true,
  extendedCount: true,
  paidAt: true,
} as const;

const CHARGE_SELECT = {
  id: true,
  enrollmentId: true,
  studentId: true,
  classId: true,
  listPriceVnd: true,
  discountVnd: true,
  amountVnd: true,
  paidVnd: true,
  status: true,
  billedFrom: true,
  voidedAt: true,
  voidedById: true,
  voidReason: true,
  createdAt: true,
  updatedAt: true,
  installments: { select: INSTALLMENT_SELECT, orderBy: { seq: "asc" as const } },
} as const;

/** [VI] Khoản thu của một lượt xếp lớp. / [EN] The charge of one enrollment. */
export function findChargeByEnrollment(db: TuitionDb, enrollmentId: string) {
  return db.charge.findUnique({ where: { enrollmentId }, select: { id: true } });
}

/** [VI] Các lượt xếp lớp đã có khoản thu. / [EN] Which enrollments already have a charge. */
export function chargedEnrollments(db: TuitionDb, enrollmentIds: readonly string[]) {
  return db.charge.findMany({
    where: { enrollmentId: { in: [...enrollmentIds] } },
    select: { enrollmentId: true },
  });
}

/** [VI] Tạo khoản thu kèm các đợt. / [EN] Creates a charge with its installments. */
export function insertCharge(
  db: TuitionDb,
  input: {
    enrollmentId: string;
    studentId: string;
    classId: string;
    listPriceVnd: number;
    billedFrom: Date;
    plan: readonly PlannedInstallment[];
  },
) {
  return db.charge.create({
    data: {
      enrollmentId: input.enrollmentId,
      studentId: input.studentId,
      classId: input.classId,
      listPriceVnd: input.listPriceVnd,
      amountVnd: input.listPriceVnd,
      billedFrom: input.billedFrom,
      installments: {
        create: input.plan.map((row) => ({
          seq: row.seq,
          amountVnd: row.amountVnd,
          dueOn: row.dueOn,
          originalDueOn: row.dueOn,
        })),
      },
    },
    select: { id: true },
  });
}

/** [VI] Một khoản thu kèm các đợt. / [EN] One charge with its installments. */
export function findCharge(db: TuitionDb, id: string) {
  return db.charge.findUnique({ where: { id }, select: CHARGE_SELECT });
}

/** [VI] Kiểu khoản thu đọc từ DB. / [EN] The charge row type. */
export type ChargeRow = NonNullable<Awaited<ReturnType<typeof findCharge>>>;
/** [VI] Kiểu đợt đọc từ DB. / [EN] The installment row type. */
export type InstallmentRow = ChargeRow["installments"][number];

/** [VI] Khoản thu của một HV, mới trước. / [EN] A student's charges, newest first. */
export function chargesOfStudent(db: TuitionDb, studentId: string) {
  return db.charge.findMany({
    where: { studentId },
    select: CHARGE_SELECT,
    orderBy: { createdAt: "desc" },
  });
}

/**
 * [VI] Khoản thu còn nợ (lọc theo HV nếu có), tối đa `take` dòng để sắp theo hạn gần nhất.
 * [EN] Open charges (optionally for some students), at most `take`, to sort by the nearest due date.
 */
export function openCharges(db: TuitionDb, studentIds: readonly string[] | null, take: number) {
  return db.charge.findMany({
    where: { status: "OPEN", ...(studentIds ? { studentId: { in: [...studentIds] } } : {}) },
    select: CHARGE_SELECT,
    orderBy: { createdAt: "asc" },
    take,
  });
}

/** [VI] Khoản thu đã đóng đủ hoặc đã hủy, mới cập nhật trước. / [EN] Paid or void charges, latest first. */
export function closedCharges(
  db: TuitionDb,
  status: "PAID" | "VOID",
  studentIds: readonly string[] | null,
  page: { skip: number; take: number },
) {
  const where = { status, ...(studentIds ? { studentId: { in: [...studentIds] } } : {}) };
  return Promise.all([
    db.charge.findMany({
      where,
      select: CHARGE_SELECT,
      orderBy: { updatedAt: "desc" },
      skip: page.skip,
      take: page.take,
    }),
    db.charge.count({ where }),
  ]);
}

/** [VI] Một khoản thu còn nợ bất kỳ. / [EN] Any open charge. */
export function anyOpenCharge(db: TuitionDb) {
  return db.charge.findFirst({ where: { status: "OPEN" }, select: { id: true } });
}

/** [VI] Đếm khoản thu theo trạng thái. / [EN] Counts charges by status. */
export function countCharges(db: TuitionDb) {
  return db.charge.groupBy({ by: ["status"], _count: { _all: true } });
}

/** [VI] Đợt chưa đóng đủ đã quá hạn, của khoản thu còn nợ. / [EN] Overdue unpaid installments of open charges. */
export function overdueInstallments(db: TuitionDb, today: Date) {
  return db.installment.findMany({
    where: { paidAt: null, dueOn: { lt: today }, charge: { status: "OPEN" } },
    select: { chargeId: true, amountVnd: true, paidVnd: true },
  });
}

/**
 * [VI] Đợt chưa đóng đủ của khoản thu đang mở có hạn trong [from, to] (G2-14: ứng viên nhắc học phí), kèm số đợt của
 *      khoản thu để ghi "đợt 1/3".
 * [EN] Unpaid installments of open charges due within [from, to] (G2-14: tuition reminder candidates), with the
 *      charge's installment count for "instalment 1/3".
 */
export function installmentsDueBetween(db: TuitionDb, from: Date, to: Date) {
  return db.installment.findMany({
    where: { paidAt: null, dueOn: { gte: from, lte: to }, charge: { status: "OPEN" } },
    orderBy: [{ dueOn: "asc" }, { id: "asc" }],
    select: {
      id: true,
      seq: true,
      amountVnd: true,
      paidVnd: true,
      dueOn: true,
      charge: {
        select: {
          studentId: true,
          classId: true,
          _count: { select: { installments: true } },
        },
      },
    },
  });
}

/** [VI] Tổng còn phải thu của các khoản đang mở. / [EN] Total still owed on open charges. */
export function openTotals(db: TuitionDb) {
  return db.charge.aggregate({
    where: { status: "OPEN" },
    _sum: { amountVnd: true, paidVnd: true },
  });
}

/** [VI] Một đợt kèm khoản thu của nó. / [EN] One installment with its charge. */
export function findInstallment(db: TuitionDb, id: string) {
  return db.installment.findUnique({
    where: { id },
    select: { ...INSTALLMENT_SELECT, charge: { select: CHARGE_SELECT } },
  });
}

/**
 * [VI] Cộng tiền vào đợt nếu số đã đóng chưa đổi; đủ thì ghi giờ đóng đủ. Trả số dòng đổi.
 * [EN] Adds money to an installment if its paid amount is unchanged; stamps paidAt when full. Returns rows changed.
 */
export async function addInstallmentPayment(
  db: TuitionDb,
  row: { id: string; paidVnd: number; amountVnd: number },
  amountVnd: number,
  at: Date,
): Promise<number> {
  const paid = row.paidVnd + amountVnd;
  const result = await db.installment.updateMany({
    where: { id: row.id, paidVnd: row.paidVnd, amountVnd: row.amountVnd },
    data: { paidVnd: paid, paidAt: paid >= row.amountVnd ? at : null },
  });
  return result.count;
}

/**
 * [VI] Cộng tiền vào khoản thu đang mở; đóng đủ thì chuyển "Đã đóng đủ". Trả số dòng đổi.
 * [EN] Adds money to an open charge; marks it paid when full. Returns rows changed.
 */
export async function addChargePayment(
  db: TuitionDb,
  charge: { id: string; paidVnd: number; amountVnd: number },
  amountVnd: number,
): Promise<number> {
  const paid = charge.paidVnd + amountVnd;
  const result = await db.charge.updateMany({
    where: { id: charge.id, status: "OPEN", paidVnd: charge.paidVnd, amountVnd: charge.amountVnd },
    data: { paidVnd: paid, status: paid >= charge.amountVnd ? "PAID" : "OPEN" },
  });
  return result.count;
}

/** [VI] Ghi khoản đóng kèm biên nhận. / [EN] Records a payment with its receipt. */
export function insertPayment(
  db: TuitionDb,
  input: {
    chargeId: string;
    installmentId: string;
    studentId: string;
    amountVnd: number;
    method: "CASH" | "BANK_TRANSFER" | "BALANCE";
    receivedAt: Date;
    recordedById: string | null;
    note: string | null;
    /** [VI] Giao dịch ngân hàng nguồn (G2-16), unique. / [EN] Source bank transaction (G2-16), unique. */
    bankTransactionId?: string;
  },
) {
  return db.tuitionPayment.create({
    data: { ...input, receipt: { create: { issuedAt: input.receivedAt } } },
    select: { id: true, receipt: { select: { id: true, number: true } } },
  });
}

/** [VI] Dời hạn một đợt nếu hạn chưa đổi. / [EN] Moves an installment's due date if unchanged. */
export async function moveDueDate(
  db: TuitionDb,
  row: { id: string; dueOn: Date },
  next: Date,
): Promise<number> {
  const result = await db.installment.updateMany({
    where: { id: row.id, dueOn: row.dueOn, paidAt: null },
    data: { dueOn: next, extendedCount: { increment: 1 } },
  });
  return result.count;
}

/**
 * [VI] Lùi hạn một đợt vì ngày nghỉ (G2-19) nếu hạn chưa đổi và chưa đóng đủ; không tính là gia hạn.
 * [EN] Moves an installment's due date for a day off (G2-19) if unchanged and unpaid; not counted as an extension.
 */
export async function shiftDueDate(
  db: TuitionDb,
  row: { id: string; dueOn: Date },
  next: Date,
): Promise<number> {
  const result = await db.installment.updateMany({
    where: { id: row.id, dueOn: row.dueOn, paidAt: null },
    data: { dueOn: next },
  });
  return result.count;
}

/**
 * [VI] Áp giảm giá vào khoản thu đang mở nếu số giảm chưa đổi; trả số dòng đổi.
 * [EN] Applies a discount to an open charge if its discount is unchanged; returns rows changed.
 */
export async function discountCharge(
  db: TuitionDb,
  charge: { id: string; discountVnd: number; amountVnd: number; paidVnd: number },
  addVnd: number,
): Promise<number> {
  const amount = charge.amountVnd - addVnd;
  const result = await db.charge.updateMany({
    where: { id: charge.id, status: "OPEN", discountVnd: charge.discountVnd },
    data: {
      discountVnd: charge.discountVnd + addVnd,
      amountVnd: amount,
      status: charge.paidVnd >= amount ? "PAID" : "OPEN",
    },
  });
  return result.count;
}

/** [VI] Đặt số tiền mới của một đợt sau giảm giá. / [EN] Sets an installment's new amount after a discount. */
export function setInstallmentAmount(
  db: TuitionDb,
  row: { id: string; paidVnd: number },
  amountVnd: number,
  at: Date,
) {
  return db.installment.update({
    where: { id: row.id },
    data: { amountVnd, paidAt: row.paidVnd >= amountVnd ? at : null },
  });
}

/** [VI] Ghi một lần giảm giá. / [EN] Records a discount. */
export function insertDiscount(
  db: TuitionDb,
  input: {
    chargeId: string;
    kind: ChargeDiscountKindId;
    amountVnd: number;
    note: string | null;
    appliedById: string;
    approvalId: string | null;
  },
) {
  return db.chargeDiscount.create({ data: input, select: { id: true } });
}

/** [VI] Các lần giảm giá của khoản thu. / [EN] A charge's discounts. */
export function discountsOf(db: TuitionDb, chargeId: string) {
  return db.chargeDiscount.findMany({
    where: { chargeId },
    select: {
      id: true,
      kind: true,
      amountVnd: true,
      note: true,
      appliedById: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
}

/** [VI] Hủy khoản thu đang mở chưa có tiền. / [EN] Voids an open charge that has no money in. */
export async function voidCharge(
  db: TuitionDb,
  id: string,
  input: { at: Date; byId: string; reason: string },
): Promise<number> {
  const result = await db.charge.updateMany({
    where: { id, status: "OPEN", paidVnd: 0 },
    data: { status: "VOID", voidedAt: input.at, voidedById: input.byId, voidReason: input.reason },
  });
  return result.count;
}

const APPROVAL_SELECT = {
  id: true,
  kind: true,
  chargeId: true,
  status: true,
  discountKind: true,
  amountVnd: true,
  reason: true,
  requestedById: true,
  requestedAt: true,
  decidedById: true,
  decidedAt: true,
  decisionNote: true,
} as const;

/** [VI] Tạo yêu cầu duyệt. / [EN] Creates an approval request. */
export function insertApproval(
  db: TuitionDb,
  input: {
    kind: "DISCOUNT" | "VOID";
    chargeId: string;
    discountKind: DiscountKindId | null;
    amountVnd: number | null;
    reason: string;
    requestedById: string;
    requestedAt: Date;
  },
) {
  return db.approvalRequest.create({ data: input, select: { id: true } });
}

/** [VI] Một yêu cầu duyệt. / [EN] One approval request. */
export function findApproval(db: TuitionDb, id: string) {
  return db.approvalRequest.findUnique({ where: { id }, select: APPROVAL_SELECT });
}

/** [VI] Kiểu yêu cầu duyệt đọc từ DB. / [EN] The approval row type. */
export type ApprovalRow = NonNullable<Awaited<ReturnType<typeof findApproval>>>;

/** [VI] Yêu cầu của một khoản thu, mới trước. / [EN] A charge's requests, newest first. */
export function approvalsOf(db: TuitionDb, chargeId: string) {
  return db.approvalRequest.findMany({
    where: { chargeId },
    select: APPROVAL_SELECT,
    orderBy: { requestedAt: "desc" },
  });
}

/** [VI] Yêu cầu đang chờ, cũ trước. / [EN] Pending requests, oldest first. */
export function pendingApprovals(db: TuitionDb, take: number) {
  return db.approvalRequest.findMany({
    where: { status: "PENDING" },
    select: APPROVAL_SELECT,
    orderBy: { requestedAt: "asc" },
    take,
  });
}

/** [VI] Đếm yêu cầu đang chờ. / [EN] Counts pending requests. */
export function countPendingApprovals(db: TuitionDb) {
  return db.approvalRequest.count({ where: { status: "PENDING" } });
}

/** [VI] Khoản thu có yêu cầu đang chờ. / [EN] Charges with a pending request. */
export function chargesWithPending(db: TuitionDb, chargeIds: readonly string[]) {
  return db.approvalRequest.findMany({
    where: { status: "PENDING", chargeId: { in: [...chargeIds] } },
    select: { chargeId: true, kind: true },
  });
}

/** [VI] Chốt quyết định nếu yêu cầu còn chờ. / [EN] Records a decision if the request is still pending. */
export async function decideApproval(
  db: TuitionDb,
  id: string,
  input: { approved: boolean; byId: string; at: Date; note: string | null },
): Promise<number> {
  const result = await db.approvalRequest.updateMany({
    where: { id, status: "PENDING" },
    data: {
      status: input.approved ? "APPROVED" : "REJECTED",
      decidedById: input.byId,
      decidedAt: input.at,
      decisionNote: input.note,
    },
  });
  return result.count;
}

const PAYMENT_SELECT = {
  id: true,
  chargeId: true,
  installmentId: true,
  studentId: true,
  amountVnd: true,
  method: true,
  receivedAt: true,
  recordedById: true,
  note: true,
  receipt: { select: { id: true, number: true } },
  installment: { select: { seq: true } },
} as const;

/** [VI] Khoản đóng của một khoản thu. / [EN] Payments of one charge. */
export function paymentsOfCharge(db: TuitionDb, chargeId: string) {
  return db.tuitionPayment.findMany({
    where: { chargeId },
    select: PAYMENT_SELECT,
    orderBy: { receivedAt: "desc" },
  });
}

/** [VI] Khoản đóng của một HV, mới trước. / [EN] A student's payments, newest first. */
export function paymentsOfStudent(db: TuitionDb, studentId: string, take: number) {
  return db.tuitionPayment.findMany({
    where: { studentId },
    select: PAYMENT_SELECT,
    orderBy: { receivedAt: "desc" },
    take,
  });
}

/**
 * [VI] Tổng tiền đã thu trong khoảng [from, to). / [EN] Total collected within [from, to).
 * @req I.2
 */
export function paymentTotalBetween(db: TuitionDb, from: Date, to: Date) {
  return db.tuitionPayment.aggregate({
    where: { receivedAt: { gte: from, lt: to } },
    _sum: { amountVnd: true },
    _count: { _all: true },
  });
}

/**
 * [VI] Tổng tiền đã hoàn (đã chi) trong khoảng [from, to). / [EN] Total refunds paid out within [from, to).
 * @req 3L, R
 */
export function refundTotalBetween(db: TuitionDb, from: Date, to: Date) {
  return db.refund.aggregate({
    where: { status: "PAID", paidAt: { gte: from, lt: to } },
    _sum: { amountVnd: true },
    _count: { _all: true },
  });
}

/** [VI] Một biên nhận kèm khoản đóng, đợt, khoản thu. / [EN] One receipt with its payment, installment and charge. */
export function findReceipt(db: TuitionDb, id: string) {
  return db.receipt.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      issuedAt: true,
      payment: {
        select: {
          ...PAYMENT_SELECT,
          charge: { select: CHARGE_SELECT },
        },
      },
    },
  });
}

// ───────────── Sổ số dư, hoàn phí (R, G2-21) / Balance ledger, refunds ─────────────

/**
 * [VI] Ghi một bút toán; (loại, mã tham chiếu) unique nên ghi lại cùng việc sẽ lỗi thay vì cộng hai lần.
 * [EN] Writes one entry; (kind, refId) is unique so repeating the same fact fails instead of counting twice.
 */
export function insertBalanceEntry(
  db: TuitionDb,
  input: {
    studentId: string;
    kind: BalanceEntryKindId;
    amountVnd: number;
    sessions: number;
    refId: string;
    createdById: string | null;
  },
) {
  return db.balanceEntry.create({ data: input, select: { id: true } });
}

/** [VI] Số dư hiện tại của một HV. / [EN] A student's current balance. */
export async function balanceOf(db: TuitionDb, studentId: string): Promise<number> {
  const result = await db.balanceEntry.aggregate({
    where: { studentId },
    _sum: { amountVnd: true },
  });
  return result._sum.amountVnd ?? 0;
}

/** [VI] Số dư của nhiều HV. / [EN] Balances of several students. */
export function balancesOf(db: TuitionDb, studentIds: readonly string[]) {
  if (studentIds.length === 0) return Promise.resolve([]);
  return db.balanceEntry.groupBy({
    by: ["studentId"],
    where: { studentId: { in: [...studentIds] } },
    _sum: { amountVnd: true },
  });
}

/** [VI] Các bút toán gần nhất của một HV. / [EN] A student's latest entries. */
export function ledgerOf(db: TuitionDb, studentId: string, take: number) {
  return db.balanceEntry.findMany({
    where: { studentId },
    select: { id: true, kind: true, amountVnd: true, sessions: true, refId: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
  });
}

const REFUND_SELECT = {
  id: true,
  number: true,
  studentId: true,
  enrollmentId: true,
  source: true,
  paidVnd: true,
  sessionsUsed: true,
  sessionPriceVnd: true,
  feePercent: true,
  feeVnd: true,
  suggestedVnd: true,
  amountVnd: true,
  status: true,
  proposedById: true,
  proposedAt: true,
  decidedById: true,
  decidedAt: true,
  paidById: true,
  paidAt: true,
} as const;

/** [VI] Tạo đề xuất hoàn phí. / [EN] Creates a refund proposal. */
export function insertRefund(
  db: TuitionDb,
  input: {
    studentId: string;
    enrollmentId: string | null;
    source: "WITHDRAWAL" | "RESERVATION_EXPIRY";
    paidVnd: number;
    sessionsUsed: number;
    sessionPriceVnd: number;
    feePercent: number;
    feeVnd: number;
    suggestedVnd: number;
    amountVnd: number;
    proposedById: string;
    proposedAt: Date;
  },
) {
  return db.refund.create({ data: input, select: { id: true, number: true } });
}

/** [VI] Một khoản hoàn. / [EN] One refund. */
export function findRefund(db: TuitionDb, id: string) {
  return db.refund.findUnique({ where: { id }, select: REFUND_SELECT });
}

/** [VI] Kiểu khoản hoàn đọc từ DB. / [EN] The refund row type. */
export type RefundRow = NonNullable<Awaited<ReturnType<typeof findRefund>>>;

/** [VI] Các khoản hoàn theo trạng thái, cũ trước. / [EN] Refunds by status, oldest first. */
export function refundsByStatus(
  db: TuitionDb,
  statuses: readonly ("PROPOSED" | "APPROVED" | "REJECTED" | "PAID")[],
  take: number,
) {
  return db.refund.findMany({
    where: { status: { in: [...statuses] } },
    select: REFUND_SELECT,
    orderBy: { proposedAt: "asc" },
    take,
  });
}

/** [VI] Các khoản hoàn của một HV, mới trước. / [EN] A student's refunds, newest first. */
export function refundsOfStudent(db: TuitionDb, studentId: string, take: number) {
  return db.refund.findMany({
    where: { studentId },
    select: REFUND_SELECT,
    orderBy: { proposedAt: "desc" },
    take,
  });
}

/** [VI] Đếm khoản hoàn theo trạng thái. / [EN] Counts refunds per status. */
export function refundCounts(db: TuitionDb) {
  return db.refund.groupBy({
    by: ["status"],
    where: { status: { in: ["PROPOSED", "APPROVED"] } },
    _count: { _all: true },
  });
}

/** [VI] Chủ TT duyệt/từ chối nếu vẫn chờ duyệt. / [EN] An owner decides if still proposed. */
export async function decideRefundRow(
  db: TuitionDb,
  id: string,
  input: { approve: boolean; byId: string; at: Date },
): Promise<boolean> {
  const { count } = await db.refund.updateMany({
    where: { id, status: "PROPOSED" },
    data: {
      status: input.approve ? "APPROVED" : "REJECTED",
      decidedById: input.byId,
      decidedAt: input.at,
    },
  });
  return count === 1;
}

/** [VI] Ghi đã chi nếu đã duyệt. / [EN] Marks paid if approved. */
export async function payRefundRow(
  db: TuitionDb,
  id: string,
  input: { byId: string; at: Date },
): Promise<boolean> {
  const { count } = await db.refund.updateMany({
    where: { id, status: "APPROVED" },
    data: { status: "PAID", paidById: input.byId, paidAt: input.at },
  });
  return count === 1;
}

// ───────────── G2-22: công nợ đầu kỳ / opening debt ─────────────

/** [VI] Khoản thu của lượt học kèm số lần đóng. / [EN] An enrollment's charge with its payment count. */
export function chargeWithPayments(db: TuitionDb, enrollmentId: string) {
  return db.charge.findUnique({
    where: { enrollmentId },
    select: { id: true, paidVnd: true, _count: { select: { payments: true } } },
  });
}

/**
 * [VI] Xóa khoản thu chưa đóng (đợt, giảm giá, yêu cầu duyệt, mã chuyển khoản xóa theo). / [EN] Deletes an unpaid charge.
 * @req T
 */
export async function deleteCharge(db: TuitionDb, chargeId: string): Promise<void> {
  await db.charge.delete({ where: { id: chargeId } });
}
