/**
 * [VI] Trang "Hóa đơn điện tử" (mục U, G2B-07) cho Chủ TT và Giáo vụ (người khác 404): lời báo khi chưa kết nối nhà
 *      cung cấp (Chủ TT có nút tới cài đặt), bộ lọc Nháp / Lỗi phát hành / Đã phát hành có số đếm, mỗi dòng mã HĐ, HV,
 *      nội dung, số tiền, trạng thái (lỗi quá 24 giờ có nhãn đỏ) và bấm vào để xem, phát hành hoặc sửa người mua.
 * [EN] The "E-invoices" page (section U, G2B-07) for owners and staff (others get a 404): a notice when no provider is
 *      connected (owners get a settings button), Draft / Failed / Issued filter chips with counts, each row showing the
 *      invoice code, student, line, amount and status (failures over 24 hours get a red badge), opening the invoice to
 *      view, issue or edit the buyer.
 * @req U, 7, 10
 */
import {
  INVOICE_KIND_LABEL,
  INVOICE_STATUS_LABEL,
  invoiceList,
  invoicingRuntime,
  PROVIDER_LABEL,
} from "@ttt/domain/invoicing";
import { Badge, buttonClass, NoticeBox } from "@ttt/ui";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FilterChips } from "@/components/list-controls";
import {
  INVOICE_SETTINGS_PAGE,
  invoiceHref,
  invoiceListHref,
  issueErrorText,
  STATUS_SLUG,
  STATUS_TONE,
  statusOfSlug,
} from "@/lib/invoice-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { dayText, formatVnd, TUITION_PAGE } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Hóa đơn điện tử" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang danh sách hóa đơn. / [EN] The invoice list page.
 * @req U
 */
export default function InvoicesRoute(props: PageProps<"/quan-tri/hoa-don">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-11 rounded-ctl" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <InvoicesScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc danh sách theo bộ lọc (404 với HV, GV). / [EN] Reads the filtered list (404 for students, teachers).
 * @req U, 7
 */
async function InvoicesScreen({ searchParams }: PageProps<"/quan-tri/hoa-don">) {
  const session = await requireSession();
  const query = await searchParams;
  const slug = first(query["trang-thai"]);
  const status = statusOfSlug(slug);
  const page = Math.max(1, Number.parseInt(first(query.trang) ?? "1", 10) || 1);
  const view = await invoiceList(invoicingRuntime(), session, { status, page });
  if (!view) notFound();
  const pageCount = Math.max(1, Math.ceil(view.total / view.pageSize));
  const activeSlug = status ? (slug ?? null) : null;
  const all = view.counts.DRAFT + view.counts.ISSUING + view.counts.ISSUED + view.counts.FAILED;

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={TUITION_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Học phí
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl leading-tight">Hóa đơn điện tử</h1>
        {view.isOwner ? (
          <Link
            href={INVOICE_SETTINGS_PAGE}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            <Settings className="size-4" aria-hidden />
            Cài đặt hóa đơn
          </Link>
        ) : null}
      </div>
      <p className="mt-2 max-w-prose text-muted">
        Mỗi khoản đóng học phí có một hóa đơn nháp, hoàn phí có hóa đơn điều chỉnh giảm.{" "}
        {view.autoIssue
          ? "Hệ thống tự phát hành trong vòng một phút."
          : view.canIssue
            ? "Mở một hóa đơn để phát hành."
            : "Chủ trung tâm phát hành, hoặc bật cho Giáo vụ phát hành."}
      </p>

      {!view.providerReady ? (
        <div className="mt-5">
          <NoticeBox tone="warning" title="Chưa kết nối nhà cung cấp hóa đơn điện tử.">
            {view.isOwner ? (
              <>
                Hóa đơn nháp vẫn được tạo và giữ lại.{" "}
                <Link href={INVOICE_SETTINGS_PAGE} className="font-semibold underline">
                  Mở cài đặt hóa đơn
                </Link>{" "}
                để chọn nhà cung cấp.
              </>
            ) : (
              "Hóa đơn nháp vẫn được tạo và giữ lại. Chủ trung tâm cần chọn nhà cung cấp."
            )}
          </NoticeBox>
        </div>
      ) : view.provider === "SANDBOX" ? (
        <div className="mt-5">
          <NoticeBox tone="info" title={`Đang dùng ${PROVIDER_LABEL.SANDBOX}.`}>
            Hóa đơn phát hành ở đây chỉ để thử, không có giá trị pháp lý.
          </NoticeBox>
        </div>
      ) : null}

      <div className="mt-6">
        <FilterChips
          label="Trạng thái"
          options={[
            {
              label: "Tất cả",
              href: invoiceListHref(null),
              active: activeSlug === null,
              count: all,
            },
            ...Object.entries(STATUS_SLUG).map(([key, id]) => ({
              label: INVOICE_STATUS_LABEL[id],
              href: invoiceListHref(key),
              active: activeSlug === key,
              count: id === "DRAFT" ? view.counts.DRAFT + view.counts.ISSUING : view.counts[id],
            })),
          ]}
        />
      </div>

      {view.rows.length === 0 ? (
        <div className="mt-6 rounded-card border border-dashed border-line px-6 py-12 text-center">
          <FileText className="mx-auto size-10 text-muted" aria-hidden />
          <p className="mt-3 font-semibold">Chưa có hóa đơn nào ở đây.</p>
          <p className="mt-1 text-sm text-muted">
            Hóa đơn nháp tự có khi Giáo vụ ghi nhận học phí.
          </p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {view.rows.map((row) => (
            <li key={row.id}>
              <Link
                href={invoiceHref(row.id)}
                className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{row.code}</span>
                    <span className="font-semibold break-words">{row.studentName}</span>
                    {row.studentCode ? (
                      <span className="text-sm text-muted">{row.studentCode}</span>
                    ) : null}
                  </p>
                  <p className="text-sm text-muted break-words">
                    {row.kind === "ADJUSTMENT" ? `${INVOICE_KIND_LABEL.ADJUSTMENT} · ` : ""}
                    {row.description} · {row.buyerName}
                  </p>
                  {row.status === "FAILED" ? (
                    <p className="text-sm text-danger">{issueErrorText(row.lastError)}</p>
                  ) : null}
                </div>
                <div className="flex flex-col items-end gap-1 text-right">
                  <span className="font-semibold tabular-nums">
                    {row.kind === "ADJUSTMENT" ? "−" : ""}
                    {formatVnd(row.amountVnd)}
                  </span>
                  <span className="flex flex-wrap justify-end gap-1">
                    {row.overdue ? <Badge tone="danger">Lỗi quá 24 giờ</Badge> : null}
                    <Badge tone={STATUS_TONE[row.status]}>{INVOICE_STATUS_LABEL[row.status]}</Badge>
                  </span>
                  <span className="text-xs text-muted">
                    {row.issuedAt
                      ? `Phát hành ${dayText(vnDay(row.issuedAt))}`
                      : `Tạo ${dayText(vnDay(row.createdAt))}`}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pageCount > 1 ? (
        <nav aria-label="Phân trang" className="mt-4 flex items-center justify-between gap-2">
          {view.page > 1 ? (
            <Link
              href={invoiceListHref(activeSlug, view.page - 1)}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              <ChevronLeft className="size-4" aria-hidden />
              Trang trước
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted">
            Trang {view.page}/{pageCount}
          </span>
          {view.page < pageCount ? (
            <Link
              href={invoiceListHref(activeSlug, view.page + 1)}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              Trang sau
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
