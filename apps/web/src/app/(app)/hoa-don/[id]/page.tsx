/**
 * [VI] Một hóa đơn điện tử để xem, in và tải XML (mục U, G2B-07): bên bán, bên mua, nội dung, tiền trước thuế, thuế,
 *      tổng cộng bằng số và bằng chữ, ký hiệu và số hóa đơn khi đã phát hành, hóa đơn gốc khi là điều chỉnh. Chủ TT,
 *      Giáo vụ thấy thêm khung xử lý: trạng thái, lý do lỗi, nút Phát hành / Phát hành lại, sửa người mua khi chưa phát
 *      hành. HV chỉ mở được hóa đơn đã phát hành của mình; còn lại 404.
 * [EN] One e-invoice to view, print and download as XML (section U, G2B-07): seller, buyer, line, net amount, VAT,
 *      total in digits and words, series and number once issued, the original for an adjustment. Owners and staff also
 *      get a handling panel: status, failure reason, Issue / Re-issue, buyer editing before issue. Students only open
 *      their own issued invoices; everything else is a 404.
 * @req U, 7
 */
import {
  INVOICE_KIND_LABEL,
  INVOICE_STATUS_LABEL,
  invoiceDetail,
  invoicingRuntime,
  PROVIDER_LABEL,
  VAT_RATE_LABEL,
} from "@ttt/domain/invoicing";
import { vndInWords } from "@ttt/domain/tuition";
import { Badge, buttonClass, NoticeBox } from "@ttt/ui";
import { ArrowLeft, FileCode2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BuyerForm, IssueButton } from "@/components/invoicing/invoice-forms";
import { PrintButton } from "@/components/tuition/print-button";
import {
  INVOICE_DONE,
  INVOICE_PAGE,
  invoiceHref,
  invoiceXmlHref,
  issueErrorText,
  noticeForIssueFailure,
  STATUS_TONE,
} from "@/lib/invoice-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { dayText, formatVnd, MY_TUITION_PAGE } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Hóa đơn" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const VAT_PERCENT: Record<string, number> = { VAT5: 5, VAT8: 8, VAT10: 10 };

/** [VI] Lý do chưa phát hành được ngay. / [EN] Why the invoice cannot be issued right now. */
function BlockerNotice({ reason }: { reason: "not_configured" | "busy" }) {
  const notice = noticeForIssueFailure({ reason });
  return (
    <NoticeBox tone={notice.tone} title={notice.title}>
      {notice.body}
    </NoticeBox>
  );
}

/**
 * [VI] Trang hóa đơn. / [EN] The invoice page.
 * @req U
 */
export default function InvoicePage(props: PageProps<"/hoa-don/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-2xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-8 w-40 rounded" />
          <div className="skeleton h-[28rem] rounded-card" />
        </div>
      }
    >
      <InvoiceScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc hóa đơn theo quyền người xem. / [EN] Reads the invoice per the viewer's rights.
 * @req U, 7
 */
