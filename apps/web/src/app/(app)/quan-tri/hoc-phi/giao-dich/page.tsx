/**
 * [VI] Trang "Giao dịch ngân hàng" của Chủ TT và Giáo vụ (I.5, G2-18), ba thẻ:
 *      - Chưa khớp: tiền vào sai/thiếu mã HM, mới trước; bấm một dòng để gán vào đợt hoặc đánh dấu không phải học phí.
 *      - Cần xử lý: chuyển thừa, đợt đã đóng, khoản đã hủy (kể cả đề xuất hoàn đang chờ Chủ TT).
 *      - Theo ngày: mọi giao dịch của một ngày, tổng tiền vào/ra, để đối chiếu sao kê.
 *      Người khác nhận 404.
 * [EN] The owners'/staff "Bank transactions" page (I.5, G2-18), three tabs:
 *      - Unmatched: incoming money with a wrong/missing HM code, newest first; open a row to assign it or mark it as not
 *        tuition.
 *      - Needs review: excess, paid installment, cancelled charge (including refunds awaiting an owner).
 *      - By day: every transaction of one day with in/out totals, for statement reconciliation.
 *      Others get a 404.
 * @req I.5, I.2, 7, 10
 */
import {
  bankReviewCounts,
  bankTransactionList,
  bankTransactionsByDay,
  paymentsRuntime,
  type BankListRow,
} from "@ttt/domain/payments";
import { Badge, buttonClass, cx, EmptyState, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  History,
  Hourglass,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FilterChips } from "@/components/list-controls";
import {
  BANK_DONE,
  BANK_ISSUE,
  BANK_PAGE,
  BANK_RESOLUTION,
  BANK_STATUS,
  bankHref,
  bankTabOf,
  bankTransactionHref,
  REMINDER_HISTORY_PAGE,
  shiftDay,
  vnDateTime,
  type BankTabId,
} from "@/lib/bank-transaction-messages";
import { vnClock, vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { dayText, formatVnd, TUITION_PAGE } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Giao dịch ngân hàng" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang giao dịch ngân hàng. / [EN] The bank transactions page.
 * @req I.5
 */
export default function BankTransactionsPage(props: PageProps<"/quan-tri/hoc-phi/giao-dich">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-11 w-96 rounded" />
          <div className="skeleton mt-6 h-96 rounded-card" />
        </div>
      }
    >
      <BankScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc thẻ đang xem (404 với người không có quyền). / [EN] Reads the current tab (404 without rights).
 * @req I.5, 7
 */
async function BankScreen({ searchParams }: PageProps<"/quan-tri/hoc-phi/giao-dich">) {
  const session = await requireSession();
  const query = await searchParams;
  const tab = bankTabOf(first(query.tab));
  const deps = paymentsRuntime();
  const counts = await bankReviewCounts(deps, session);
  if (counts === null) notFound();
  const done = BANK_DONE[first(query.xong) ?? ""];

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
        <h1 className="font-heading text-3xl leading-tight">Giao dịch ngân hàng</h1>
        <Link
          href={REMINDER_HISTORY_PAGE}
          className={buttonClass({ variant: "secondary", size: "sm" })}
        >
          <History className="size-4" aria-hidden />
          Lịch sử nhắc học phí
        </Link>
      </div>
      <p className="mt-2 max-w-prose text-muted">
        Tiền chuyển khoản có đúng mã HM được ghi tự động. Những giao dịch dưới đây cần bạn xem: gán
        vào đúng đợt, trừ tiền thừa vào đợt khác hoặc đề xuất hoàn tiền.
      </p>
      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <div className="mt-6">
        <FilterChips
          label="Xem"
          options={TABS.map(([key, label]) => ({
            label,
            ...(key === "unmatched"
              ? { count: counts.unmatched }
              : key === "review"
                ? { count: counts.review }
                : {}),
            href: bankHref(key),
            active: tab === key,
          }))}
        />
      </div>

      {tab === "day" ? (
        <DayView day={first(query.ngay)} />
      ) : (
        <OpenList tab={tab} refundPending={counts.refundPending} />
      )}
    </div>
  );
}

const TABS: readonly (readonly [BankTabId, string])[] = [
  ["unmatched", "Chưa khớp"],
  ["review", "Cần xử lý"],
  ["day", "Theo ngày"],
];

