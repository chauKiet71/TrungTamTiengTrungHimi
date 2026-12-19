/**
 * [VI] Trang một khoản thu cho Chủ TT và Giáo vụ (I.1, I.2, G2-07): số còn phải đóng, giá gốc, giảm giá, đã đóng (thanh
 *      tiến độ); từng đợt với nút "Thu tiền mặt" và "Gia hạn"; nút "Giảm giá" và "Hủy khoản thu"/"Đề nghị hủy"; yêu
 *      cầu đang chờ (Chủ TT duyệt ngay tại đây); lịch sử khoản đóng kèm biên nhận, giảm giá, yêu cầu đã quyết. Thu
 *      tiền xong thì hiện nút in biên nhận. Người khác nhận 404.
 * [EN] One charge for owners and staff (I.1, I.2, G2-07): what is owed, list price, discounts, paid (progress bar);
 *      each installment with "Record cash" and "Extend"; "Discount" and "Void"/"Propose void"; pending requests
 *      (owners decide right here); payment history with receipts, discounts and decided requests. After recording
 *      cash a print-receipt button shows. Others get a 404.
 * @req I.1, I.2, I.3, 7, 10
 */
import {
  chargeDetail,
  tuitionRuntime,
  type ApprovalView,
  type ChargeDetailView,
  type InstallmentView,
} from "@ttt/domain/tuition";
import { Badge, cx, NoticeBox } from "@ttt/ui";
import { ArrowLeft, Hourglass, Printer, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  CashButton,
  DecideButtons,
  DiscountButton,
  ExtendButton,
  VoidButton,
} from "@/components/tuition/charge-actions";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { STUDENTS_PAGE } from "@/lib/student-messages";
import {
  CHARGE_STATE,
  DISCOUNT_KIND,
  dayText,
  dueText,
  formatVnd,
  INSTALLMENT_STATE,
  installmentLabel,
  PAYMENT_METHOD,
  percentText,
  receiptHref,
  TUITION_DONE,
  TUITION_PAGE,
} from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Khoản thu" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang một khoản thu. / [EN] One charge page.
 * @req I.2
 */
export default function ChargePage(props: PageProps<"/quan-tri/hoc-phi/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-72 rounded" />
          <div className="skeleton h-40 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
        </div>
      }
    >
      <ChargeScreen {...props} />
    </Suspense>
  );
}

/** [VI] Ngày "YYYY-MM-DD" cộng thêm số ngày. / [EN] Adds days to a "YYYY-MM-DD" day. */
function plusDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * [VI] Đọc khoản thu (404 với người không phải admin hoặc mã sai). / [EN] Reads the charge (404 otherwise).
 * @req I.2, 7
 */
