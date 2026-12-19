/**
 * [VI] Trang cho học viên quay lại học sau bảo lưu (mục R, G2-21): thông tin bảo lưu, số dư, chọn lớp còn chỗ (kể cả
 *      lớp cũ nếu còn mở) với báo giá: số dư trừ vào phần còn lại của lớp, thiếu thì tạo khoản đóng thêm. Chỉ Chủ TT,
 *      Giáo vụ; người khác hoặc bảo lưu đã kết thúc → 404.
 * [EN] The resume-after-reservation page (section R, G2-21): reservation details, the balance and a class picker with
 *      quotes (the balance pays the rest of the class; any shortfall becomes a top-up). Owners/staff only; anyone else
 *      or a finished reservation gets a 404.
 * @req R, 7, 10
 */
import { academicRuntime, resumePage } from "@ttt/domain/academic";
import { Badge, Section, buttonClass } from "@ttt/ui";
import { ArrowLeft, PauseCircle, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ResumeForm } from "@/components/academic/move-controls";
import { ACADEMIC_DESK_PAGE, daysLeftLabel } from "@/lib/academic-messages";
import { CLASS_STATUS } from "@/lib/class-messages";
import { requireSession } from "@/lib/session";
import { dayText, formatVnd } from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Quay lại học sau bảo lưu" };

/**
 * [VI] Trang quay lại học. / [EN] The resume page.
 * @req R
 */
export default function ResumePage(props: PageProps<"/quan-tri/hoc-vu/bao-luu/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton mt-6 h-32 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
        </div>
      }
    >
      <ResumeScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc bảo lưu và báo giá (404 khi không có quyền hoặc đã kết thúc). / [EN] Reads it (404 when denied or done).
 * @req R, 7
 */
async function ResumeScreen({ params }: PageProps<"/quan-tri/hoc-vu/bao-luu/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const result = await resumePage(academicRuntime(), session, id);
  if (!result.ok) notFound();
  const { reservation, targets } = result.view;
  const tone =
    reservation.daysLeft < 0 ? "danger" : reservation.daysLeft <= 14 ? "warning" : "neutral";

  return (
    <div className="rise mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <Link href={ACADEMIC_DESK_PAGE} className={buttonClass({ variant: "ghost", size: "sm" })}>
        <ArrowLeft className="size-4" aria-hidden />
        Học vụ
      </Link>
      <div>
        <h1 className="font-heading text-3xl leading-tight">
          Cho {reservation.studentName} quay lại học
        </h1>
        <p className="mt-1 text-muted">{reservation.studentCode}</p>
      </div>

      <Section title="Bảo lưu" icon={PauseCircle} empty={{ title: "", hint: "" }}>
        <div className="space-y-1 text-sm text-muted tabular-nums" data-testid="resume-summary">
          <p className="flex flex-wrap items-center gap-2">
            <span>
              Từ lớp <span className="font-semibold text-ink">{reservation.className}</span>
            </span>
            <Badge tone={tone}>{daysLeftLabel(reservation.daysLeft)}</Badge>
          </p>
          <p>
            {dayText(reservation.startsOn)} → {dayText(reservation.expiresOn)} · còn{" "}
            {reservation.sessionsRemaining} buổi chưa học lúc bảo lưu
          </p>
          <p>
            Số dư hiện có:{" "}
            <span className="text-lg font-semibold text-brand">
              {formatVnd(reservation.balanceVnd)}
            </span>
          </p>
        </div>
      </Section>

      <div data-testid="resume-pick">
        <Section title="Chọn lớp để học tiếp" icon={Undo2} empty={{ title: "", hint: "" }}>
          <p className="mb-4 text-sm text-muted">
            Số dư trừ vào phần còn lại của lớp. Thiếu thì tạo khoản đóng thêm theo số đợt trong cài
            đặt học phí; dư thì giữ lại trong số dư.
          </p>
          <ResumeForm
            reservationId={reservation.id}
            studentName={reservation.studentName}
            choices={targets.map((target) => ({
              classId: target.classId,
              name: target.name,
              courseName: target.courseName,
              statusLabel: CLASS_STATUS[target.status].label,
              seatsLeft: target.seatsLeft,
              remainingSessions: target.remainingSessions,
              quote: target.quote,
            }))}
          />
        </Section>
      </div>
    </div>
  );
}
