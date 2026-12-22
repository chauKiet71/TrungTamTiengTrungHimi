/**
 * [VI] API công khai của module reports (ADR-0002, G6-03): dashboard số liệu cho Chủ TT và Giáo vụ (doanh thu, lương
 *      chỉ Chủ TT) và nhật ký hệ thống chỉ đọc cho Chủ TT. Tầng trên cùng: chỉ đọc qua API của module khác, không có
 *      bảng riêng, không phát sự kiện. `reportsRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the reports module (ADR-0002, G6-03): the figures dashboard for owners and staff (revenue and pay
 *      owner-only) and the owner's read-only system log. Top tier: reads only through other modules' APIs, owns no
 *      table, emits no events. `reportsRuntime()` wires the DB for apps.
 * @req 3L, 3M
 * @see ADR-0002
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { ReportsDeps } from "./service";

export {
  AUDIT_WINDOWS,
  changePercent,
  DEFAULT_AUDIT_WINDOW,
  fillPercent,
  lastMonths,
  metadataPairs,
  parseAuditFilter,
  REPORT_LIMITS,
  type AuditFilter,
  type AuditWindow,
  type ReportMonth,
} from "./rules";
export {
  auditTrail,
  reportDashboard,
  type AuditTrail,
  type AuditView,
  type FinanceReport,
  type ReportDashboard,
  type ReportsDeps,
  type RevenueMonth,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3L
 */
export function reportsRuntime(): ReportsDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