async function ChargeScreen({ params, searchParams }: PageProps<"/quan-tri/hoc-phi/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const query = await searchParams;
  const result = await chargeDetail(tuitionRuntime(), session, id);
  if (!result.ok) notFound();
  const view = result.view;
  const { charge } = view;
  const today = vnDay(new Date());
  const done = TUITION_DONE[first(query.xong) ?? ""];
  const receiptId = first(query.bn);
  const look = CHARGE_STATE[charge.state];
  const pending = view.approvals.filter((row) => row.status === "PENDING");
  const decided = view.approvals.filter((row) => row.status !== "PENDING");
  const closed = charge.state === "paid" || charge.state === "void";
  const paidPercent =
    charge.amountVnd > 0
      ? Math.min(100, Math.round((charge.paidVnd * 100) / charge.amountVnd))
      : 100;

  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={TUITION_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Học phí
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-3xl leading-tight">
            <Link
              href={`${STUDENTS_PAGE}/${view.student.id}`}
              className="underline-offset-4 hover:underline"
            >
              {view.student.fullName}
            </Link>
          </h1>
          <p className="mt-1 text-muted">
            {view.student.code} · {charge.className} · tính phí từ {dayText(charge.billedFrom)}
          </p>
        </div>
        <Badge tone={look.tone}>{look.label}</Badge>
      </div>

      <div className="mt-5 space-y-3" aria-live="polite">
        {done ? (
          <NoticeBox tone="success" title={done}>
            {receiptId ? (
              <Link
                href={receiptHref(receiptId)}
                className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4"
              >
                <Printer className="size-4" aria-hidden />
                Xem và in biên nhận
              </Link>
            ) : null}
          </NoticeBox>
        ) : null}
        {charge.state === "void" ? (
          <NoticeBox tone="info" title="Khoản thu đã hủy.">
            {charge.voidReason ? `Lý do: ${charge.voidReason}` : null}
          </NoticeBox>
        ) : null}
        {pending.map((row) => (
          <PendingBox key={row.id} row={row} canDecide={view.can.decide} />
        ))}
      </div>

      <section
        aria-label="Tổng quan"
        className="mt-5 rounded-card bg-ink p-5 text-surface shadow-card sm:p-6"
      >
        <p className="text-sm text-surface/70">
          {charge.state === "paid"
            ? "Đã đóng đủ"
            : charge.state === "void"
              ? "Đã hủy"
              : "Còn phải đóng"}
        </p>
        <p className="mt-1 font-heading text-4xl font-black tabular-nums">
          {formatVnd(closed ? charge.amountVnd : charge.remainingVnd)}
        </p>
        <div
          className="mt-4 h-2 overflow-hidden rounded-full bg-surface/20"
          role="progressbar"
          aria-label="Đã đóng"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={paidPercent}
        >
          <div
            className="h-full rounded-full bg-success"
            style={{ width: `${String(paidPercent)}%` }}
          />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Money label="Giá gốc" value={charge.listPriceVnd} />
          <Money
            label="Giảm giá"
            value={charge.discountVnd}
            note={
              charge.discountVnd > 0
                ? percentText(charge.discountVnd, charge.listPriceVnd)
                : undefined
            }
          />
          <Money label="Phải đóng" value={charge.amountVnd} />
          <Money label="Đã đóng" value={charge.paidVnd} />
        </dl>
      </section>

      {view.can.discount || view.can.voidDirect || view.can.voidPropose ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {view.can.discount ? (
            <DiscountButton
              chargeId={charge.id}
              listPriceVnd={charge.listPriceVnd}
              discountVnd={charge.discountVnd}
              remainingVnd={charge.remainingVnd}
              staffLimitLeftVnd={view.staffLimitLeftVnd}
              staffLimitPercent={view.staffLimitPercent}
              presets={view.discountPresets}
              isOwner={view.isOwner}
            />
          ) : null}
          {view.can.voidDirect || view.can.voidPropose ? (
            <VoidButton chargeId={charge.id} direct={view.can.voidDirect} />
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="installments-title" className="mt-8">
        <h2 id="installments-title" className="font-heading text-xl">
          Các đợt
        </h2>
        <ol className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {charge.installments.map((item) => (
            <InstallmentRow
              key={item.id}
              item={item}
              view={view}
              count={charge.installments.length}
              today={today}
            />
          ))}
        </ol>
      </section>

      <section aria-labelledby="payments-title" className="mt-8">
        <h2 id="payments-title" className="font-heading text-xl">
          Khoản đã đóng
        </h2>
        {view.payments.length === 0 ? (
          <p className="mt-2 text-muted">Chưa có khoản đóng nào.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
            {view.payments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                  <ReceiptText className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold tabular-nums">
                    {formatVnd(payment.amountVnd)}
                    <span className="ml-2 text-sm font-normal text-muted">
                      {installmentLabel(payment.installmentSeq, charge.installments.length)} ·{" "}
                      {PAYMENT_METHOD[payment.method]}
                    </span>
                  </span>
                  <span className="block text-sm text-muted">
                    {dayText(vnDay(payment.receivedAt))}
                    {payment.recordedByName ? ` · ${payment.recordedByName} ghi nhận` : ""}
                    {payment.note ? ` · ${payment.note}` : ""}
                  </span>
                </span>
                {payment.receiptId ? (
                  <Link
                    href={receiptHref(payment.receiptId)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-2 font-mono text-sm font-semibold text-brand underline-offset-4 hover:underline"
                  >
                    {payment.receiptCode}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {view.discounts.length > 0 || decided.length > 0 ? (
        <section aria-labelledby="history-title" className="mt-8">
          <h2 id="history-title" className="font-heading text-xl">
            Giảm giá và yêu cầu
          </h2>
          <ul className="mt-3 space-y-2 text-[15px]">
            {view.discounts.map((item) => (
              <li key={item.id} className="rounded-ctl border border-line bg-surface px-4 py-3">
                <span className="font-semibold">
                  Giảm {formatVnd(item.amountVnd)} · {DISCOUNT_KIND[item.kind]}
                </span>
                <span className="block text-sm text-muted">
                  {item.appliedByName} áp ngày {dayText(vnDay(item.createdAt))}
                  {item.note ? ` · ${item.note}` : ""}
                </span>
              </li>
            ))}
            {decided.map((row) => (
              <li key={row.id} className="rounded-ctl border border-line bg-surface px-4 py-3">
                <span className="flex flex-wrap items-center gap-2 font-semibold">
                  {row.kind === "VOID"
                    ? "Đề nghị hủy khoản thu"
                    : `Đề nghị giảm ${formatVnd(row.amountVnd ?? 0)}`}
                  <Badge tone={row.status === "APPROVED" ? "success" : "danger"}>
                    {row.status === "APPROVED" ? "Đã duyệt" : "Bị từ chối"}
                  </Badge>
                </span>
                <span className="block text-sm text-muted">
                  {row.requestedByName} gửi · {row.decidedByName ?? "Chủ TT"} quyết ngày{" "}
                  {row.decidedAt ? dayText(vnDay(row.decidedAt)) : "—"}
                  {row.decisionNote ? ` · “${row.decisionNote}”` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** [VI] Một ô tiền trong thẻ tổng quan. / [EN] One money cell of the summary card. */
function Money({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div>
      <dt className="text-surface/70">{label}</dt>
      <dd className="font-semibold tabular-nums">
        {formatVnd(value)}
        {note ? <span className="ml-1 font-normal text-surface/70">({note})</span> : null}
      </dd>
    </div>
  );
}

/** [VI] Một đợt kèm nút thao tác. / [EN] One installment with its actions. */
function InstallmentRow({
  item,
  view,
  count,
  today,
}: {
  item: InstallmentView;
  view: ChargeDetailView;
  count: number;
  today: string;
}) {
  const look = INSTALLMENT_STATE[item.state];
  const label = installmentLabel(item.seq, count);
  const due = vnDay(item.dueOn);
  const unpaid = item.state !== "paid";
  const actionable = unpaid && view.charge.state !== "void" && view.charge.state !== "paid";
  const minDate = plusDays(due, 1) > today ? plusDays(due, 1) : today;
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{label}</span>
          <Badge tone={look.tone}>{look.label}</Badge>
        </span>
        <span className="mt-0.5 block tabular-nums">
          {formatVnd(item.amountVnd)}
          {item.paidVnd > 0 && unpaid ? (
            <span className="text-sm text-muted"> · đã đóng {formatVnd(item.paidVnd)}</span>
          ) : null}
        </span>
        <span
          className={cx(
            "block text-sm",
            item.state === "overdue" && view.charge.state !== "void"
              ? "font-semibold text-danger"
              : "text-muted",
          )}
        >
          {unpaid
            ? dueText(item.dueOn, today)
            : `Đóng đủ ngày ${item.paidAt ? dayText(vnDay(item.paidAt)) : "—"}`}
          {item.extendedCount > 0 ? ` · đã gia hạn, hạn đầu ${dayText(item.originalDueOn)}` : ""}
        </span>
      </span>
      {actionable ? (
        <span className="flex flex-wrap gap-2">
          {view.can.recordCash ? (
            <CashButton
              chargeId={view.charge.id}
              installmentId={item.id}
              label={label}
              remainingVnd={item.remainingVnd}
            />
          ) : null}
          {view.can.extend ? (
            <ExtendButton
              chargeId={view.charge.id}
              installmentId={item.id}
              label={label}
              dueOn={due}
              minDate={minDate}
            />
          ) : null}
        </span>
      ) : null}
    </li>
  );
}

/** [VI] Một yêu cầu đang chờ duyệt. / [EN] One pending request. */
function PendingBox({ row, canDecide }: { row: ApprovalView; canDecide: boolean }) {
  const summary =
    row.kind === "VOID"
      ? "Hủy khoản thu này"
      : `Giảm thêm ${formatVnd(row.amountVnd ?? 0)} (${row.discountKind ? DISCOUNT_KIND[row.discountKind] : "Giảm giá"})`;
  return (
    <div className="rounded-card border border-warning/25 bg-warning-soft p-4">
      <p className="flex items-center gap-2 font-semibold text-warning">
        <Hourglass className="size-4 shrink-0" aria-hidden />
        Chờ Chủ trung tâm duyệt: {summary}
      </p>
      <p className="mt-1 text-[15px]">“{row.reason}”</p>
      <p className="mt-1 text-sm text-muted">
        {row.requestedByName} gửi ngày {dayText(vnDay(row.requestedAt))}
        {row.percentAfter !== null
          ? ` · tổng giảm sau duyệt ${String(row.percentAfter).replace(".", ",")}% giá gốc`
          : ""}
      </p>
      {canDecide ? (
        <div className="mt-3">
          <DecideButtons
            approvalId={row.id}
            chargeId={row.chargeId}
            from="charge"
            summary={summary}
          />
        </div>
      ) : null}
    </div>
  );
}
