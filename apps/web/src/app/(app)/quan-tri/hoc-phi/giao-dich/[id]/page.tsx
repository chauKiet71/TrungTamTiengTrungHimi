/**
 * [VI] Trang một giao dịch ngân hàng cho Chủ TT và Giáo vụ (I.5, I.2, G2-18): số tiền, giờ, ngân hàng, mã tham chiếu,
 *      nội dung chuyển khoản, trạng thái và lý do; đợt đã khớp (link sang khoản thu). Tùy tình trạng:
 *      - Chưa khớp: ô tìm HV theo tên/mã, danh sách đợt còn nợ với nút "Gán vào đợt này"; nút "Không phải học phí".
 *      - Cần xử lý: các đợt còn nợ khác của cùng HV với nút "Trừ vào đợt này"; nút "Đề xuất hoàn tiền".
 *      - Chờ duyệt hoàn: lý do, người đề xuất; Chủ TT có "Xác nhận đã hoàn" / "Từ chối".
 *      - Đã xong: cách xử lý, người xử lý, ghi chú. Người khác nhận 404.
 * [EN] One bank transaction for owners and staff (I.5, I.2, G2-18): amount, time, bank, reference, transfer note,
 *      status and reason; the matched installment (linking to the charge). Depending on the state:
 *      - Unmatched: a student search by name/code, owing installments with "Assign here"; a "Not tuition" button.
 *      - Needs review: the same student's other owing installments with "Apply here"; a "Propose refund" button.
 *      - Refund pending: reason and proposer; owners get "Confirm refunded" / "Reject".
 *      - Done: how, by whom, the note. Others get a 404.
 * @req I.5, I.2, I.1, 7, 10
 */
import {
  bankTransactionDetail,
  paymentsRuntime,
  type BankTransactionDetail,
} from "@ttt/domain/payments";
import type { InstallmentChoice } from "@ttt/domain/tuition";
import { Badge, cx, EmptyState, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { ArrowLeft, ChevronRight, Hourglass, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  NoteActionButton,
  PickInstallmentButton,
  RefundDecision,
} from "@/components/tuition/bank-actions";
import {
  BANK_DONE,
  BANK_ISSUE,
  BANK_PAGE,
  BANK_RESOLUTION,
  BANK_STATUS,
  bankTransactionHref,
  sourceText,
  vnDateTime,
} from "@/lib/bank-transaction-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { chargeHref, dueText, formatVnd, installmentLabel } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Giao dịch ngân hàng" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang một giao dịch. / [EN] One transaction page.
 * @req I.5
 */
export default function BankTransactionPage(props: PageProps<"/quan-tri/hoc-phi/giao-dich/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-72 rounded" />
          <div className="skeleton h-48 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
        </div>
      }
    >
      <TransactionScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc giao dịch (404 với người không có quyền hoặc mã sai). / [EN] Reads the transaction (404 otherwise).
 * @req I.5, 7
 */
async function TransactionScreen({
  params,
  searchParams,
}: PageProps<"/quan-tri/hoc-phi/giao-dich/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const query = await searchParams;
  const result = await bankTransactionDetail(paymentsRuntime(), session, {
    id,
    search: first(query.q) ?? "",
  });
  if (!result.ok) notFound();
  const detail = result.detail;
  const { tx } = detail;
  const done = BANK_DONE[first(query.xong) ?? ""];
  const status = BANK_STATUS[tx.status];
  const resolution = tx.resolution ? BANK_RESOLUTION[tx.resolution] : null;

  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={BANK_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Giao dịch ngân hàng
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-3xl leading-tight tabular-nums">
          {tx.direction === "OUT" ? "−" : "+"}
          {formatVnd(tx.amountVnd)}
        </h1>
        <Badge tone={status.tone}>{status.label}</Badge>
        {resolution ? (
          <Badge
            tone={resolution.tone}
            icon={tx.resolution === "REFUND_PROPOSED" ? Hourglass : undefined}
          >
            {resolution.label}
          </Badge>
        ) : null}
      </div>
      {tx.issue ? <p className="mt-1 font-medium">{BANK_ISSUE[tx.issue]}</p> : null}
      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <section
        aria-labelledby="tx-info"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
      >
        <h2 id="tx-info" className="sr-only">
          Thông tin giao dịch
        </h2>
        <p className="text-sm text-muted">Nội dung chuyển khoản</p>
        <p className="mt-1 font-mono text-base break-words" data-testid="tx-content">
          {tx.content || "(không có nội dung)"}
        </p>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Fact label="Thời gian" value={vnDateTime(tx.transactionAt)} />
          <Fact label="Ngân hàng" value={tx.gateway} />
          <Fact label="Mã tham chiếu" value={tx.referenceCode ?? "—"} mono />
          <Fact label="Mã giao dịch SePay" value={tx.sepayId} mono />
          <Fact label="Nhận qua" value={sourceText(tx.source, tx.manual)} />
          {tx.matchedVnd > 0 ? (
            <Fact label="Đã ghi vào học phí" value={formatVnd(tx.matchedVnd)} />
          ) : null}
          {tx.excessVnd > 0 ? <Fact label="Còn thừa" value={formatVnd(tx.excessVnd)} /> : null}
          {detail.names.matchedBy ? (
            <Fact label="Người gán" value={detail.names.matchedBy} />
          ) : null}
        </dl>
      </section>

      {detail.installment ? <MatchedInstallment detail={detail} /> : null}
      <Handling detail={detail} />
    </div>
  );
}

/** [VI] Một cặp nhãn/giá trị. / [EN] One label/value pair. */
function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className={cx("font-semibold break-words", mono ? "font-mono" : "")}>{value}</dd>
    </div>
  );
}

