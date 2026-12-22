/**
 * [VI] Dịch vụ báo cáo (3L, 3M, G6-03), tầng trên cùng nên chỉ đọc qua API công khai của module khác:
 *      - Dashboard cho Chủ TT và Giáo vụ: số HV theo trạng thái, công nợ (còn phải thu, quá hạn), chuyên cần 30 ngày,
 *        sĩ số và chuyên cần từng lớp đang học.
 *      - Phần tài chính chỉ Chủ TT (`finance.viewReports`): tiền thu, tiền hoàn, thực thu 6 tháng; lương GV tháng trước.
 *        Giáo vụ nhận `finance: null`, không có số doanh thu nào trong dữ liệu trả về.
 *      - Nhật ký hệ thống chỉ Chủ TT (`auditLog.view`), chỉ đọc: lọc theo khoảng ngày và tiền tố hành động, 50 dòng/trang.
 * [EN] Report service (3L, 3M, G6-03), the top tier, so it reads other modules only through their public APIs:
 *      - Dashboard for owners and staff: students per status, debt (outstanding, overdue), 30-day attendance, size and
 *        attendance of each running class.
 *      - The finance part is owner-only (`finance.viewReports`): collected, refunded and net for 6 months; last
 *        month's teacher pay. Staff get `finance: null`, so no revenue figure is ever in their payload.
 *      - The system log is owner-only (`auditLog.view`) and read-only: filtered by day window and action prefix, 50
 *        rows per page.
 * @req 3L, 3M, 7
 */
import { listAuditEntries } from "@ttt/audit";
import { can } from "@ttt/policy";
import { isAdminRole } from "@ttt/shared";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import {
  attendanceTallyBetween,
  classOverview,
  type ClassOverviewRow,
  type Tally,
} from "../attendance";
import type { DbClient, Transact } from "../kernel/runtime";
import { monthPayroll, shiftMonth, monthOf } from "../payroll";
import { studentHeadcount, type StudentStatusId } from "../students";
import { cashFlowBetween, tuitionCounts } from "../tuition";
import {
  changePercent,
  lastMonths,
  metadataPairs,
  REPORT_LIMITS,
  type AuditFilter,
} from "./rules";

/** [VI] Phụ thuộc của module reports. / [EN] Reports module dependencies. */
export interface ReportsDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

const DAY_MS = 86_400_000;

/** [VI] Tiền của một tháng (chỉ Chủ TT). / [EN] One month's money (owners only). */
export interface RevenueMonth {
  month: Date;
  collectedVnd: number;
  payments: number;
  refundedVnd: number;
  netVnd: number;
}

/** [VI] Phần tài chính của dashboard (chỉ Chủ TT). / [EN] The dashboard's finance part (owners only). */
export interface FinanceReport {
  months: RevenueMonth[];
  /** [VI] % thực thu tháng này so với tháng trước. / [EN] This month's net vs last month, in percent. */
  changePercent: number | null;
  payroll: { month: Date; totalVnd: number; closed: boolean; teachers: number } | null;
}

/** [VI] Dashboard báo cáo. / [EN] The report dashboard. */
export interface ReportDashboard {
  generatedAt: Date;
  students: Record<StudentStatusId, number>;
  debt: { outstandingVnd: number; overdueVnd: number; open: number; overdue: number };
  attendance: { from: Date; to: Date; rate: number | null; counts: Tally; sessions: number };
  classes: { rows: ClassOverviewRow[]; total: number };
  finance: FinanceReport | null;
}

/**
 * [VI] Dashboard cho Chủ TT, Giáo vụ (3L). GV, HV nhận null. Phần tài chính chỉ khi được `finance.viewReports`.
 * [EN] The dashboard for owners and staff (3L). Teachers and students get null. Finance only with
 *      `finance.viewReports`.
 * @req 3L, 7
 */
