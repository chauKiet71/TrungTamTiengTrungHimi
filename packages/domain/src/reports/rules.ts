/**
 * [VI] Luật thuần của báo cáo (3L, 3M, G6-03): các tháng gần nhất theo giờ VN, % thay đổi, % lấp đầy lớp, đọc bộ lọc
 *      nhật ký hệ thống từ URL (khoảng ngày, tiền tố hành động, trang) và rút gọn metadata audit thành cặp khóa/giá
 *      trị ngắn để hiển thị.
 * [EN] Pure report rules (3L, 3M, G6-03): the latest months in Vietnam time, percent change, class fill percent, the
 *      system log filter parsed from the URL (day window, action prefix, page) and audit metadata flattened into short
 *      key/value pairs for display.
 * @req 3L, 3M
 */
import { monthOf, monthRange, shiftMonth } from "../payroll";

/** [VI] Giới hạn của báo cáo. / [EN] Report limits. */
export const REPORT_LIMITS = {
  /** [VI] Số tháng doanh thu hiện trên biểu đồ. / [EN] Revenue months on the chart. */
  revenueMonths: 6,
  /** [VI] Chuyên cần tính trong bao nhiêu ngày gần nhất. / [EN] Attendance window in days. */
  attendanceDays: 30,
  /** [VI] Số lớp tối đa trong bảng sĩ số. / [EN] Most classes in the class-size table. */
  classRows: 200,
  auditPageSize: 50,
  auditMaxPage: 200,
  /** [VI] Số cặp metadata tối đa mỗi dòng nhật ký. / [EN] Most metadata pairs per log row. */
  metadataPairs: 8,
  metadataValueChars: 60,
} as const;

/** [VI] Các khoảng ngày chọn được ở nhật ký. / [EN] Selectable log windows in days. */
export const AUDIT_WINDOWS = [1, 7, 30, 90, 365] as const;
export type AuditWindow = (typeof AUDIT_WINDOWS)[number];
export const DEFAULT_AUDIT_WINDOW: AuditWindow = 7;

/** [VI] Một tháng của báo cáo. / [EN] One report month. */
export interface ReportMonth {
  month: Date;
  from: Date;
  to: Date;
}

/**
 * [VI] `count` tháng gần nhất tính đến tháng hiện tại (giờ VN), cũ trước mới sau.
 * [EN] The latest `count` months up to the current one (Vietnam time), oldest first.
 * @req 3L
 */
export function lastMonths(now: Date, count: number): ReportMonth[] {
  const current = monthOf(now);
  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    const month = shiftMonth(current, index - count + 1);
    return { month, ...monthRange(month) };
  });
}

/**
 * [VI] % thay đổi so với kỳ trước, làm tròn; kỳ trước bằng 0 thì null (không so được).
 * [EN] Percent change from the previous period, rounded; null when the previous one is 0.
 * @req 3L
 */
export function changePercent(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/**
 * [VI] % lấp đầy lớp (sĩ số / tối đa), làm tròn; lớp không có sĩ số tối đa thì null.
 * [EN] Class fill percent (enrolled / max), rounded; null without a maximum.
 * @req 3L
 */
export function fillPercent(enrolled: number, max: number): number | null {
  if (max <= 0) return null;
  return Math.round((enrolled / max) * 100);
}

/** [VI] Bộ lọc nhật ký hệ thống đã kiểm. / [EN] A validated system log filter. */
export interface AuditFilter {
  days: AuditWindow;
  actionPrefix: string | null;
  page: number;
}

const ACTION_PREFIX = /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/;

/**
 * [VI] Đọc bộ lọc nhật ký từ URL: khoảng ngày ngoài danh sách thì về 7 ngày, tiền tố hành động sai dạng thì bỏ, trang
 *      ngoài 1..200 thì kẹp lại.
 * [EN] Reads the log filter from the URL: an unknown window falls back to 7 days, a malformed action prefix is
 *      dropped, the page is clamped to 1..200.
 * @req 3M
 */
export function parseAuditFilter(raw: {
  days?: string | undefined;
  action?: string | undefined;
  page?: string | undefined;
}): AuditFilter {
  const days = Number(raw.days);
  const window = (AUDIT_WINDOWS as readonly number[]).includes(days)
    ? (days as AuditWindow)
    : DEFAULT_AUDIT_WINDOW;
  const action = (raw.action ?? "").trim();
  const page = Math.floor(Number(raw.page));
  return {
    days: window,
    actionPrefix: ACTION_PREFIX.test(action) ? action : null,
    page: Number.isFinite(page) ? Math.min(Math.max(page, 1), REPORT_LIMITS.auditMaxPage) : 1,
  };
}

/**
 * [VI] Rút gọn metadata audit thành tối đa 8 cặp khóa/giá trị: chỉ giá trị đơn (chuỗi, số, đúng/sai), chuỗi dài bị cắt.
 *      Metadata đã được kiểm lúc ghi (không bí mật, không văn bản tự do) nên chỉ cần gọn cho màn hình.
 * [EN] Flattens audit metadata into at most 8 key/value pairs: scalar values only (string, number, boolean), long
 *      strings cut. Metadata was validated at write time (no secrets, no free text) so this only keeps it short.
 * @req 3M
 */
export function metadataPairs(metadata: unknown): [string, string][] {
  if (metadata === null || typeof metadata !== "object" || Array.isArray(metadata)) return [];
  const pairs: [string, string][] = [];
  for (const [key, value] of Object.entries(metadata as Record<string, unknown>)) {
    if (pairs.length >= REPORT_LIMITS.metadataPairs) break;
    let text: string;
    if (typeof value === "string") text = value;
    else if (typeof value === "number" || typeof value === "boolean") text = String(value);
    else continue;
    const limit = REPORT_LIMITS.metadataValueChars;
    pairs.push([key, text.length > limit ? `${text.slice(0, limit - 1)}…` : text]);
  }
  return pairs;
}
