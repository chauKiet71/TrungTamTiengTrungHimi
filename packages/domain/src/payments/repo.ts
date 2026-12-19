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
