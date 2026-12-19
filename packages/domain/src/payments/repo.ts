/**
 * [VI] Truy cập DB của module payments qua `ModuleDb<"payments">`: mã chuyển khoản theo đợt (G2-15), giao dịch ngân
 *      hàng từ SePay (G2-16).
 * [EN] DB access for the payments module via `ModuleDb<"payments">`: transfer codes per installment (G2-15), bank
 *      transactions from SePay (G2-16).
 * @req I.5
 * @see ADR-0002
 */
import type { Prisma } from "@ttt/db";
import type { ModuleDb } from "../kernel/runtime";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type PaymentsDb = ModuleDb<"payments">;

/** [VI] Mã của một đợt. / [EN] An installment's code. */
export function findCodeByInstallment(db: PaymentsDb, installmentId: string) {
  return db.paymentCode.findUnique({ where: { installmentId }, select: { code: true } });
}

/** [VI] Đợt của một mã. / [EN] The installment of a code. */
export function findInstallmentByCode(db: PaymentsDb, code: string) {
  return db.paymentCode.findUnique({ where: { code }, select: { installmentId: true } });
}

/** [VI] Lưu mã mới cho một đợt. / [EN] Stores a new code for an installment. */
export function insertCode(db: PaymentsDb, data: { installmentId: string; code: string }) {
  return db.paymentCode.create({ data, select: { code: true } });
}

/** [VI] Giao dịch theo mã giao dịch SePay. / [EN] A transaction by SePay id. */
export function findTransactionBySepayId(db: PaymentsDb, sepayId: bigint) {
  return db.bankTransaction.findUnique({ where: { sepayId }, select: { id: true, status: true } });
}

/** [VI] Lưu giao dịch mới (trùng `sepayId` thì Postgres báo lỗi unique). / [EN] Stores a new transaction. */
export function insertTransaction(
  db: PaymentsDb,
  data: Prisma.BankTransactionUncheckedCreateInput,
) {
  return db.bankTransaction.create({ data, select: { id: true } });
}

/** [VI] Ghi kết quả đối chiếu. / [EN] Writes the matching outcome. */
export function finishTransaction(
  db: PaymentsDb,
  id: string,
  data: Pick<
    Prisma.BankTransactionUncheckedUpdateInput,
    "status" | "issue" | "installmentId" | "matchedVnd" | "excessVnd"
  >,
) {
  return db.bankTransaction.update({ where: { id }, data, select: { id: true } });
}

/** [VI] Lần nhận gần nhất theo nguồn. / [EN] The latest receipt time per source. */
export async function lastReceivedAt(
  db: PaymentsDb,
  source: "WEBHOOK" | "RECONCILE",
): Promise<Date | null> {
  const row = await db.bankTransaction.findFirst({
    where: { source },
    orderBy: { receivedAt: "desc" },
    select: { receivedAt: true },
  });
  return row?.receivedAt ?? null;
}

// ───────────── Giáo vụ xử lý giao dịch (G2-18) / Staff handling (G2-18) ─────────────

const TRANSACTION_SELECT = {
  id: true,
  sepayId: true,
  source: true,
  direction: true,
  amountVnd: true,
  content: true,
  referenceCode: true,
  gateway: true,
  accountNumber: true,
  transactionAt: true,
  status: true,
  issue: true,
  installmentId: true,
  matchedVnd: true,
  excessVnd: true,
  receivedAt: true,
  resolvedAt: true,
  resolvedById: true,
  matchedById: true,
  resolution: true,
  resolutionNote: true,
  proposedById: true,
  proposedAt: true,
} as const;

/** [VI] Một giao dịch đầy đủ. / [EN] One full transaction. */
export function findTransaction(db: PaymentsDb, id: string) {
  return db.bankTransaction.findUnique({ where: { id }, select: TRANSACTION_SELECT });
}

/** [VI] Giao dịch chưa xử lý xong theo trạng thái, mới trước. / [EN] Open transactions by status, newest first. */
export function openTransactions(
  db: PaymentsDb,
  status: "UNMATCHED" | "NEEDS_REVIEW",
  take: number,
) {
  return db.bankTransaction.findMany({
    where: { status, resolvedAt: null },
    orderBy: { transactionAt: "desc" },
    select: TRANSACTION_SELECT,
    take,
  });
}

/** [VI] Đếm giao dịch chưa xử lý theo trạng thái. / [EN] Counts open transactions per status. */
export function countOpen(db: PaymentsDb) {
  return db.bankTransaction.groupBy({
    by: ["status", "resolution"],
    where: { status: { in: ["UNMATCHED", "NEEDS_REVIEW"] }, resolvedAt: null },
    _count: { _all: true },
  });
}

/** [VI] Giao dịch trong khoảng thời gian, cũ trước. / [EN] Transactions in a time range, oldest first. */
export function transactionsBetween(db: PaymentsDb, from: Date, to: Date, take: number) {
  return db.bankTransaction.findMany({
    where: { transactionAt: { gte: from, lt: to } },
    orderBy: { transactionAt: "asc" },
    select: TRANSACTION_SELECT,
    take,
  });
}

/**
 * [VI] Cập nhật nếu giao dịch còn đúng trạng thái đã đọc (chống hai người bấm cùng lúc). Trả số dòng đổi.
 * [EN] Updates only if the row still has the state that was read (guards double clicks). Returns rows changed.
 */
export async function updateIfUnchanged(
  db: PaymentsDb,
  row: { id: string; status: string; excessVnd: bigint; resolution: string | null },
  data: Prisma.BankTransactionUncheckedUpdateManyInput,
): Promise<number> {
  const result = await db.bankTransaction.updateMany({
    where: {
      id: row.id,
      status: row.status as "UNMATCHED" | "NEEDS_REVIEW",
      excessVnd: row.excessVnd,
      resolvedAt: null,
      resolution: row.resolution as "REFUND_PROPOSED" | null,
    },
    data,
  });
  return result.count;
}