export async function reportDashboard(
  deps: ReportsDeps,
  session: SessionView,
): Promise<ReportDashboard | null> {
  if (!session.user.roles.some(isAdminRole)) return null;
  const now = deps.now();
  const range = { from: new Date(now.getTime() - REPORT_LIMITS.attendanceDays * DAY_MS), to: now };
  const [students, counts, attendance, classes, finance] = await Promise.all([
    studentHeadcount(deps.db),
    tuitionCounts(deps, session),
    attendanceTallyBetween(deps.db, range),
    classOverview(deps, session, REPORT_LIMITS.classRows),
    financeReport(deps, session, now),
  ]);
  if (!counts || !classes) return null;
  return {
    generatedAt: now,
    students,
    debt: {
      outstandingVnd: counts.outstandingVnd,
      overdueVnd: counts.overdueVnd,
      open: counts.open,
      overdue: counts.overdue,
    },
    attendance: { ...range, ...attendance },
    classes,
    finance,
  };
}

async function financeReport(
  deps: ReportsDeps,
  session: SessionView,
  now: Date,
): Promise<FinanceReport | null> {
  if (!can(toActor(session, now), "finance.viewReports").allowed) return null;
  const months = lastMonths(now, REPORT_LIMITS.revenueMonths);
  const lastMonth = shiftMonth(monthOf(now), -1);
  const [flows, payroll] = await Promise.all([
    cashFlowBetween(deps.db, months),
    monthPayroll(deps, session, lastMonth),
  ]);
  const rows = flows.map((flow, index) => ({
    month: months[index]?.month ?? flow.from,
    collectedVnd: flow.collectedVnd,
    payments: flow.payments,
    refundedVnd: flow.refundedVnd,
    netVnd: flow.collectedVnd - flow.refundedVnd,
  }));
  const current = rows.at(-1);
  const previous = rows.at(-2);
  return {
    months: rows,
    changePercent: current && previous ? changePercent(current.netVnd, previous.netVnd) : null,
    payroll: payroll
      ? {
          month: lastMonth,
          totalVnd: payroll.closed?.totalVnd ?? payroll.totalVnd,
          closed: payroll.closed !== null,
          teachers: payroll.lines.length,
        }
      : null,
  };
}

/** [VI] Một dòng nhật ký để hiển thị. / [EN] One log row for display. */
export interface AuditView {
  id: string;
  occurredAt: Date;
  /** [VI] Tên người làm; tác vụ hệ thống thì null. / [EN] The actor's name; null for system jobs. */
  actorName: string | null;
  actorRole: string | null;
  system: boolean;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: [string, string][];
}

/** [VI] Một trang nhật ký. / [EN] One page of the log. */
export interface AuditTrail {
  filter: AuditFilter;
  rows: AuditView[];
  total: number;
  pageCount: number;
}

/**
 * [VI] Nhật ký hệ thống cho Chủ TT (3M), chỉ đọc. Người khác nhận null.
 * [EN] The system log for owners (3M), read-only. Others get null.
 * @req 3M, 7
 */
export async function auditTrail(
  deps: ReportsDeps,
  session: SessionView,
  filter: AuditFilter,
): Promise<AuditTrail | null> {
  const now = deps.now();
  if (!can(toActor(session, now), "auditLog.view").allowed) return null;
  const size = REPORT_LIMITS.auditPageSize;
  const { rows, total } = await listAuditEntries(deps.db, {
    since: new Date(now.getTime() - filter.days * DAY_MS),
    until: new Date(now.getTime() + 60_000),
    ...(filter.actionPrefix ? { actionPrefix: filter.actionPrefix } : {}),
    skip: (filter.page - 1) * size,
    take: size,
  });
  const names = await userDisplayNames(
    deps.db,
    rows.map((row) => row.actorId),
  );
  return {
    filter,
    rows: rows.map((row) => ({
      id: row.id,
      occurredAt: row.occurredAt,
      actorName: row.actorId ? (names.get(row.actorId) ?? "—") : null,
      actorRole: row.actorRole,
      system: row.actorKind === "system",
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      details: metadataPairs(row.metadata),
    })),
    total,
    pageCount: Math.max(1, Math.min(Math.ceil(total / size), REPORT_LIMITS.auditMaxPage)),
  };
}
