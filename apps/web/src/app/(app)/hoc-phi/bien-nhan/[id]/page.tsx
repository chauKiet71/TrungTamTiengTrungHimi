/**
 * [VI] Biên nhận để xem và in (I.2, I.3, G2-07): số biên nhận BN-000123, ngày, HV, lớp, đợt, số tiền bằng số và bằng
 *      chữ, cách đóng, người thu, còn lại của khoản thu. Nút "In biên nhận" chỉ in khung biên nhận (CSS in ở
 *      globals.css). Chủ TT, Giáo vụ xem mọi biên nhận; HV chỉ xem của mình, của người khác thì 404.
 * [EN] A receipt to view and print (I.2, I.3, G2-07): receipt number BN-000123, date, student, class, installment,
 *      amount in digits and words, method, collector, what is left on the charge. "Print receipt" prints only the
 *      receipt frame (print CSS in globals.css). Owners and staff see any receipt; students only their own, others 404.
 * @req I.2, I.3, 7
 */
import { receiptView, tuitionRuntime } from "@ttt/domain/tuition";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrintButton } from "@/components/tuition/print-button";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import {
  chargeHref,
  dayText,
  formatVnd,
  installmentLabel,
  MY_TUITION_PAGE,
  PAYMENT_METHOD,
} from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Biên nhận" };

/**
 * [VI] Trang biên nhận. / [EN] Receipt page.
 * @req I.3
 */
export default function ReceiptPage(props: PageProps<"/hoc-phi/bien-nhan/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-8 w-40 rounded" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <ReceiptScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc biên nhận theo quyền người xem. / [EN] Reads the receipt per the viewer's rights.
 * @req I.3, 7
 */
async function ReceiptScreen({ params }: PageProps<"/hoc-phi/bien-nhan/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const result = await receiptView(tuitionRuntime(), session, id);
  if (!result.ok) notFound();
  const receipt = result.view;
  const back = receipt.staffView ? chargeHref(receipt.chargeId) : MY_TUITION_PAGE;

  return (
    <div className="rise mx-auto max-w-xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          href={back}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {receipt.staffView ? "Khoản thu" : "Học phí"}
        </Link>
        <PrintButton />
      </div>

      <article
        id="receipt"
        aria-labelledby="receipt-title"
        className="mt-4 rounded-card border border-line bg-surface p-6 shadow-card sm:p-8"
      >
        <header className="flex items-start justify-between gap-4 border-b border-dashed border-line pb-4">
          <div>
            <p className="font-heading text-lg font-black">
              <span className="text-brand">Himi</span> Chinese
            </p>
            <p className="text-sm text-muted">Trung tâm tiếng Trung</p>
          </div>
          <div className="text-right">
            <h1 id="receipt-title" className="font-heading text-xl">
              Biên nhận
            </h1>
            <p className="font-mono text-sm font-semibold">{receipt.code}</p>
            <p className="text-sm text-muted">{dayText(vnDay(receipt.issuedAt))}</p>
          </div>
        </header>

        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
          <dt className="text-muted">Học viên</dt>
          <dd className="font-semibold">
            {receipt.studentName}
            {receipt.studentCode ? (
              <span className="ml-1 font-normal text-muted">({receipt.studentCode})</span>
            ) : null}
          </dd>
          <dt className="text-muted">Lớp</dt>
          <dd>{receipt.className}</dd>
          <dt className="text-muted">Nội dung</dt>
          <dd>
            Học phí{" "}
            {installmentLabel(receipt.installmentSeq, receipt.installmentCount).toLowerCase()}
          </dd>
          <dt className="text-muted">Cách đóng</dt>
          <dd>{PAYMENT_METHOD[receipt.method]}</dd>
          {receipt.recordedByName ? (
            <>
              <dt className="text-muted">Người thu</dt>
              <dd>{receipt.recordedByName}</dd>
            </>
          ) : null}
        </dl>

        <div className="mt-6 rounded-ctl bg-surface-2 px-4 py-4 text-center">
          <p className="text-sm text-muted">Số tiền</p>
          <p className="font-heading text-3xl font-black tabular-nums">
            {formatVnd(receipt.amountVnd)}
          </p>
          <p className="mt-1 text-sm italic">Bằng chữ: {receipt.amountWords}</p>
        </div>

        <dl className="mt-5 grid grid-cols-3 gap-2 text-center text-sm">
          <div>
            <dt className="text-muted">Học phí</dt>
            <dd className="font-semibold tabular-nums">{formatVnd(receipt.chargeAmountVnd)}</dd>
          </div>
          <div>
            <dt className="text-muted">Đã đóng</dt>
            <dd className="font-semibold tabular-nums">{formatVnd(receipt.chargePaidVnd)}</dd>
          </div>
          <div>
            <dt className="text-muted">Còn lại</dt>
            <dd className="font-semibold tabular-nums">{formatVnd(receipt.chargeRemainingVnd)}</dd>
          </div>
        </dl>

        <footer className="mt-8 grid grid-cols-2 gap-4 text-center text-sm">
          <div>
            <p className="font-semibold">Người nộp</p>
            <p className="mt-12 text-muted">{receipt.studentName}</p>
          </div>
          <div>
            <p className="font-semibold">Người thu</p>
            <p className="mt-12 text-muted">{receipt.recordedByName ?? ""}</p>
          </div>
        </footer>
      </article>
    </div>
  );
}
