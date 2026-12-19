/**
 * [VI] Trang "Lịch sử nhắc học phí" cho Chủ TT và Giáo vụ (I.2, I.4, G2-18): ai đã được nhắc, lúc nào, cho lớp và đợt
 *      nào, hạn lúc nhắc, HV đã đọc chưa. 30 dòng một trang, mới trước, nút "Cũ hơn". Người khác nhận 404.
 * [EN] The "Tuition reminder history" page for owners and staff (I.2, I.4, G2-18): who was reminded, when, for which
 *      class and installment, the due date at the time, read or not. 30 rows a page, newest first, an "Older" link.
 *      Others get a 404.
 * @req I.2, I.4, 7, 10
 */
import { reminderHistory, tuitionRuntime } from "@ttt/domain/tuition";
import { Badge, buttonClass, EmptyState } from "@ttt/ui";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { REMINDER_HISTORY_PAGE, vnDateTime } from "@/lib/bank-transaction-messages";
import { requireSession } from "@/lib/session";
import { chargeHref, dayText, installmentLabel, TUITION_PAGE } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Lịch sử nhắc học phí" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang lịch sử nhắc. / [EN] The reminder history page.
 * @req I.2
 */
export default function ReminderHistoryPage(props: PageProps<"/quan-tri/hoc-phi/lich-su-nhac">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-72 rounded" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <HistoryScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc một trang lịch sử (404 với người không có quyền). / [EN] Reads one history page (404 without rights).
 * @req I.2, 7
 */
async function HistoryScreen({ searchParams }: PageProps<"/quan-tri/hoc-phi/lich-su-nhac">) {
  const session = await requireSession();
  const query = await searchParams;
  const older = first(query.truoc) ?? null;
  const result = await reminderHistory(tuitionRuntime(), session, { older });
  if (!result.ok) notFound();

  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={TUITION_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Học phí
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Lịch sử nhắc học phí</h1>
      <p className="mt-2 max-w-prose text-muted">
        Hệ thống tự nhắc HV trước hạn theo cài đặt học phí, mỗi đợt một lần. Gia hạn thì nhắc lại
        theo hạn mới.
      </p>

      {result.rows.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title={older ? "Không còn lời nhắc cũ hơn" : "Chưa gửi lời nhắc nào"}
            hint="Lời nhắc gửi vào giờ đã đặt ở Cài đặt học phí, trước hạn số ngày đã chọn."
            illustration="calendar"
          />
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {result.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{row.recipient}</span>
                <span className="block text-sm text-muted">
                  {row.installment
                    ? `${row.installment.className} · ${installmentLabel(row.installment.seq, row.installment.count)}`
                    : row.title}
                  {row.dueOn ? ` · hạn ${dayText(row.dueOn)}` : ""}
                </span>
                <span className="block text-sm text-muted tabular-nums">
                  Gửi lúc {vnDateTime(row.sentAt)}
                </span>
              </span>
              <Badge tone={row.read ? "success" : "neutral"}>
                {row.read ? "Đã đọc" : "Chưa đọc"}
              </Badge>
              {row.installment ? (
                <Link
                  href={chargeHref(row.installment.chargeId)}
                  className="inline-flex min-h-11 items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-primary hover:underline"
                >
                  Khoản thu
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {result.older || older ? (
        <nav aria-label="Phân trang" className="mt-4 flex justify-between gap-3">
          {older ? (
            <Link
              href={REMINDER_HISTORY_PAGE}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              Mới nhất
            </Link>
          ) : (
            <span />
          )}
          {result.older ? (
            <Link
              href={`${REMINDER_HISTORY_PAGE}?truoc=${encodeURIComponent(result.older)}`}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              Cũ hơn
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
