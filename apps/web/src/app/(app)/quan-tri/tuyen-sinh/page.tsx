/**
 * [VI] Màn hình "Tuyển sinh" cho Chủ TT và Giáo vụ (mục Q, G2B-01): danh sách người đang được tư vấn, liên hệ gần nhất
 *      trước; lọc theo trạng thái (kèm số lead mỗi trạng thái), nút "Của tôi" chỉ xem lead mình phụ trách, tìm không
 *      dấu theo họ tên, SĐT, email hoặc mã TS-xxxxxx, 30 lead mỗi trang. Lối tắt "Thêm lead" và "Nhập từ Excel".
 *      Người khác vào thì 404.
 * [EN] The "Enrolment" screen for owners and staff (section Q, G2B-01): leads being counselled, most recently contacted
 *      first; filters by status (with counts), a "Mine" toggle for the caller's own leads, accent-free search by name,
 *      phone, email or TS code, 30 per page. Shortcuts to "Add lead" and "Import from Excel". Anyone else gets a 404.
 * @req Q, 7, 10
 */
import {
  LEAD_NEED_LABEL,
  LEAD_SOURCE_LABEL,
  LEAD_STATUS_LABEL,
  LEAD_STATUSES,
  APPOINTMENT_KIND_LABEL,
  leadList,
  leadsRuntime,
  myAppointmentsToday,
  type AppointmentView,
  type LeadListRow,
} from "@ttt/domain/leads";
import { Badge, cx, FIELD_CLASS } from "@ttt/ui";
import {
  AlarmClock,
  ArrowLeft,
  ChartColumn,
  ChevronRight as Go,
  FileSpreadsheet,
  Megaphone,
  Search,
  UserPlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FilterChips, PageLink } from "@/components/list-controls";
import {
  LEADS_PAGE,
  leadHref,
  leadsHref,
  leadWhen,
  NEW_LEAD_PAGE,
  REPORT_PAGE,
  STATUS_SLUG,
  STATUS_TONE,
  statusOfSlug,
} from "@/lib/lead-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tuyển sinh" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang danh sách lead. / [EN] The lead list page.
 * @req Q, 10
 */
export default function LeadsPage({ searchParams }: PageProps<"/quan-tri/tuyen-sinh">) {
  return (
    <Suspense fallback={<LeadsSkeleton />}>
      <LeadsScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, bộ lọc và danh sách lead. / [EN] Reads the session, filters and lead list.
 * @req Q, 7
 */
async function LeadsScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/tuyen-sinh">, "searchParams">) {
  const session = await requireSession();
  const params = await searchParams;
  const filters = {
    status: statusOfSlug(first(params["trang-thai"])),
    mine: first(params["cua-toi"]) === "1",
    q: (first(params.q) ?? "").trim().slice(0, 80),
    page: Math.max(1, Number.parseInt(first(params.trang) ?? "1", 10) || 1),
  };
  const deps = leadsRuntime();
  const [result, today] = await Promise.all([
    leadList(deps, session, filters),
    myAppointmentsToday(deps, session),
  ]);
  if (!result.ok) notFound();
  const { view } = result;
  const everyone = LEAD_STATUSES.reduce((sum, id) => sum + view.counts[id], 0);
  const pageCount = Math.max(1, Math.ceil(view.total / view.pageSize));
  const filtered = Boolean(filters.status || filters.q || filters.mine);

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Trang chủ
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Tuyển sinh</h1>
          <p className="mt-2 max-w-prose text-muted">
            Người đang được tư vấn. Đổi trạng thái sau mỗi lần liên hệ; lead không liên hệ 12 tháng
            sẽ tự xóa.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={REPORT_PAGE}
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-line bg-surface px-4 text-[15px] font-semibold hover:bg-surface-2"
          >
            <ChartColumn className="size-5" aria-hidden />
            Báo cáo
          </Link>
          <Link
            href="/quan-tri/nhap-du-lieu"
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-line bg-surface px-4 text-[15px] font-semibold hover:bg-surface-2"
          >
            <FileSpreadsheet className="size-5" aria-hidden />
            Nhập từ Excel
          </Link>
          <Link
            href={NEW_LEAD_PAGE}
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-cta px-4 text-[15px] font-semibold whitespace-nowrap text-cta-fg transition-colors duration-150 hover:bg-cta-hover"
          >
            <UserPlus className="size-5" aria-hidden />
            Thêm lead
          </Link>
        </div>
      </div>

      {today.length > 0 ? <TodayAppointments items={today} /> : null}

      <section aria-label="Bộ lọc" className="mt-8 space-y-3">
        <form action={LEADS_PAGE} role="search" className="relative">
          {filters.status ? (
            <input type="hidden" name="trang-thai" value={STATUS_SLUG[filters.status]} />
          ) : null}
          {filters.mine ? <input type="hidden" name="cua-toi" value="1" /> : null}
          <label htmlFor="lead-search" className="sr-only">
            Tìm theo họ tên, số điện thoại, email hoặc mã lead
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            id="lead-search"
            name="q"
            type="search"
            defaultValue={filters.q}
            maxLength={80}
            placeholder="Tìm họ tên, SĐT, email hoặc mã TS"
            autoComplete="off"
            className={cx(FIELD_CLASS, "pl-11")}
          />
        </form>
        <FilterChips
          label="Trạng thái"
          options={[
            {
              label: "Tất cả",
              count: everyone,
              href: leadsHref({ ...filters, status: undefined, page: 1 }),
              active: !filters.status,
            },
            ...LEAD_STATUSES.map((status) => ({
              label: LEAD_STATUS_LABEL[status],
              count: view.counts[status],
              href: leadsHref({ ...filters, status, page: 1 }),
              active: filters.status === status,
            })),
          ]}
        />
        <FilterChips
          label="Người phụ trách"
          options={[
            {
              label: "Mọi người",
              href: leadsHref({ ...filters, mine: false, page: 1 }),
              active: !filters.mine,
            },
            {
              label: "Của tôi",
              href: leadsHref({ ...filters, mine: true, page: 1 }),
              active: filters.mine,
            },
          ]}
        />
      </section>

      <section aria-labelledby="lead-list-title" className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="lead-list-title" className="font-heading text-xl">
            {filtered ? "Kết quả" : "Mọi lead"}
          </h2>
          <span className="text-sm text-muted tabular-nums">{view.total} lead</span>
        </div>

        {view.rows.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
              <Megaphone className="size-6" aria-hidden />
            </span>
            <p className="mt-3 font-semibold">
              {filtered ? "Không có lead nào khớp." : "Chưa có lead nào."}
            </p>
            {filtered ? (
              <Link
                href={LEADS_PAGE}
                className="mt-2 inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                Bỏ bộ lọc
              </Link>
            ) : (
              <p className="mt-1 max-w-sm text-sm text-muted">
                Thêm người vừa hỏi khóa học, hoặc nhập danh sách cũ từ Excel.
              </p>
            )}
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
            {view.rows.map((row) => (
              <LeadRowView key={row.id} row={row} />
            ))}
          </ul>
        )}

        {pageCount > 1 ? (
          <nav
            aria-label="Phân trang"
            className="mt-4 flex items-center justify-between gap-3 text-sm"
          >
            <PageLink
              href={leadsHref({ ...filters, page: view.page - 1 })}
              disabled={view.page <= 1}
              direction="prev"
            />
            <span className="text-muted tabular-nums">
              Trang {view.page}/{pageCount}
            </span>
            <PageLink
              href={leadsHref({ ...filters, page: view.page + 1 })}
              disabled={view.page >= pageCount}
              direction="next"
            />
          </nav>
        ) : null}
      </section>
    </div>
  );
}

