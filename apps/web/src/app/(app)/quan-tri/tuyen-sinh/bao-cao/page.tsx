/**
 * [VI] Trang "Báo cáo tuyển sinh" (mục Q, G2B-06): chọn khoảng thời gian (30 ngày, 90 ngày, 12 tháng, tất cả), 4 ô số
 *      (lead mới, đã đăng ký, tỷ lệ chuyển đổi, đang tư vấn), bảng theo nguồn và theo người phụ trách có thanh tỷ lệ, lý
 *      do không đăng ký xếp nhiều trước. Chủ TT xem toàn trung tâm; Giáo vụ chỉ thấy lead mình phụ trách (trang ghi rõ).
 *      Người khác vào thì 404. Mỗi bảng là <table> thật để trình đọc màn hình đọc được; thanh màu chỉ để nhìn nhanh.
 * [EN] The "Enrolment report" page (section Q, G2B-06): period picker (30 days, 90 days, 12 months, all), 4 figures (new
 *      leads, enrolled, conversion rate, in progress), tables by source and by assignee with a rate bar, lost reasons
 *      most first. Owners see the whole centre; staff only the leads assigned to them (the page says so). Anyone else
 *      gets a 404. Each table is a real <table> for screen readers; the bars are only a visual aid.
 * @req Q, 7, 10
 */
