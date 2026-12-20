/**
 * [VI] Trang "Cài đặt hóa đơn điện tử" (mục U, G2B-07), chỉ Chủ TT (người khác 404): nhà cung cấp, mã số thuế, mẫu
 *      số, ký hiệu, thuế suất, thông tin đăng nhập API (mã hóa, không hiện lại), tự phát hành, cho Giáo vụ phát hành.
 *      Lưu phải nhập lại mã 2FA nếu phiên chưa xác nhận trong 10 phút.
 * [EN] The "E-invoice settings" page (section U, G2B-07), owners only (others get a 404): provider, tax code,
 *      template, series, VAT rate, API credentials (encrypted, never shown back), auto-issue, let staff issue. Saving
 *      asks for a 2FA code when the session has not confirmed in the last 10 minutes.
 * @req U, 3A, 7, 10
 */
import { invoiceSettingsView, invoicingRuntime, PROVIDER_LABEL } from "@ttt/domain/invoicing";
import { Badge, NoticeBox } from "@ttt/ui";
import { ArrowLeft, Plug } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InvoiceSettingsForm } from "@/components/invoicing/invoice-forms";
import { INVOICE_DONE, INVOICE_PAGE } from "@/lib/invoice-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Cài đặt hóa đơn điện tử" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang cài đặt hóa đơn. / [EN] The invoice settings page.
 * @req U
 */
export default function InvoiceSettingsRoute(props: PageProps<"/quan-tri/hoa-don/cai-dat">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-72 rounded" />
          <div className="skeleton h-48 rounded-card" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <SettingsScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc cài đặt (404 với người không phải Chủ TT). / [EN] Reads the settings (404 for non-owners).
 * @req U, 7
 */
async function SettingsScreen({ searchParams }: PageProps<"/quan-tri/hoa-don/cai-dat">) {
  const session = await requireSession();
  const view = await invoiceSettingsView(invoicingRuntime(), session);
  if (!view) notFound();
  const query = await searchParams;
  const done = INVOICE_DONE[first(query.xong) ?? ""];
  const connected = view.provider !== "NONE";

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={INVOICE_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Hóa đơn điện tử
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Cài đặt hóa đơn điện tử</h1>
      <p className="mt-2 max-w-prose text-muted">
        Chỉ Chủ trung tâm sửa được. Mọi thay đổi được ghi lại, thông tin đăng nhập không bao giờ
        được ghi vào nhật ký.
      </p>

      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <section
        aria-label="Trạng thái kết nối"
        className="mt-6 flex items-center gap-3 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
          <Plug className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{PROVIDER_LABEL[view.provider]}</p>
          <p className="text-sm text-muted">
            {connected
              ? `Mã số thuế ${view.sellerTaxCode ?? "chưa nhập"} · Ký hiệu ${view.series}`
              : "Hóa đơn nháp vẫn được tạo cho mỗi khoản đóng, chờ kết nối để phát hành."}
          </p>
        </div>
        <Badge tone={connected ? "success" : "warning"}>
          {connected ? "Đã kết nối" : "Chưa kết nối"}
        </Badge>
      </section>

      <section aria-labelledby="ket-noi-title" className="mt-6">
        <h2 id="ket-noi-title" className="mb-3 font-heading text-xl">
          Kết nối và phát hành
        </h2>
        <InvoiceSettingsForm
          values={{
            provider: view.provider,
            sellerTaxCode: view.sellerTaxCode,
            templateCode: view.templateCode,
            series: view.series,
            vatRate: view.vatRate,
            autoIssue: view.autoIssue,
            staffMayIssue: view.staffMayIssue,
            hasCredentials: view.hasCredentials,
            credentialsHint: view.credentialsHint,
            allowSandbox: view.allowSandbox,
          }}
          twoFactorFresh={!view.needsTwoFactor}
        />
      </section>
    </div>
  );
}
