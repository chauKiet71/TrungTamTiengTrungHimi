/**
 * [VI] Truy cập DB của module payments qua `ModuleDb<"payments">`: mã chuyển khoản theo đợt.
 * [EN] DB access for the payments module via `ModuleDb<"payments">`: transfer codes per installment.
 * @req I.5
 * @see ADR-0002
 */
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
