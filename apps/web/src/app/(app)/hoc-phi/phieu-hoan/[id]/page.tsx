/**
 * [VI] Phiếu hoàn học phí để xem và in (mục R, G2-21): số phiếu HT-000012, ngày chi, học viên, lý do (nghỉ học, hết
 *      hạn bảo lưu), cách tính (đã đóng, buổi đã học × đơn giá, phí hủy), số tiền bằng số và bằng chữ, người duyệt,
 *      người chi. Nút "In" chỉ in khung phiếu (dùng chung CSS in `#receipt`). Chủ TT, Giáo vụ xem mọi phiếu; HV chỉ xem
 *      phiếu đã chi của mình, còn lại 404.
 * [EN] A printable refund slip (section R, G2-21): slip number HT-000012, payout date, student, reason (withdrawal,
 *      reservation expiry), the math (paid, sessions held × price, cancellation fee), the amount in digits and words,
 *      approver, payer. "Print" prints only the slip frame (shared `#receipt` print CSS). Owners and staff see any slip;
 *      a student only their own paid slips, else 404.
 * @req R, I.3, 7
 */
import { refundSlip, tuitionRuntime } from "@ttt/domain/tuition";
import { NoticeBox } from "@ttt/ui";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrintButton } from "@/components/tuition/print-button";
import {
  ACADEMIC_DESK_PAGE,
  DESK_DONE,
  REFUND_SOURCE,
  REFUND_STATUS,
} from "@/lib/academic-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { dayText, formatVnd, MY_TUITION_PAGE } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Phiếu hoàn học phí" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang phiếu hoàn. / [EN] Refund slip page.
 * @req R
 */
export default function RefundSlipPage(props: PageProps<"/hoc-phi/phieu-hoan/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-8 w-40 rounded" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <SlipScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiếu hoàn theo quyền người xem. / [EN] Reads the slip per the viewer's rights.
 * @req R, 7
 */
async function SlipScreen({ params, searchParams }: PageProps<"/hoc-phi/phieu-hoan/[id]">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const result = await refundSlip(tuitionRuntime(), session, id);
  if (!result.ok) notFound();
  const slip = result.view;
  const staffView = session.user.roles.some((role) => role === "OWNER" || role === "STAFF");
  const doneKey = first(query.xong);
  const done = doneKey ? DESK_DONE[doneKey] : undefined;
  const status = REFUND_STATUS[slip.status];
  const day = slip.paidAt ?? slip.decidedAt ?? slip.proposedAt;

  return (
    <div className="rise mx-auto max-w-xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link
          href={staffView ? ACADEMIC_DESK_PAGE : MY_TUITION_PAGE}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {staffView ? "Học vụ" : "Học phí"}
        </Link>
        {slip.status === "PAID" ? <PrintButton label="In phiếu hoàn" /> : null}
      </div>

      {done ? (
        <div className="no-print mt-4">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <article
        id="receipt"
        aria-labelledby="refund-title"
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
            <h1 id="refund-title" className="font-heading text-xl">
              Phiếu hoàn học phí
            </h1>
            <p className="font-mono text-sm font-semibold">{slip.code}</p>
            <p className="text-sm text-muted">{dayText(vnDay(day))}</p>
          </div>
        </header>

        {slip.status !== "PAID" ? (
          <p className="no-print mt-4 rounded-ctl bg-surface-2 px-3 py-2 text-sm font-semibold">
            {status.label}. Phiếu in được sau khi đã chi tiền.
          </p>
        ) : null}

        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
          <dt className="text-muted">Học viên</dt>
          <dd className="font-semibold">
            {slip.studentName}
            {slip.studentCode ? (
              <span className="ml-1 font-normal text-muted">({slip.studentCode})</span>
            ) : null}
          </dd>
          <dt className="text-muted">Lý do</dt>
          <dd>{REFUND_SOURCE[slip.source]}</dd>
          <dt className="text-muted">Đã đóng</dt>
          <dd className="tabular-nums">{formatVnd(slip.paidVnd)}</dd>
          {slip.sessionsUsed > 0 ? (
            <>
              <dt className="text-muted">Đã học</dt>
              <dd className="tabular-nums">
                {slip.sessionsUsed} buổi × {formatVnd(slip.sessionPriceVnd)}
              </dd>
            </>
          ) : null}
          {slip.feeVnd > 0 ? (
            <>
              <dt className="text-muted">Phí hủy</dt>
              <dd className="tabular-nums">
                {slip.feePercent}% ({formatVnd(slip.feeVnd)})
              </dd>
            </>
          ) : null}
          {slip.decidedByName ? (
            <>
              <dt className="text-muted">Người duyệt</dt>
              <dd>{slip.decidedByName}</dd>
            </>
          ) : null}
        </dl>

        <div className="mt-6 rounded-ctl bg-surface-2 px-4 py-4 text-center">
          <p className="text-sm text-muted">Số tiền hoàn</p>
          <p className="font-heading text-3xl font-black tabular-nums">
            {formatVnd(slip.amountVnd)}
          </p>
          <p className="mt-1 text-sm italic">Bằng chữ: {slip.amountInWords}</p>
        </div>

        <footer className="mt-8 grid grid-cols-2 gap-4 text-center text-sm">
          <div>
            <p className="font-semibold">Người nhận</p>
            <p className="mt-12 text-muted">{slip.studentName}</p>
          </div>
          <div>
            <p className="font-semibold">Người chi</p>
            <p className="mt-12 text-muted">{slip.paidByName ?? ""}</p>
          </div>
        </footer>
      </article>
    </div>
  );
}
