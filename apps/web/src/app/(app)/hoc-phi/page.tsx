/**
 * [VI] Trang "Học phí" của HV (I.3, G2-07): ô lớn "Cần đóng" kèm đợt gần hạn nhất (đỏ nếu quá hạn), từng khoản thu
 *      theo lớp với các đợt và hạn đóng, lịch sử đã đóng kèm link xem/in biên nhận. HV chỉ thấy phần của mình; vai
 *      trò khác nhận 404 (Chủ TT, Giáo vụ dùng trang Quản trị > Học phí).
 * [EN] The student's "Tuition" page (I.3, G2-07): a big "To pay" tile with the nearest installment (red when overdue),
 *      each charge per class with its installments and due dates, payment history with receipt links. Students see
 *      only their own; other roles get a 404 (owners and staff use Admin > Tuition).
 *      G2-15: khi Chủ TT bật chuyển khoản, đợt chưa đóng đủ có nút "Chuyển khoản" mở trang mã QR.
 *      G2-15: with transfers enabled, unpaid installments get a "Transfer" button opening the QR page.
 * @req I.3, I.5, 7
 */
import {
  balanceLedger,
  myTuition,
  paymentOptions,
  studentRefunds,
  tuitionRuntime,
  type ChargeView,
} from "@ttt/domain/tuition";
import { invoicingRuntime, myInvoices } from "@ttt/domain/invoicing";
import { Badge, buttonClass, cx } from "@ttt/ui";
import { CalendarClock, CircleCheck, FileText, QrCode, ReceiptText, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BalanceLedger } from "@/components/academic/balance-ledger";
import { BuyerForm } from "@/components/invoicing/invoice-forms";
import { invoiceHref, invoiceXmlHref } from "@/lib/invoice-messages";
import { transferHref } from "@/lib/payment-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import {
  CHARGE_STATE,
  dayText,
  dueText,
  formatVnd,
  INSTALLMENT_STATE,
  installmentLabel,
  PAYMENT_METHOD,
  receiptHref,
} from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Học phí" };

/**
 * [VI] Trang học phí của HV. / [EN] The student's tuition page.
 * @req I.3
 */
export default function MyTuitionPage() {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-40 rounded" />
          <div className="skeleton h-40 rounded-card" />
          <div className="skeleton h-56 rounded-card" />
        </div>
      }
    >
      <MyTuitionScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc học phí của HV đang đăng nhập. / [EN] Reads the signed-in student's tuition.
 * @req I.3, 7
 */