/** [VI] Danh sách "Chưa khớp" hoặc "Cần xử lý". / [EN] The "Unmatched" or "Needs review" list. */
async function OpenList({
  tab,
  refundPending,
}: {
  tab: "unmatched" | "review";
  refundPending: number;
}) {
  const session = await requireSession();
  const result = await bankTransactionList(paymentsRuntime(), session, tab);
  if (!result.ok) notFound();
  const rows = result.rows;
  return (
    <section aria-labelledby="bank-list-title" className="mt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="bank-list-title" className="font-heading text-xl">
          {tab === "unmatched" ? "Giao dịch chưa khớp" : "Giao dịch cần xử lý"}
        </h2>
        <span className="text-sm text-muted tabular-nums">{rows.length} giao dịch</span>
      </div>
      {tab === "review" && refundPending > 0 ? (
        <p className="mt-1 text-sm text-muted">
          {refundPending} đề xuất hoàn tiền đang chờ Chủ trung tâm xác nhận.
        </p>
      ) : null}
      {rows.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            title={
              tab === "unmatched" ? "Không có giao dịch nào chưa khớp" : "Không có việc cần xử lý"
            }
            hint="Tiền chuyển khoản đúng mã đã được ghi tự động vào học phí của HV."
            illustration="inbox"
          />
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {rows.map((row) => (
            <TransactionItem key={row.tx.id} row={row} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** [VI] Một dòng giao dịch bấm được. / [EN] One clickable transaction row. */
function TransactionItem({ row }: { row: BankListRow }) {
  const { tx } = row;
  const status = BANK_STATUS[tx.status];
  const resolution = tx.resolution ? BANK_RESOLUTION[tx.resolution] : null;
  return (
    <li>
      <Link
        href={bankTransactionHref(tx.id)}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface-2 sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-sm" title={tx.content}>
            {tx.content || "(không có nội dung)"}
          </span>
          <span className="block text-sm text-muted">
            {vnDateTime(tx.transactionAt)} · {tx.gateway}
            {row.studentName ? ` · ${row.studentName}` : ""}
          </span>
          {tx.issue ? (
            <span className="block text-sm font-medium text-ink">{BANK_ISSUE[tx.issue]}</span>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-right">
          <span className="font-semibold tabular-nums">{formatVnd(tx.amountVnd)}</span>
          {resolution ? (
            <Badge tone={resolution.tone} icon={Hourglass}>
              {resolution.label}
            </Badge>
          ) : (
            <Badge tone={status.tone}>
              {tx.status === "NEEDS_REVIEW" && tx.excessVnd > 0
                ? `Thừa ${formatVnd(tx.excessVnd)}`
                : status.label}
            </Badge>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

/** [VI] Bảng giao dịch theo ngày. / [EN] The per-day table. */
async function DayView({ day }: { day: string | undefined }) {
  const session = await requireSession();
  const result = await bankTransactionsByDay(paymentsRuntime(), session, { day });
  if (!result.ok) notFound();
  const view = result.view;
  const today = vnDay(new Date());
  const totals = view.totals;
  return (
    <section aria-labelledby="bank-day-title" className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bank-day-title" className="font-heading text-xl">
          Ngày {dayText(view.day)}
        </h2>
        <nav aria-label="Chọn ngày" className="flex flex-wrap items-center gap-2">
          <Link
            href={bankHref("day", shiftDay(view.day, -1))}
            className={buttonClass({ variant: "secondary", size: "sm" })}
            aria-label="Ngày trước"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
          <form action={BANK_PAGE} className="flex items-center gap-2">
            <input type="hidden" name="tab" value="theo-ngay" />
            <label htmlFor="bank-day" className="sr-only">
              Chọn ngày
            </label>
            <input
              id="bank-day"
              type="date"
              name="ngay"
              defaultValue={view.day}
              max={today}
              className={cx(FIELD_CLASS, "w-auto")}
            />
            <button type="submit" className={buttonClass({ variant: "secondary", size: "sm" })}>
              Xem
            </button>
          </form>
          {view.day < today ? (
            <Link
              href={bankHref("day", shiftDay(view.day, 1))}
              className={buttonClass({ variant: "secondary", size: "sm" })}
              aria-label="Ngày sau"
            >
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
        </nav>
      </div>

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-card border border-line bg-surface p-4 shadow-card">
          <dt className="text-sm text-muted">Tiền vào</dt>
          <dd className="font-heading text-2xl font-black text-success tabular-nums">
            {formatVnd(totals.inVnd)}
          </dd>
        </div>
        <div className="rounded-card border border-line bg-surface p-4 shadow-card">
          <dt className="text-sm text-muted">Tiền ra</dt>
          <dd className="font-heading text-2xl font-black tabular-nums">
            {formatVnd(totals.outVnd)}
          </dd>
        </div>
        <div className="rounded-card border border-line bg-surface p-4 shadow-card">
          <dt className="text-sm text-muted">Số giao dịch</dt>
          <dd className="font-heading text-2xl font-black tabular-nums">{totals.count}</dd>
          <dd className="text-sm text-muted">
            {totals.matched} đã khớp · {totals.unmatched} chưa khớp · {totals.review} cần xử lý
          </dd>
        </div>
      </dl>

      {view.rows.length === 0 ? (
        <EmptyState
          title="Không có giao dịch nào trong ngày"
          hint="Chọn ngày khác hoặc kiểm tra webhook SePay ở trang Tình trạng hệ thống."
          illustration="calendar"
        />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Giao dịch ngày {dayText(view.day)}</caption>
            <thead className="bg-surface-2 text-left text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Giờ
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Nội dung
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                  Số tiền
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">
                  Trạng thái
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {view.rows.map(({ tx, studentName }) => {
                const look = tx.resolution
                  ? BANK_RESOLUTION[tx.resolution]
                  : BANK_STATUS[tx.status];
                return (
                  <tr key={tx.id}>
                    <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">
                      {vnClock(tx.transactionAt)}
                    </td>
                    <td className="max-w-xs px-4 py-2.5">
                      <Link
                        href={bankTransactionHref(tx.id)}
                        className="block truncate font-mono hover:underline"
                        title={tx.content}
                      >
                        {tx.content || "(không có nội dung)"}
                      </Link>
                      {studentName ? <span className="text-muted">{studentName}</span> : null}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {tx.direction === "IN" ? (
                          <ArrowDownLeft className="size-4 text-success" aria-label="Tiền vào" />
                        ) : (
                          <ArrowUpRight className="size-4 text-muted" aria-label="Tiền ra" />
                        )}
                        {formatVnd(tx.amountVnd)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={look.tone}>{look.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {view.truncated ? (
        <p className="text-sm text-muted">Chỉ hiện 500 giao dịch đầu tiên của ngày.</p>
      ) : null}
    </section>
  );
}