import {
  enrolmentReport,
  LEAD_LOST_REASON_LABEL,
  LEAD_SOURCE_LABEL,
  leadsRuntime,
  parseReportPeriod,
  REPORT_PERIOD_LABEL,
  REPORT_PERIODS,
  type FunnelFigures,
  type ReportPeriod,
} from "@ttt/domain/leads";
import { ArrowLeft, ChartColumn, CircleSlash, Megaphone, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { FilterChips } from "@/components/list-controls";
import { LEADS_PAGE, percentText, REPORT_PAGE } from "@/lib/lead-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Báo cáo tuyển sinh" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const periodHref = (period: ReportPeriod) => `${REPORT_PAGE}?khoang=${period}`;

/**
 * [VI] Trang báo cáo tuyển sinh. / [EN] The enrolment report page.
 * @req Q, 10
 */
export default function EnrolmentReportPage({
  searchParams,
}: PageProps<"/quan-tri/tuyen-sinh/bao-cao">) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <ReportScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, khoảng thời gian và báo cáo. / [EN] Reads the session, period and report.
 * @req Q, 7
 */
async function ReportScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/tuyen-sinh/bao-cao">, "searchParams">) {
  const session = await requireSession();
  const period = parseReportPeriod(first((await searchParams).khoang));
  const report = await enrolmentReport(leadsRuntime(), session, period);
  if (!report) notFound();
  const { overall } = report;

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={LEADS_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Tuyển sinh
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Báo cáo tuyển sinh</h1>
      <p className="mt-2 max-w-prose text-muted">
        {report.scope === "all"
          ? "Toàn trung tâm, tính theo ngày tạo lead."
          : "Chỉ các lead bạn phụ trách, tính theo ngày tạo lead."}{" "}
        Tỷ lệ chuyển đổi = số đã đăng ký trên tổng số lead.
      </p>

      <div className="mt-6">
        <FilterChips
          label="Khoảng"
          options={REPORT_PERIODS.map((id) => ({
            label: REPORT_PERIOD_LABEL[id],
            href: periodHref(id),
            active: id === period,
          }))}
        />
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Lead mới" value={String(overall.total)} />
        <Figure label="Đã đăng ký" value={String(overall.enrolled)} tone="success" />
        <Figure label="Tỷ lệ chuyển đổi" value={percentText(overall.rate)} tone="brand" />
        <Figure
          label="Đang tư vấn"
          value={String(overall.open)}
          hint={overall.lost > 0 ? `${String(overall.lost)} không đăng ký` : undefined}
        />
      </dl>

      {overall.total === 0 ? (
        <p className="mt-8 rounded-card border border-dashed border-line px-5 py-8 text-center text-muted">
          Chưa có lead nào trong {REPORT_PERIOD_LABEL[period].toLowerCase()} qua. Chọn khoảng dài
          hơn để xem.
        </p>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <Block id="theo-nguon" title="Theo nguồn" icon={Megaphone} wide>
            <FunnelTable
              caption="Lead và tỷ lệ chuyển đổi theo nguồn"
              head="Nguồn"
              rows={report.bySource
                .filter((row) => row.total > 0)
                .map((row) => ({ key: row.source, name: LEAD_SOURCE_LABEL[row.source], ...row }))}
            />
          </Block>
          <Block
            id="theo-nguoi"
            title={report.scope === "all" ? "Theo người phụ trách" : "Của bạn"}
            icon={UserRound}
          >
            <FunnelTable
              caption="Lead và tỷ lệ chuyển đổi theo người phụ trách"
              head="Người phụ trách"
              rows={report.byAssignee.map((row) => ({
                key: row.assigneeId ?? "none",
                name: row.assigneeId
                  ? (report.names[row.assigneeId] ?? "Tài khoản đã xóa")
                  : "Chưa giao",
                ...row,
              }))}
            />
          </Block>
          <Block id="ly-do" title="Lý do không đăng ký" icon={CircleSlash}>
            {report.lostReasons.length === 0 ? (
              <p className="text-sm text-muted">Chưa có lead nào chọn “Không đăng ký”.</p>
            ) : (
              <ul className="space-y-3">
                {report.lostReasons.map((item) => (
                  <li key={item.reason}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">{LEAD_LOST_REASON_LABEL[item.reason]}</span>
                      <span className="text-sm text-muted tabular-nums">
                        {String(item.count)} · {percentText(item.share)}
                      </span>
                    </div>
                    <Bar value={item.share} tone="bg-warning" />
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </div>
      )}
    </div>
  );
}

/** [VI] Một ô số. / [EN] One figure tile. */
function Figure({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "success" | "brand";
}) {
  return (
    <div className="rounded-card border border-line bg-surface p-4 shadow-card">
      <dt className="text-sm text-muted">{label}</dt>
      <dd
        className={`mt-1 font-heading text-3xl tabular-nums ${
          tone === "success" ? "text-success" : tone === "brand" ? "text-brand" : ""
        }`}
      >
        {value}
      </dd>
      {hint ? <dd className="mt-0.5 text-xs text-muted">{hint}</dd> : null}
    </div>
  );
}

/** [VI] Một khối có tiêu đề. / [EN] A titled block. */
function Block({
  id,
  title,
  icon: Icon,
  wide,
  children,
}: {
  id: string;
  title: string;
  icon: typeof Megaphone;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={`rounded-card border border-line bg-surface p-5 shadow-card ${wide ? "lg:col-span-2" : ""}`}
    >
      <h2 id={id} className="mb-4 flex items-center gap-2 font-heading text-xl">
        <Icon className="size-5 text-muted" aria-hidden />
        {title}
      </h2>
      {children}
    </section>
  );
}

/** [VI] Thanh tỷ lệ chỉ để nhìn (số đã có trong chữ). / [EN] A visual-only rate bar (the number is in the text). */
function Bar({ value, tone }: { value: number | null; tone: string }) {
  const width = Math.round(Math.max(0, Math.min(1, value ?? 0)) * 100);
  return (
    <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${String(width)}%` }} />
    </div>
  );
}

/**
 * [VI] Bảng phễu: tên, số lead, đã đăng ký, tỷ lệ (kèm thanh). / [EN] Funnel table: name, leads, enrolled, rate.
 * @req Q, 10
 */
function FunnelTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string;
  rows: ({ key: string; name: string } & FunnelFigures)[];
}) {
  return (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
          <th scope="col" className="py-2 pr-3 font-semibold">
            {head}
          </th>
          <th scope="col" className="py-2 pr-3 text-right font-semibold">
            Lead
          </th>
          <th scope="col" className="py-2 pr-3 text-right font-semibold">
            Đăng ký
          </th>
          <th scope="col" className="w-24 py-2 text-right font-semibold sm:w-40">
            Tỷ lệ
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row" className="py-3 pr-3 font-semibold">
              {row.name}
              {row.lost > 0 ? (
                <span className="block text-xs font-normal text-muted">
                  {String(row.lost)} không đăng ký · {String(row.open)} đang tư vấn
                </span>
              ) : row.open > 0 ? (
                <span className="block text-xs font-normal text-muted">
                  {String(row.open)} đang tư vấn
                </span>
              ) : null}
            </th>
            <td className="py-3 pr-3 text-right tabular-nums">{String(row.total)}</td>
            <td className="py-3 pr-3 text-right tabular-nums">{String(row.enrolled)}</td>
            <td className="py-3 text-right">
              <span className="font-semibold tabular-nums">{percentText(row.rate)}</span>
              <Bar value={row.rate} tone="bg-success" />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** [VI] Khung chờ khi đang tải. / [EN] The loading skeleton. */
function ReportSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10" aria-busy="true">
      <div className="flex items-center gap-2 text-muted">
        <ChartColumn className="size-5" aria-hidden />
        Đang tải báo cáo…
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-24 animate-pulse rounded-card bg-surface-2" />
        ))}
      </div>
    </div>
  );
}