async function MyTuitionScreen() {
  const session = await requireSession();
  const deps = tuitionRuntime();
  const result = await myTuition(deps, session);
  if (!result.ok) notFound();
  const [options, ledger, invoices] = await Promise.all([
    paymentOptions(deps),
    balanceLedger(deps, session, {}),
    myInvoices(invoicingRuntime(), session),
  ]);
  const canTransfer = options.bank !== null;
  const refunds = ledger.ok ? await studentRefunds(deps.db, ledger.view.studentId) : [];
  const { view } = result;
  const today = vnDay(new Date());
  const next = view.next;
  const overdue = view.overdueVnd > 0;

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="font-heading text-3xl">Học phí</h1>

      <section
        aria-label="Cần đóng"
        className="mt-5 rounded-card bg-ink p-5 text-surface shadow-card sm:p-6"
      >
        {view.dueVnd > 0 ? (
          <>
            <p className="flex items-center gap-2 text-sm text-surface/70">
              <Wallet className="size-4" aria-hidden />
              Cần đóng
            </p>
            <p className="mt-1 font-heading text-4xl font-black tabular-nums">
              {formatVnd(view.dueVnd)}
            </p>
            {next ? (
              <p
                className={cx(
                  "mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold",
                  next.state === "overdue" ? "bg-danger text-white" : "bg-surface/15",
                )}
              >
                <CalendarClock className="size-4" aria-hidden />
                {installmentLabel(next.seq, next.count)} · {next.className}:{" "}
                {formatVnd(next.remainingVnd)} · {dueText(next.dueOn, today)}
              </p>
            ) : null}
            {next && canTransfer ? (
              <div className="mt-4">
                <Link
                  href={transferHref(next.id)}
                  data-testid="transfer-next"
                  className={buttonClass({ variant: "primary" })}
                >
                  <QrCode className="size-4" aria-hidden />
                  Chuyển khoản {formatVnd(next.remainingVnd)}
                </Link>
              </div>
            ) : null}
            {overdue ? (
              <p className="mt-3 text-sm text-surface/80">
                Có {formatVnd(view.overdueVnd)} đã quá hạn. Bạn đóng tại quầy
                {canTransfer ? ", chuyển khoản" : ""} hoặc liên hệ Giáo vụ nếu cần gia hạn.
              </p>
            ) : null}
          </>
        ) : (
          <p className="flex items-center gap-3 text-lg font-semibold">
            <CircleCheck className="size-6 text-success" aria-hidden />
            {view.charges.length > 0 ? "Bạn đã đóng đủ học phí." : "Bạn chưa có khoản học phí nào."}
          </p>
        )}
      </section>

      {view.charges.length > 0 ? (
        <section aria-labelledby="charges-title" className="mt-8">
          <h2 id="charges-title" className="font-heading text-xl">
            Các khoản theo lớp
          </h2>
          <div className="mt-3 space-y-4">
            {view.charges.map((charge) => (
              <ChargeCard key={charge.id} charge={charge} today={today} canTransfer={canTransfer} />
            ))}
          </div>
        </section>
      ) : null}

      {ledger.ok ? (
        <div className="mt-8">
          <BalanceLedger ledger={ledger.view} refunds={refunds} staffView={false} />
        </div>
      ) : null}

      <section aria-labelledby="paid-title" className="mt-8">
        <h2 id="paid-title" className="font-heading text-xl">
          Đã đóng
        </h2>
        {view.payments.length === 0 ? (
          <p className="mt-2 text-muted">Chưa có lần đóng nào.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
            {view.payments.map((payment) => (
              <li key={payment.id}>
                {payment.receiptId ? (
                  <Link
                    href={receiptHref(payment.receiptId)}
                    className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5"
                  >
                    <PaymentLine
                      amountVnd={payment.amountVnd}
                      detail={`${dayText(vnDay(payment.receivedAt))} · ${payment.className} · ${PAYMENT_METHOD[payment.method]}`}
                      code={payment.receiptCode}
                    />
                  </Link>
                ) : (
                  <div className="flex min-h-16 items-center gap-3 px-4 py-3 sm:px-5">
                    <PaymentLine
                      amountVnd={payment.amountVnd}
                      detail={`${dayText(vnDay(payment.receivedAt))} · ${payment.className}`}
                      code={null}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {invoices ? (
        <section id="hoa-don" aria-labelledby="invoices-title" className="mt-8">
          <h2 id="invoices-title" className="font-heading text-xl">
            Hóa đơn điện tử
          </h2>
          {invoices.issued.length === 0 ? (
            <p className="mt-2 text-muted">
              {invoices.pending > 0
                ? `Có ${String(invoices.pending)} hóa đơn đang chờ phát hành.`
                : "Chưa có hóa đơn nào. Mỗi lần đóng học phí sẽ có một hóa đơn."}
            </p>
          ) : (
            <>
              {invoices.pending > 0 ? (
                <p className="mt-2 text-sm text-muted">
                  Còn {invoices.pending} hóa đơn đang chờ phát hành.
                </p>
              ) : null}
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
                {invoices.issued.map((invoice) => (
                  <li
                    key={invoice.id}
                    className="flex min-h-16 flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                      <FileText className="size-5" aria-hidden />
                    </span>
                    <Link href={invoiceHref(invoice.id)} className="min-w-0 flex-1 hover:underline">
                      <span className="block font-semibold break-words">{invoice.description}</span>
                      <span className="block text-sm text-muted">
                        Số {invoice.providerNumber}
                        {invoice.issuedAt ? ` · ${dayText(vnDay(invoice.issuedAt))}` : ""}
                      </span>
                    </Link>
                    <span className="font-semibold tabular-nums">
                      {invoice.kind === "ADJUSTMENT" ? "−" : ""}
                      {formatVnd(invoice.amountVnd)}
                    </span>
                    <a
                      href={invoiceXmlHref(invoice.id)}
                      download
                      className={buttonClass({ variant: "ghost", size: "sm" })}
                    >
                      Tải XML
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <details className="mt-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-5">
            <summary className="cursor-pointer font-semibold">Thông tin xuất hóa đơn</summary>
            <p className="mt-2 text-sm text-muted">
              Chọn người đứng tên hóa đơn: bạn, phụ huynh, hoặc công ty trả học phí cho bạn.
            </p>
            <div className="mt-4">
              <BuyerForm values={invoices.buyer} hasGuardian={invoices.hasGuardian} />
            </div>
          </details>
        </section>
      ) : null}
    </div>
  );
}

/** [VI] Một dòng khoản đã đóng. / [EN] One payment line. */
function PaymentLine({
  amountVnd,
  detail,
  code,
}: {
  amountVnd: number;
  detail: string;
  code: string | null;
}) {
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-success-soft text-success">
        <ReceiptText className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold tabular-nums">{formatVnd(amountVnd)}</span>
        <span className="block truncate text-sm text-muted">{detail}</span>
      </span>
      {code ? (
        <span className="font-mono text-sm font-semibold text-brand">
          {code}
          <span className="sr-only"> (xem biên nhận)</span>
        </span>
      ) : null}
    </>
  );
}

/** [VI] Một khoản thu theo lớp với các đợt. / [EN] One class charge with its installments. */
function ChargeCard({
  charge,
  today,
  canTransfer,
}: {
  charge: ChargeView;
  today: string;
  canTransfer: boolean;
}) {
  const look = CHARGE_STATE[charge.state];
  const count = charge.installments.length;
  return (
    <article className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <span className="min-w-0">
          <span className="block font-semibold">{charge.className}</span>
          <span className="block text-sm text-muted tabular-nums">
            {formatVnd(charge.amountVnd)}
            {charge.discountVnd > 0 ? ` (đã giảm ${formatVnd(charge.discountVnd)})` : ""} · đã đóng{" "}
            {formatVnd(charge.paidVnd)}
          </span>
        </span>
        <Badge tone={look.tone}>{look.label}</Badge>
      </header>
      <ol className="divide-y divide-line">
        {charge.installments.map((item) => {
          const state = INSTALLMENT_STATE[item.state];
          return (
            <li key={item.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {installmentLabel(item.seq, count)} ·{" "}
                  <span className="tabular-nums">{formatVnd(item.amountVnd)}</span>
                </span>
                <span
                  className={cx(
                    "block text-sm",
                    item.state === "overdue" ? "font-semibold text-danger" : "text-muted",
                  )}
                >
                  {item.state === "paid"
                    ? `Đóng đủ ngày ${item.paidAt ? dayText(vnDay(item.paidAt)) : "—"}`
                    : item.paidVnd > 0
                      ? `Còn ${formatVnd(item.remainingVnd)} · ${dueText(item.dueOn, today)}`
                      : dueText(item.dueOn, today)}
                </span>
              </span>
              <Badge tone={state.tone}>{state.label}</Badge>
              {canTransfer && charge.state !== "void" && item.state !== "paid" ? (
                <Link
                  href={transferHref(item.id)}
                  className={buttonClass({ variant: "secondary" })}
                  aria-label={`Chuyển khoản ${installmentLabel(item.seq, count)} ${charge.className}`}
                >
                  <QrCode className="size-4" aria-hidden />
                  <span className="hidden sm:inline">Chuyển khoản</span>
                </Link>
              ) : null}
            </li>
          );
        })}
      </ol>
    </article>
  );
}