/** [VI] Đợt đã khớp. / [EN] The matched installment. */
function MatchedInstallment({ detail }: { detail: BankTransactionDetail }) {
  const brief = detail.installment;
  if (!brief) return null;
  return (
    <section aria-labelledby="tx-installment" className="mt-6">
      <h2 id="tx-installment" className="font-heading text-xl">
        Khoản thu liên quan
      </h2>
      <Link
        href={chargeHref(brief.chargeId)}
        className="mt-3 flex min-h-16 items-center gap-3 rounded-card border border-line bg-surface px-5 py-3 shadow-card transition-colors duration-150 hover:bg-surface-2"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {brief.studentName}{" "}
            <span className="text-sm font-normal text-muted">{brief.studentCode}</span>
          </span>
          <span className="block text-sm text-muted">
            {brief.className} · {installmentLabel(brief.seq, brief.count)}
          </span>
        </span>
        <span className="text-right text-sm">
          <span className="block font-semibold tabular-nums">
            {brief.remainingVnd > 0 ? `Còn nợ ${formatVnd(brief.remainingVnd)}` : "Đã đóng đủ"}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </section>
  );
}

/** [VI] Phần xử lý theo tình trạng. / [EN] The handling section by state. */
function Handling({ detail }: { detail: BankTransactionDetail }) {
  const { tx, can } = detail;
  const today = vnDay(new Date());

  if (can.assign) {
    return (
      <section aria-labelledby="tx-assign" className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="tx-assign" className="font-heading text-xl">
            Gán vào khoản học phí
          </h2>
          <NoteActionButton
            bankTransactionId={tx.id}
            kind="dismiss"
            summary={`${formatVnd(tx.amountVnd)} · ${tx.content || "không có nội dung"}`}
          />
        </div>
        <form action={bankTransactionHref(tx.id)} role="search" className="relative">
          <label htmlFor="tx-search" className="sr-only">
            Tìm HV theo họ tên hoặc mã HV
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            id="tx-search"
            name="q"
            type="search"
            defaultValue={detail.search}
            maxLength={64}
            placeholder="Tìm HV theo họ tên (gõ không dấu cũng được) hoặc mã HV"
            autoComplete="off"
            className={cx(FIELD_CLASS, "pl-11")}
          />
        </form>
        {detail.search.length < 2 ? (
          <p className="text-sm text-muted">
            Gõ ít nhất 2 ký tự để tìm HV, rồi chọn đúng đợt mà khoản tiền này dành cho.
          </p>
        ) : detail.choices.length === 0 ? (
          <EmptyState
            title="Không tìm thấy đợt nào đang nợ"
            hint="Thử tên khác hoặc mã HV. HV đã đóng đủ thì không hiện ở đây."
            illustration="search"
            compact
          />
        ) : (
          <ChoiceList choices={detail.choices} tx={detail.tx} mode="assign" today={today} />
        )}
      </section>
    );
  }

  if (tx.resolution === "REFUND_PROPOSED") {
    return (
      <section aria-labelledby="tx-refund" className="mt-8 space-y-4">
        <h2 id="tx-refund" className="font-heading text-xl">
          Đề xuất hoàn tiền
        </h2>
        <NoticeBox tone="warning" title={`Hoàn ${formatVnd(tx.excessVnd)} đang chờ Chủ trung tâm`}>
          {detail.names.proposedBy ?? "Giáo vụ"} đề xuất
          {tx.proposedAt ? ` lúc ${vnDateTime(tx.proposedAt)}` : ""}. Lý do: {tx.resolutionNote}
        </NoticeBox>
        {can.decideRefund ? (
          <RefundDecision
            bankTransactionId={tx.id}
            summary={`Hoàn ${formatVnd(tx.excessVnd)} chuyển thừa.`}
          />
        ) : (
          <p className="text-sm text-muted">Chỉ Chủ trung tâm xác nhận được việc hoàn tiền.</p>
        )}
      </section>
    );
  }

  if (can.apply || can.proposeRefund) {
    return (
      <section aria-labelledby="tx-excess" className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="tx-excess" className="font-heading text-xl">
            Xử lý {formatVnd(tx.excessVnd)} còn thừa
          </h2>
          {can.proposeRefund ? (
            <NoteActionButton
              bankTransactionId={tx.id}
              kind="propose"
              summary={`Hoàn ${formatVnd(tx.excessVnd)} chuyển thừa. Cần Chủ trung tâm xác nhận.`}
            />
          ) : null}
        </div>
        {can.apply && detail.choices.length > 0 ? (
          <>
            <p className="text-sm text-muted">
              Trừ vào một đợt khác còn nợ của cùng HV, hoặc đề xuất hoàn tiền.
            </p>
            <ChoiceList choices={detail.choices} tx={tx} mode="apply" today={today} />
          </>
        ) : (
          <EmptyState
            title="HV này không còn đợt nào đang nợ"
            hint="Hãy đề xuất hoàn tiền để Chủ trung tâm xác nhận."
            illustration="done"
            compact
          />
        )}
      </section>
    );
  }

  if (tx.resolution) {
    return (
      <section aria-labelledby="tx-done" className="mt-8">
        <h2 id="tx-done" className="font-heading text-xl">
          Đã xử lý
        </h2>
        <p className="mt-2">
          {BANK_RESOLUTION[tx.resolution].label}
          {detail.names.resolvedBy ? ` · ${detail.names.resolvedBy}` : ""}
          {tx.resolvedAt ? ` · ${vnDateTime(tx.resolvedAt)}` : ""}
        </p>
        {tx.resolutionNote ? <p className="mt-1 text-muted">Ghi chú: {tx.resolutionNote}</p> : null}
      </section>
    );
  }
  return null;
}

