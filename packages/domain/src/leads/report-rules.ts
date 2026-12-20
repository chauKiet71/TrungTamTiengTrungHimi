/**
 * [VI] Luật báo cáo tuyển sinh (mục Q, G2B-06), hàm thuần không đụng DB:
 *      - Khoảng thời gian tính theo ngày tạo lead: 30 ngày, 90 ngày (mặc định), 12 tháng, hoặc tất cả.
 *      - Tỷ lệ chuyển đổi = số lead "Đã đăng ký" / tổng số lead tạo trong khoảng. Lead còn đang tư vấn vẫn nằm ở mẫu
 *        số, nên khoảng gần đây có tỷ lệ thấp hơn; vì vậy báo cáo hiện thêm số "đang tư vấn" để người đọc hiểu.
 *      - Lý do không đăng ký: đếm lead "Không đăng ký" theo lý do, kèm phần trăm trên tổng số lead không đăng ký.
 *      - Chia theo nguồn và theo người phụ trách; lead chưa giao người phụ trách gom vào một dòng riêng.
 * [EN] Enrolment report rules (section Q, G2B-06), pure functions with no DB access:
 *      - The period goes by the lead's creation date: 30 days, 90 days (default), 12 months, or all time.
 *      - Conversion rate = "enrolled" leads / all leads created in the period. Leads still being counselled stay in
 *        the denominator, so recent periods read lower; the report therefore also shows the "in progress" count.
 *      - Lost reasons: "lost" leads counted per reason, with the share of all lost leads.
 *      - Split by source and by assignee; leads without an assignee share one separate row.
 * @req Q, 7
 */
import {
  LEAD_LOST_REASONS,
  LEAD_SOURCES,
  type LeadLostReasonId,
  type LeadSourceId,
  type LeadStatusId,
} from "./rules";

/** [VI] Các khoảng thời gian của báo cáo. / [EN] The report periods. */
export const REPORT_PERIODS = ["30d", "90d", "12m", "all"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

/** [VI] Khoảng mặc định. / [EN] The default period. */
export const DEFAULT_REPORT_PERIOD: ReportPeriod = "90d";

/** [VI] Nhãn khoảng thời gian. / [EN] Period labels. */
export const REPORT_PERIOD_LABEL: Readonly<Record<ReportPeriod, string>> = {
  "30d": "30 ngày",
  "90d": "90 ngày",
  "12m": "12 tháng",
  all: "Tất cả",
};

/**
 * [VI] Đọc khoảng thời gian từ URL; giá trị lạ thành mặc định. / [EN] Parses the period; unknown values fall back.
 * @req Q
 */
export function parseReportPeriod(value: string | undefined): ReportPeriod {
  return (REPORT_PERIODS as readonly string[]).includes(value ?? "")
    ? (value as ReportPeriod)
    : DEFAULT_REPORT_PERIOD;
}

/**
 * [VI] Mốc bắt đầu của khoảng (null = tất cả). / [EN] The period's start instant (null = all time).
 * @req Q
 */
export function reportSince(period: ReportPeriod, now: Date): Date | null {
  const DAY = 24 * 3_600_000;
  if (period === "30d") return new Date(now.getTime() - 30 * DAY);
  if (period === "90d") return new Date(now.getTime() - 90 * DAY);
  if (period === "12m") return new Date(now.getTime() - 365 * DAY);
  return null;
}

/** [VI] Một nhóm đếm từ DB. / [EN] One counted group from the DB. */
export interface ReportCountRow {
  source: LeadSourceId;
  status: LeadStatusId;
  lostReason: LeadLostReasonId | null;
  assigneeId: string | null;
  count: number;
}

/** [VI] Số liệu một dòng (nguồn hoặc người phụ trách). / [EN] Figures of one row (source or assignee). */
export interface FunnelFigures {
  total: number;
  enrolled: number;
  lost: number;
  /** [VI] Còn đang tư vấn (chưa đăng ký, chưa từ chối). / [EN] Still being counselled. */
  open: number;
  /** [VI] Tỷ lệ chuyển đổi 0..1, null khi chưa có lead. / [EN] Conversion rate 0..1, null with no leads. */
  rate: number | null;
}

/** [VI] Báo cáo đã gom. / [EN] The aggregated report. */
export interface EnrolmentReport {
  overall: FunnelFigures;
  bySource: ({ source: LeadSourceId } & FunnelFigures)[];
  byAssignee: ({ assigneeId: string | null } & FunnelFigures)[];
  lostReasons: { reason: LeadLostReasonId; count: number; share: number }[];
}

const empty = (): FunnelFigures => ({ total: 0, enrolled: 0, lost: 0, open: 0, rate: null });

const add = (figures: FunnelFigures, row: ReportCountRow): void => {
  figures.total += row.count;
  if (row.status === "ENROLLED") figures.enrolled += row.count;
  else if (row.status === "LOST") figures.lost += row.count;
  else figures.open += row.count;
};

const settle = <T extends FunnelFigures>(figures: T): T => ({
  ...figures,
  rate: figures.total > 0 ? figures.enrolled / figures.total : null,
});

/**
 * [VI] Gom các nhóm đếm thành báo cáo: tổng, theo nguồn (đủ 7 nguồn theo thứ tự cố định, kể cả nguồn bằng 0), theo
 *      người phụ trách (nhiều lead trước, người chưa giao ở cuối), lý do không đăng ký (nhiều trước, bỏ lý do bằng 0).
 * [EN] Folds counted groups into the report: overall, by source (all 7 sources in fixed order, zeros included), by
 *      assignee (most leads first, unassigned last), lost reasons (most first, zero reasons dropped).
 * @req Q, 7
 */
export function buildEnrolmentReport(rows: readonly ReportCountRow[]): EnrolmentReport {
  const overall = empty();
  const sources = new Map<LeadSourceId, FunnelFigures>(LEAD_SOURCES.map((id) => [id, empty()]));
  const assignees = new Map<string | null, FunnelFigures>();
  const reasons = new Map<LeadLostReasonId, number>();
  for (const row of rows) {
    if (row.count <= 0) continue;
    add(overall, row);
    const source = sources.get(row.source);
    if (source) add(source, row);
    let assignee = assignees.get(row.assigneeId);
    if (!assignee) {
      assignee = empty();
      assignees.set(row.assigneeId, assignee);
    }
    add(assignee, row);
    if (row.status === "LOST") {
      const reason = row.lostReason ?? "OTHER";
      reasons.set(reason, (reasons.get(reason) ?? 0) + row.count);
    }
  }
  const lostTotal = [...reasons.values()].reduce((sum, count) => sum + count, 0);
  return {
    overall: settle(overall),
    bySource: LEAD_SOURCES.map((source) => settle({ source, ...(sources.get(source) ?? empty()) })),
    byAssignee: [...assignees.entries()]
      .map(([assigneeId, figures]) => settle({ assigneeId, ...figures }))
      .sort((a, b) => {
        if ((a.assigneeId === null) !== (b.assigneeId === null))
          return a.assigneeId === null ? 1 : -1;
        return b.total - a.total || b.enrolled - a.enrolled;
      }),
    lostReasons: LEAD_LOST_REASONS.filter((reason) => (reasons.get(reason) ?? 0) > 0)
      .map((reason) => {
        const count = reasons.get(reason) ?? 0;
        return { reason, count, share: count / lostTotal };
      })
      .sort((a, b) => b.count - a.count),
  };
}
