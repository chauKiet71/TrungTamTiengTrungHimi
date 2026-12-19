/**
 * [VI] Trang thao tác học vụ cho một học viên trong một lớp (mục R, G2-21): xem tất toán (đã đóng, đã học bao nhiêu
 *      buổi, tiền chưa học), rồi chọn một trong ba việc: chuyển sang lớp khác (báo giá từng lớp còn chỗ: đóng thêm hay
 *      dư vào số dư), bảo lưu (giữ tiền chưa học trong số dư) hoặc cho nghỉ học (đề xuất hoàn phí cho Chủ TT duyệt).
 *      Chỉ Chủ TT, Giáo vụ; người khác 404.
 * [EN] The per-enrollment move page (section R, G2-21): shows the settlement (paid, sessions held, unused money), then
 *      one of three actions: transfer (a quote per class with seats: top-up or leftover to the balance), reserve (the
 *      unused money stays in the balance) or withdraw (a refund proposal for the owner). Owners/staff only; else 404.
 * @req R, 7, 10
 */
import { academicRuntime, enrollmentMovePage, type EnrollmentMoveView } from "@ttt/domain/academic";
import { NoticeBox, Section, buttonClass } from "@ttt/ui";
import { ArrowLeft, ArrowLeftRight, LogOut, PauseCircle, Receipt } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  ReserveForm,
  TransferForm,
  WithdrawForm,
  type ClassChoice,
} from "@/components/academic/move-controls";
import { ACADEMIC_DESK_PAGE } from "@/lib/academic-messages";
import { CLASS_STATUS } from "@/lib/class-messages";
import { EXPIRY_LABEL } from "@/lib/makeup-messages";
import { requireSession } from "@/lib/session";
import { formatVnd } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Chuyển lớp, bảo lưu, nghỉ học" };

/**
 * [VI] Trang chuyển lớp/bảo lưu/nghỉ học. / [EN] The transfer/reserve/withdraw page.
 * @req R
 */
export default function EnrollmentMovePage(props: PageProps<"/quan-tri/hoc-vu/ghi-danh/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton mt-6 h-40 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
        </div>
      }
    >
      <MoveScreen {...props} />
    </Suspense>
  );
}

/** [VI] Một ô số liệu. / [EN] One stat cell. */
function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-card border border-line bg-surface p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd
        className={`mt-1 tabular-nums ${strong ? "text-xl font-semibold text-brand" : "font-semibold text-ink"}`}
      >
        {value}
      </dd>
    </div>
  );
}

/** [VI] Đổi lớp đích của domain sang lựa chọn cho form. / [EN] Maps domain targets to form choices. */
function choicesOf(view: EnrollmentMoveView): ClassChoice[] {
  return view.targets.map((target) => ({
    classId: target.classId,
    name: target.name,
    courseName: target.courseName,
    statusLabel: CLASS_STATUS[target.status].label,
    seatsLeft: target.seatsLeft,
    remainingSessions: target.remainingSessions,
    quote: target.quote,
  }));
}

/**
 * [VI] Đọc dữ liệu lượt học (404 khi không có quyền hoặc không thấy). / [EN] Reads the enrollment (404 when denied).
 * @req R, 7
 */