/**
 * [VI] Một lead: bấm cả dòng để mở chi tiết. Điện thoại xếp dọc, máy tính dàn ngang.
 * [EN] One lead: the whole row opens the detail. Stacked on phones, spread out on desktop.
 * @req Q, 10
 */
function LeadRowView({ row }: { row: LeadListRow }) {
  return (
    <li className="relative flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            href={leadHref(row.id)}
            className="font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-ctl focus-visible:after:outline-2 focus-visible:after:outline-brand"
          >
            {row.fullName}
          </Link>
          <span className="font-mono text-xs text-muted">{row.code}</span>
        </div>
        <p className="mt-0.5 text-sm text-muted">
          {row.phone ?? row.email ?? ""}
          {" · "}
          {LEAD_NEED_LABEL[row.need]}
          {" · "}
          {LEAD_SOURCE_LABEL[row.source]}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {row.assigneeName ? `Phụ trách: ${row.assigneeName}` : "Chưa có người phụ trách"}
          {" · "}
          Liên hệ {leadWhen(row.lastContactAt)}
        </p>
      </div>
      <Badge tone={STATUS_TONE[row.status]}>{LEAD_STATUS_LABEL[row.status]}</Badge>
      <Go className="hidden size-4 shrink-0 text-muted sm:block" aria-hidden />
    </li>
  );
}

/**
 * [VI] G2B-02: lịch hẹn của tôi tới hết hôm nay (lịch quá giờ chưa đóng lên đầu, có nhãn), bấm để mở lead.
 * [EN] G2B-02: my appointments up to the end of today (overdue open ones first, tagged); each opens the lead.
 * @req Q, 10
 */
function TodayAppointments({ items }: { items: AppointmentView[] }) {
  return (
    <section
      aria-labelledby="today-appointments"
      className="mt-6 rounded-card border border-brand/30 bg-brand/5 p-4"
    >
      <h2 id="today-appointments" className="flex items-center gap-2 font-heading text-lg">
        <AlarmClock className="size-5 text-brand" aria-hidden />
        Lịch hẹn hôm nay của bạn
      </h2>
      <ul className="mt-2 divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="relative flex items-center gap-3 py-2.5">
            <span className="w-12 shrink-0 font-semibold tabular-nums">
              {leadWhen(item.at).slice(0, 5)}
            </span>
            <div className="min-w-0 flex-1">
              <Link
                href={leadHref(item.leadId)}
                className="font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-ctl focus-visible:after:outline-2 focus-visible:after:outline-brand"
              >
                {item.leadName}
              </Link>
              <span className="ml-2 text-sm text-muted">
                {APPOINTMENT_KIND_LABEL[item.kind]} · {item.leadCode}
              </span>
            </div>
            {item.overdue ? <Badge tone="warning">Quá giờ</Badge> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function LeadsSkeleton() {
  return (
    <div aria-hidden>
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
        <div className="skeleton h-4 w-24 rounded" />
        <div className="skeleton h-9 w-48 rounded" />
        <div className="skeleton h-12 w-full rounded-ctl" />
        <div className="skeleton h-10 w-full max-w-xl rounded-full" />
        <div className="skeleton mt-6 h-96 rounded-card" />
      </div>
    </div>
  );
}
