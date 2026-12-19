/**
 * [VI] Thẻ "Số dư học phí" (mục R, G2-21): số dư hiện có (tiền chưa học khi chuyển lớp, bảo lưu, nghỉ), các bút toán
 *      gần nhất (cộng/trừ, ngày) và các khoản hoàn (trạng thái, link phiếu hoàn khi đã chi). Dùng ở trang Học phí của
 *      HV và trang HV của Chủ TT/Giáo vụ. Không có gì để hiện thì không vẽ.
 * [EN] The "Tuition balance" card (section R, G2-21): the current balance (unused money from transfers, reservations,
 *      withdrawals), recent entries (signed, dated) and refunds (status, slip link once paid). Used on the student's
 *      Tuition page and the admin student page. Renders nothing when there is nothing to show.
 * @req R, 7
 */
import type { BalanceLedgerView, RefundView } from "@ttt/domain/tuition";
import { Badge, cx } from "@ttt/ui";
import { FileText, PiggyBank } from "lucide-react";
import Link from "next/link";
import { LEDGER_KIND, REFUND_STATUS, refundSlipHref, signedVnd } from "@/lib/academic-messages";
import { vnDay } from "@/lib/schedule-messages";
import { dayText, formatVnd } from "@/lib/tuition-messages";

/** [VI] Số bút toán hiện ngay, phần còn lại thu gọn. / [EN] Entries shown up front; the rest folds. */
const VISIBLE = 5;

/**
 * [VI] Thẻ số dư kèm lịch sử và khoản hoàn. / [EN] The balance card with history and refunds.
 * @req R
 */
export function BalanceLedger({
  ledger,
  refunds,
  staffView,
}: {
  ledger: BalanceLedgerView;
  refunds: readonly RefundView[];
  staffView: boolean;
}) {
  if (ledger.balanceVnd === 0 && ledger.entries.length === 0 && refunds.length === 0) return null;
  const shown = ledger.entries.slice(0, VISIBLE);
  const folded = ledger.entries.slice(VISIBLE);
  return (
    <section
      aria-labelledby="balance-title"
      data-testid="balance-ledger"
      className="rounded-card border border-line bg-surface p-5 shadow-card"
    >
      <h2 id="balance-title" className="flex items-center gap-2 font-heading text-lg">
        <PiggyBank className="size-5 text-brand" aria-hidden />
        Số dư học phí
      </h2>
      <p
        className="mt-2 font-heading text-3xl font-black tabular-nums"
        data-testid="balance-amount"
      >
        {formatVnd(ledger.balanceVnd)}
      </p>
      <p className="mt-1 text-sm text-muted">
        {staffView
          ? "Tiền chưa học của học viên; tự trừ vào học phí khi chuyển lớp hoặc quay lại học."
          : "Tiền bạn đã đóng mà chưa học; được trừ vào học phí lớp tiếp theo."}
      </p>

      {ledger.entries.length > 0 ? (
        <>
          <ul className="mt-4 divide-y divide-line text-sm">
            {shown.map((entry) => (
              <EntryRow key={entry.id} entry={entry} />
            ))}
          </ul>
          {folded.length > 0 ? (
            <details className="mt-1 text-sm">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-muted hover:text-ink">
                Xem thêm {folded.length} dòng
              </summary>
              <ul className="divide-y divide-line">
                {folded.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}

      {refunds.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">Hoàn học phí</h3>
          <ul className="mt-2 divide-y divide-line text-sm">
            {refunds.map((refund) => {
              const status = REFUND_STATUS[refund.status];
              const slip = refund.status === "PAID" || staffView;
              return (
                <li key={refund.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-semibold tabular-nums">
                      {formatVnd(refund.amountVnd)}
                    </span>
                    <span className="block text-xs text-muted">
                      {refund.code} · {dayText(vnDay(refund.paidAt ?? refund.proposedAt))}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {slip ? (
                      <Link
                        href={refundSlipHref(refund.id)}
                        aria-label={`Phiếu hoàn ${refund.code}`}
                        className="inline-flex size-11 items-center justify-center rounded-ctl text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        <FileText className="size-4" aria-hidden />
                      </Link>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** [VI] Một dòng bút toán. / [EN] One ledger row. */
function EntryRow({ entry }: { entry: BalanceLedgerView["entries"][number] }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="block">{LEDGER_KIND[entry.kind]}</span>
        <span className="block text-xs text-muted">
          {dayText(vnDay(entry.createdAt))}
          {entry.sessions > 0 ? ` · ${String(entry.sessions)} buổi` : ""}
        </span>
      </span>
      <span
        className={cx(
          "shrink-0 font-semibold tabular-nums",
          entry.amountVnd > 0 ? "text-success" : entry.amountVnd < 0 ? "text-ink" : "text-muted",
        )}
      >
        {signedVnd(entry.amountVnd)}
      </span>
    </li>
  );
}