/** [VI] Danh sách đợt để chọn. / [EN] Installments to pick. */
function ChoiceList({
  choices,
  tx,
  mode,
  today,
}: {
  choices: InstallmentChoice[];
  tx: BankTransactionDetail["tx"];
  mode: "assign" | "apply";
  today: string;
}) {
  const amount = mode === "assign" ? tx.amountVnd : tx.excessVnd;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
      {choices.map((choice) => {
        const label = `${choice.studentName} · ${choice.className} · ${installmentLabel(choice.seq, choice.count)}`;
        const over = amount > choice.remainingVnd;
        return (
          <li
            key={choice.installmentId}
            className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:px-5"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {choice.studentName}{" "}
                <span className="text-sm font-normal text-muted">{choice.studentCode}</span>
              </span>
              <span className="block text-sm text-muted">
                {choice.className} · {installmentLabel(choice.seq, choice.count)} ·{" "}
                {dueText(choice.dueOn, today)}
              </span>
              <span className="block text-sm font-semibold tabular-nums">
                Còn nợ {formatVnd(choice.remainingVnd)}
              </span>
            </span>
            <PickInstallmentButton
              bankTransactionId={tx.id}
              installmentId={choice.installmentId}
              mode={mode}
              summary={`Ghi ${formatVnd(Math.min(amount, choice.remainingVnd))} vào ${label}.${
                over
                  ? ` Phần thừa ${formatVnd(amount - choice.remainingVnd)} vẫn nằm ở mục Cần xử lý.`
                  : ""
              } HV nhận thông báo và biên nhận.`}
            />
          </li>
        );
      })}
    </ul>
  );
}