async function InvoiceScreen({ params, searchParams }: PageProps<"/hoa-don/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const invoice = await invoiceDetail(invoicingRuntime(), session, id);
  if (!invoice) notFound();
  const query = await searchParams;
  const done = INVOICE_DONE[first(query.xong) ?? ""];
  const issued = invoice.status === "ISSUED";
  const adjustment = invoice.kind === "ADJUSTMENT";
  const percent = VAT_PERCENT[invoice.vatRate] ?? 0;
  const netVnd =
    percent === 0 ? invoice.amountVnd : Math.round((invoice.amountVnd * 100) / (100 + percent));
  const vatVnd = invoice.amountVnd - netVnd;
  const sandbox = invoice.provider === "SANDBOX";

  return (
    <div className="rise mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          href={invoice.admin ? INVOICE_PAGE : MY_TUITION_PAGE}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {invoice.admin ? "Hóa đơn điện tử" : "Học phí"}
        </Link>
        {issued ? (
          <div className="flex flex-wrap gap-2">
            <a
              href={invoiceXmlHref(invoice.id)}
              download
              className={buttonClass({ variant: "secondary" })}
            >
              <FileCode2 className="size-4" aria-hidden />
              Tải XML
            </a>
            <PrintButton label="In hóa đơn" />
          </div>
        ) : null}
      </div>

      {done ? (
        <div className="no-print mt-4">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      {invoice.admin ? (
        <section
          aria-label="Xử lý hóa đơn"
          className="no-print mt-4 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[invoice.status]}>{INVOICE_STATUS_LABEL[invoice.status]}</Badge>
            {invoice.overdue ? <Badge tone="danger">Lỗi quá 24 giờ</Badge> : null}
            <span className="text-sm text-muted">
              Tạo {dayText(vnDay(invoice.createdAt))}
              {invoice.attempts > 0 ? ` · Đã thử ${String(invoice.attempts)} lần` : ""}
            </span>
          </div>
          {invoice.status === "FAILED" ? (
            <NoticeBox tone="danger" title="Lần phát hành gần nhất không được.">
              {issueErrorText(invoice.lastError)}
            </NoticeBox>
          ) : null}
          {invoice.canIssue && !issued ? (
            invoice.blocker === null ? (
              <IssueButton invoiceId={invoice.id} retry={invoice.status === "FAILED"} />
            ) : invoice.blocker !== "already_issued" ? (
              <BlockerNotice reason={invoice.blocker} />
            ) : null
          ) : null}
          {!invoice.canIssue && !issued ? (
            <p className="text-sm text-muted">
              Chủ trung tâm phát hành hóa đơn này, hoặc bật &quot;Cho Giáo vụ phát hành&quot;.
            </p>
          ) : null}
          {invoice.canIssue && !issued ? (
            <details className="group rounded-ctl border border-line p-4">
              <summary className="cursor-pointer font-semibold">Sửa người mua</summary>
              <div className="mt-4">
                <BuyerForm
                  invoiceId={invoice.id}
                  hasGuardian
                  values={{
                    kind: invoice.buyer.kind,
                    companyName: invoice.buyer.kind === "COMPANY" ? invoice.buyer.name : null,
                    taxCode: invoice.buyer.taxCode,
                    address: invoice.buyer.address,
                    email: invoice.buyer.email,
                  }}
                />
              </div>
            </details>
          ) : null}
        </section>
      ) : null}

      <article
        id="receipt"
        aria-labelledby="invoice-title"
        className="mt-4 rounded-card border border-line bg-surface p-6 shadow-card sm:p-8"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-dashed border-line pb-4">
          <div>
            <p className="font-heading text-lg font-black">
              <span className="text-brand">Himi</span> Chinese
            </p>
            <p className="text-sm text-muted">{invoice.seller.name}</p>
            {invoice.seller.taxCode ? (
              <p className="text-sm text-muted">MST {invoice.seller.taxCode}</p>
            ) : null}
          </div>
          <div className="text-right">
            <h1 id="invoice-title" className="font-heading text-xl">
              {adjustment ? INVOICE_KIND_LABEL.ADJUSTMENT : "Hóa đơn giá trị gia tăng"}
            </h1>
            {issued ? (
              <>
                <p className="text-sm">
                  Mẫu số {invoice.templateCode} · Ký hiệu{" "}
                  <span className="font-mono font-semibold">{invoice.series}</span>
                </p>
                <p className="text-sm">
                  Số <span className="font-mono font-semibold">{invoice.providerNumber}</span>
                </p>
                {invoice.issuedAt ? (
                  <p className="text-sm text-muted">Ngày {dayText(vnDay(invoice.issuedAt))}</p>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted">Bản nháp · {invoice.code}</p>
            )}
          </div>
        </header>

        {sandbox && issued ? (
          <p className="mt-4 rounded-ctl bg-warning/10 px-3 py-2 text-center text-sm font-semibold text-warning">
            {PROVIDER_LABEL.SANDBOX}: không có giá trị pháp lý
          </p>
        ) : null}

        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
          <dt className="text-muted">Người mua</dt>
          <dd className="font-semibold break-words">{invoice.buyer.name}</dd>
          {invoice.buyer.taxCode ? (
            <>
              <dt className="text-muted">Mã số thuế</dt>
              <dd className="font-mono">{invoice.buyer.taxCode}</dd>
            </>
          ) : null}
          {invoice.buyer.address ? (
            <>
              <dt className="text-muted">Địa chỉ</dt>
              <dd className="break-words">{invoice.buyer.address}</dd>
            </>
          ) : null}
          <dt className="text-muted">Học viên</dt>
          <dd>
            {invoice.studentName}
            {invoice.studentCode ? (
              <span className="ml-1 text-muted">({invoice.studentCode})</span>
            ) : null}
          </dd>
          {invoice.original ? (
            <>
              <dt className="text-muted">Điều chỉnh cho</dt>
              <dd>
                {invoice.admin ? (
                  <Link
                    href={invoiceHref(invoice.original.id)}
                    className="font-semibold text-brand underline"
                  >
                    {invoice.original.providerNumber
                      ? `Hóa đơn số ${invoice.original.providerNumber}`
                      : invoice.original.code}
                  </Link>
                ) : invoice.original.providerNumber ? (
                  `Hóa đơn số ${invoice.original.providerNumber}`
                ) : (
                  invoice.original.code
                )}
              </dd>
            </>
          ) : null}
        </dl>

        <table className="mt-6 w-full text-left text-[15px]">
          <thead>
            <tr className="border-b border-line text-sm text-muted">
              <th scope="col" className="py-2 font-semibold">
                Nội dung
              </th>
              <th scope="col" className="py-2 text-right font-semibold">
                Thành tiền
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <td className="py-3 pr-4 break-words">{invoice.description}</td>
              <td className="py-3 text-right tabular-nums">{formatVnd(netVnd)}</td>
            </tr>
          </tbody>
          <tfoot className="text-sm">
            <tr>
              <th scope="row" className="pt-3 font-normal text-muted">
                Thuế suất
              </th>
              <td className="pt-3 text-right">{VAT_RATE_LABEL[invoice.vatRate]}</td>
            </tr>
            <tr>
              <th scope="row" className="pt-1 font-normal text-muted">
                Tiền thuế
              </th>
              <td className="pt-1 text-right tabular-nums">{formatVnd(vatVnd)}</td>
            </tr>
          </tfoot>
        </table>

        <div className="mt-6 rounded-ctl bg-surface-2 px-4 py-4 text-center">
          <p className="text-sm text-muted">
            {adjustment ? "Số tiền điều chỉnh giảm" : "Tổng cộng"}
          </p>
          <p className="font-heading text-3xl font-black tabular-nums">
            {formatVnd(invoice.amountVnd)}
          </p>
          <p className="mt-1 text-sm italic">Bằng chữ: {vndInWords(invoice.amountVnd)}</p>
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          {issued
            ? "Hóa đơn điện tử. Bản in này chỉ để tham khảo, bản gốc là tệp XML."
            : "Bản nháp, chưa phát hành."}
        </p>
      </article>
    </div>
  );
}