async function MoveScreen({ params }: PageProps<"/quan-tri/hoc-vu/ghi-danh/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const result = await enrollmentMovePage(academicRuntime(), session, id);
  if (!result.ok) notFound();
  const view = result.view;
  const { enrollment, settlement } = view;
  const classHref = `/quan-tri/lop-hoc/${enrollment.classId}`;

  return (
    <div className="rise mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap gap-2">
        <Link href={classHref} className={buttonClass({ variant: "ghost", size: "sm" })}>
          <ArrowLeft className="size-4" aria-hidden />
          {enrollment.className}
        </Link>
        <Link href={ACADEMIC_DESK_PAGE} className={buttonClass({ variant: "ghost", size: "sm" })}>
          Học vụ
        </Link>
      </div>
      <div>
        <h1 className="font-heading text-3xl leading-tight">{view.studentName}</h1>
        <p className="mt-1 text-muted">
          {view.studentCode} · Lớp {enrollment.className} · {enrollment.courseName}
        </p>
      </div>

      {!enrollment.active ? (
        <NoticeBox tone="info" title="Học viên đã rời lớp này.">
          Không còn thao tác nào cho lượt học này.
        </NoticeBox>
      ) : null}

      <Section title="Tất toán nếu rời lớp hôm nay" icon={Receipt} empty={{ title: "", hint: "" }}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="settlement">
          <Stat label="Học phí lớp" value={formatVnd(settlement.amountVnd)} />
          <Stat label="Đã đóng" value={formatVnd(settlement.paidVnd)} />
          <Stat
            label="Đã học"
            value={`${String(settlement.usedSessions)}/${String(settlement.plannedSessions)} buổi`}
          />
          <Stat label="Đơn giá một buổi" value={formatVnd(settlement.sessionPriceVnd)} />
          <Stat label="Tiền chưa học" value={formatVnd(settlement.creditVnd)} strong />
          <Stat label="Số dư hiện có" value={formatVnd(view.balanceVnd)} />
        </dl>
        <p className="mt-3 text-sm text-muted">
          Tiền chưa học = đã đóng − số buổi đã học × đơn giá buổi.
          {settlement.owedVnd > 0
            ? ` Học viên còn nợ ${formatVnd(settlement.owedVnd)} cho số buổi đã học; khoản này vẫn giữ trong Học phí.`
            : ""}
          {settlement.reduceVnd > 0
            ? ` Phần chưa học chưa đóng (${formatVnd(settlement.reduceVnd)}) sẽ được giảm khỏi khoản thu.`
            : ""}
        </p>
      </Section>

      {enrollment.active ? (
        <>
          <div data-testid="move-transfer">
            <Section
              title="Chuyển sang lớp khác"
              icon={ArrowLeftRight}
              empty={{ title: "", hint: "" }}
            >
              <p className="mb-4 text-sm text-muted">
                Tiền chưa học trả cho phần còn lại của lớp mới. Lớp mới đắt hơn thì tạo khoản đóng
                thêm; rẻ hơn thì phần dư vào số dư.
              </p>
              <TransferForm
                enrollmentId={enrollment.enrollmentId}
                studentName={view.studentName}
                choices={choicesOf(view)}
              />
            </Section>
          </div>

          <div data-testid="move-reserve">
            <Section title="Bảo lưu" icon={PauseCircle} empty={{ title: "", hint: "" }}>
              {view.hasActiveReservation ? (
                <NoticeBox tone="warning" title="Học viên đang có một lần bảo lưu chưa kết thúc.">
                  Cho học viên quay lại học trước khi bảo lưu lần mới.
                </NoticeBox>
              ) : (
                <>
                  <p className="mb-4 text-sm text-muted">
                    Giữ {formatVnd(settlement.creditVnd)} chưa học trong số dư. Hết hạn mà chưa quay
                    lại: {EXPIRY_LABEL[view.reservationExpiry].toLowerCase()}.
                  </p>
                  <ReserveForm
                    enrollmentId={enrollment.enrollmentId}
                    studentName={view.studentName}
                    maxMonths={view.reservationMaxMonths}
                    creditVnd={settlement.creditVnd}
                  />
                </>
              )}
            </Section>
          </div>

          <div data-testid="move-withdraw">
            <Section title="Nghỉ học" icon={LogOut} empty={{ title: "", hint: "" }}>
              <p className="mb-4 text-sm text-muted">
                Gợi ý hoàn: {formatVnd(view.refund.baseVnd)} chưa học − phí hủy{" "}
                {view.cancellationFeePercent}% ({formatVnd(view.refund.feeVnd)}) ={" "}
                <span className="font-semibold text-ink">
                  {formatVnd(view.refund.suggestedVnd)}
                </span>
                . Chủ trung tâm duyệt trước khi chi.
              </p>
              <WithdrawForm
                enrollmentId={enrollment.enrollmentId}
                studentName={view.studentName}
                baseVnd={view.refund.baseVnd}
                suggestedVnd={view.refund.suggestedVnd}
              />
            </Section>
          </div>
        </>
      ) : null}
    </div>
  );
}
