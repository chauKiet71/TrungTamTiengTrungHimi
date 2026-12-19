/**
 * [VI] Trang "Học vụ" của Chủ TT và Giáo vụ (mục R, G2-21): hoàn phí chờ Chủ TT duyệt, hoàn phí đã duyệt chờ Giáo vụ
 *      chi, học viên đang bảo lưu (còn bao nhiêu ngày, nút "Cho quay lại học") và các lần chuyển lớp gần đây. Chuyển
 *      lớp, bảo lưu, nghỉ học bắt đầu từ danh sách học viên của trang lớp. Người khác 404.
 * [EN] The owners'/staff "Academic desk" page (section R, G2-21): refunds awaiting the owner's approval, approved
 *      refunds awaiting payout, students on reservation (days left, a "Resume" link) and recent transfers. Transfer,
 *      reserve and withdraw start from a class roster. Anyone else gets a 404.
 * @req R, 7, 10
 */
import { academicDesk, academicRuntime, type ReservationView } from "@ttt/domain/academic";
import { refundBoard, tuitionRuntime, type RefundView } from "@ttt/domain/tuition";
import { Badge, buttonClass, NoticeBox, Section } from "@ttt/ui";
import {
  ArrowLeftRight,
  ArrowRight,
  BadgeCheck,
  Banknote,
  PauseCircle,
  Scale,
  Undo2,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { PayRefundButton, RefundDecision } from "@/components/academic/move-controls";
import {
  daysLeftLabel,
  DESK_DONE,
  REFUND_SOURCE,
  REFUND_STATUS,
  resumeHref,
} from "@/lib/academic-messages";
import { ACADEMIC_POLICY_PAGE } from "@/lib/makeup-messages";
import { requireSession } from "@/lib/session";
import { dayText, formatVnd } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Học vụ" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const shortWhen = (at: Date) =>
  new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(at);

/**
 * [VI] Trang học vụ. / [EN] The academic desk page.
 * @req R
 */
export default function AcademicDeskPage(props: PageProps<"/quan-tri/hoc-vu">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-48 rounded" />
          <div className="skeleton h-5 w-96 max-w-full rounded" />
          <div className="skeleton mt-6 h-48 rounded-card" />
          <div className="skeleton h-48 rounded-card" />
        </div>
      }
    >
      <DeskScreen {...props} />
    </Suspense>
  );
}

/** [VI] Cách tính số hoàn, một dòng. / [EN] How the refund was computed, one line. */
function refundMath(row: RefundView): string {
  const used =
    row.sessionsUsed > 0
      ? ` − ${String(row.sessionsUsed)} buổi đã học × ${formatVnd(row.sessionPriceVnd)}`
      : "";
  const fee = row.feeVnd > 0 ? ` − phí hủy ${String(row.feePercent)}%` : "";
  return `Đã đóng ${formatVnd(row.paidVnd)}${used}${fee} → gợi ý ${formatVnd(row.suggestedVnd)}`;
}

