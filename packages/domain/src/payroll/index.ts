/**
 * [VI] API công khai của module payroll (ADR-0002, G6-02): bảng lương tháng cho Chủ TT (tính từ buổi đã xác nhận ×
 *      mức lương), chốt và mở lại, GV xem lương của mình. Không phát sự kiện (ADR-0003); đọc đồng bộ attendance và
 *      teachers. `payrollRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the payroll module (ADR-0002, G6-02): the owner's monthly payroll (confirmed sessions × rates),
 *      closing and reopening, and teachers' own pay. Emits no events (ADR-0003); reads attendance and teachers
 *      synchronously. `payrollRuntime()` wires the DB for apps.
 * @req 3J
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { PayrollDeps } from "./service";

export {
  canCloseMonth,
  computePayroll,
  monthKey,
  monthOf,
  monthRange,
  parseMonth,
  rateOn,
  sessionPay,
  shiftMonth,
  type PayItem,
  type PayLine,
  type PaySession,
  type PayUnit,
  type RateEntry,
} from "./rules";
export {
  closePayroll,
  monthPayroll,
  myPayroll,
  reopenPayroll,
  type ClosePayrollResult,
  type MonthPayroll,
  type MyPayroll,
  type PayItemView,
  type PayLineView,
  type PayrollDeps,
  type PayrollFailure,
  type ReopenPayrollResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3J
 */
export function payrollRuntime(): PayrollDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