/** [VI] Một khoản hoàn kèm nút. / [EN] One refund with its buttons. */
function RefundRow({ row, action }: { row: RefundView; action: ReactNode }) {
  const status = REFUND_STATUS[row.status];
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_auto] md:items-center">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{row.studentName}</span>
          <span className="text-sm text-muted">{row.studentCode}</span>
          <Badge tone="neutral">{REFUND_SOURCE[row.source]}</Badge>
          <Badge tone={status.tone}>{status.label}</Badge>
        </p>
        <p className="text-lg font-semibold text-ink tabular-nums">
          Hoàn {formatVnd(row.amountVnd)}
        </p>
        <p className="text-sm text-muted tabular-nums">{refundMath(row)}</p>
        <p className="text-xs text-muted">
          {row.code} · Đề xuất bởi {row.proposedByName || "hệ thống"} lúc{" "}
          {shortWhen(row.proposedAt)}
          {row.decidedByName ? ` · Duyệt: ${row.decidedByName}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-2 md:justify-end">{action}</div>
    </li>
  );
}

/** [VI] Một học viên đang bảo lưu. / [EN] One student on reservation. */
function ReservationRow({ row }: { row: ReservationView }) {
  const tone = row.daysLeft < 0 ? "danger" : row.daysLeft <= 14 ? "warning" : "neutral";
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_auto] md:items-center">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{row.studentName}</span>
          <span className="text-sm text-muted">{row.studentCode}</span>
          <Badge tone={tone}>{daysLeftLabel(row.daysLeft)}</Badge>
        </p>
        <p className="text-sm text-muted tabular-nums">
          Từ lớp <span className="text-ink">{row.className}</span> · {dayText(row.startsOn)} →{" "}
          {dayText(row.expiresOn)} · còn {row.sessionsRemaining} buổi chưa học
        </p>
        <p className="text-sm text-muted tabular-nums">
          Số dư hiện tại:{" "}
          <span className="font-semibold text-ink">{formatVnd(row.balanceVnd)}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-2 md:justify-end">
        <Link
          href={resumeHref(row.id)}
          className={buttonClass({ variant: "secondary", size: "sm" })}
          aria-label={`Cho ${row.studentName} quay lại học`}
        >
          <Undo2 className="size-4" aria-hidden />
          Cho quay lại học
        </Link>
      </div>
    </li>
  );
}

/**
 * [VI] Đọc bàn học vụ và bàn hoàn phí (404 với người không phải admin). / [EN] Reads both desks (404 for non-admins).
 * @req R, 7
 */
async function DeskScreen({ searchParams }: PageProps<"/quan-tri/hoc-vu">) {
  const session = await requireSession();
  const query = await searchParams;
  const [desk, refunds] = await Promise.all([
    academicDesk(academicRuntime(), session),
    refundBoard(tuitionRuntime(), session),
  ]);
  if (!desk.ok || !refunds.ok) notFound();
  const { reservations, transfers } = desk.view;
  const { proposed, approved, canDecide, canPay } = refunds.board;
  const doneKey = first(query.xong);
  const done = doneKey ? DESK_DONE[doneKey] : undefined;

  return (
    <div className="rise mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Học vụ</h1>
          <p className="mt-1 max-w-2xl text-muted">
            Hoàn phí, bảo lưu và chuyển lớp. Muốn chuyển lớp, bảo lưu hay cho nghỉ học: mở trang
            lớp, bấm “Chuyển, bảo lưu” cạnh tên học viên.
          </p>
        </div>
        <Link href={ACADEMIC_POLICY_PAGE} className={buttonClass({ variant: "ghost" })}>
          <Scale className="size-4" aria-hidden />
          Quy định học vụ
        </Link>
      </div>

      {done ? <NoticeBox tone="success" title={done} live /> : null}

      <div data-testid="refund-proposed">
        <Section
          title="Hoàn phí chờ duyệt"
          icon={BadgeCheck}
          count={proposed.length}
          state={proposed.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Không có khoản hoàn nào chờ duyệt",
            hint: "Khi Giáo vụ cho học viên nghỉ học, đề xuất hoàn phí hiện ở đây để Chủ trung tâm duyệt.",
            illustration: "done",
          }}
        >
          <ul className="divide-y divide-line">
            {proposed.map((row) => (
              <RefundRow
                key={row.id}
                row={row}
                action={
                  canDecide ? (
                    <RefundDecision
                      refundId={row.id}
                      label={`${row.studentName}, ${formatVnd(row.amountVnd)}`}
                    />
                  ) : (
                    <span className="text-sm text-muted">Chờ Chủ trung tâm duyệt</span>
                  )
                }
              />
            ))}
          </ul>
        </Section>
      </div>

      <div data-testid="refund-approved">
        <Section
          title="Đã duyệt, chờ chi tiền"
          icon={Banknote}
          count={approved.length}
          state={approved.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Không có khoản hoàn nào chờ chi",
            hint: "Sau khi Chủ trung tâm duyệt, Giáo vụ chi tiền cho học viên rồi bấm “Đã chi”.",
            illustration: "done",
          }}
        >
          <ul className="divide-y divide-line">
            {approved.map((row) => (
              <RefundRow
                key={row.id}
                row={row}
                action={
                  canPay ? (
                    <PayRefundButton
                      refundId={row.id}
                      label={`${row.studentName}, ${formatVnd(row.amountVnd)}`}
                      amountVnd={row.amountVnd}
                    />
                  ) : null
                }
              />
            ))}
          </ul>
        </Section>
      </div>

      <div data-testid="reservations">
        <Section
          title="Đang bảo lưu"
          icon={PauseCircle}
          count={reservations.length}
          state={reservations.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Không có học viên nào đang bảo lưu",
            hint: "Tiền chưa học của học viên bảo lưu nằm trong số dư, dùng lại khi quay lại học.",
            illustration: "calendar",
          }}
        >
          <ul className="divide-y divide-line">
            {reservations.map((row) => (
              <ReservationRow key={row.id} row={row} />
            ))}
          </ul>
        </Section>
      </div>

      <div data-testid="transfers">
        <Section
          title="Chuyển lớp gần đây"
          icon={ArrowLeftRight}
          count={transfers.length}
          state={transfers.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Chưa có lần chuyển lớp nào",
            hint: "Mỗi lần chuyển lớp ghi lại số tiền đóng thêm hoặc phần dư vào số dư.",
            illustration: "done",
          }}
        >
          <ul className="divide-y divide-line">
            {transfers.map((row) => (
              <li key={row.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-ink">{row.studentName}</span>
                  <span className="text-sm text-muted">{row.fromClassName}</span>
                  <ArrowRight className="size-4 text-success" aria-hidden />
                  <span className="text-sm text-ink">{row.toClassName}</span>
                </p>
                <p className="text-sm text-muted tabular-nums">
                  {row.topUpVnd > 0
                    ? `Đóng thêm ${formatVnd(row.topUpVnd)}`
                    : row.toBalanceVnd > 0
                      ? `Dư ${formatVnd(row.toBalanceVnd)} vào số dư`
                      : "Không chênh lệch"}{" "}
                  · {row.byName} · {shortWhen(row.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
