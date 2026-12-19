/**
 * [VI] Trang "Sửa lớp" (3D, G2-03) cho Chủ TT và Giáo vụ. Lớp đang học: khóa học, ngày bắt đầu, sĩ số tối thiểu và học
 *      phí bị khóa (hiện mờ kèm lý do). Lớp đã kết thúc/đã hủy thì quay về trang lớp. GV phụ trách đổi ở trang lớp.
 *      Người khác vào thì 404.
 * [EN] The "Edit class" page (3D, G2-03) for owners and staff. Active classes lock the course, start date, minimum size
 *      and fee (dimmed with the reason). Ended/cancelled classes go back to the class page. The teacher is changed on
 *      the class page. Anyone else gets a 404.
 * @req 3D, I.2
 */
import { classesRuntime, classForEdit } from "@ttt/domain/classes";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ClassForm } from "@/components/class/class-form";
import { clock, CLASSES_PAGE } from "@/lib/class-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Sửa lớp" };

const VND = new Intl.NumberFormat("vi-VN");
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
// [VI] Tên trường dữ liệu khác tên ô trên form. / [EN] Data keys that differ from form field names.
const INPUT_NAME: Record<string, string> = { tuitionVnd: "tuition" };

/**
 * [VI] Trang sửa lớp. / [EN] The edit class page.
 * @req 3D
 */
export default function EditClassPage(props: PageProps<"/quan-tri/lop-hoc/[id]/sua">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <EditScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, lớp và dữ liệu form. / [EN] Reads the session, class and form data.
 * @req 3D, 7
 */
async function EditScreen({ params }: PageProps<"/quan-tri/lop-hoc/[id]/sua">) {
  const session = await requireSession();
  const { id } = await params;
  const result = await classForEdit(classesRuntime(), session, id);
  if (!result.ok) notFound();
  const { detail, options } = result;
  const classHref = `${CLASSES_PAGE}/${detail.id}`;
  if (detail.status === "ENDED" || detail.status === "CANCELLED") redirect(classHref);
  // [VI] Khóa đang dùng có thể đã ngừng dùng: vẫn hiện trong ô chọn. / [EN] Keep an archived current course listed.
  const current = detail.course;
  const courses =
    current && !options.courses.some((course) => course.id === current.id)
      ? [...options.courses, { ...current, suggestedFeeVnd: null }]
      : options.courses;

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={classHref}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {detail.name}
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Sửa lớp</h1>
      <p className="mt-2 text-muted">GV phụ trách và danh sách HV đổi ngay trên trang lớp.</p>
      <ClassForm
        classId={detail.id}
        courses={courses}
        teachers={[]}
        branches={[]}
        locked={detail.lockedFields.map((key) => INPUT_NAME[key] ?? key)}
        cancelHref={classHref}
        initial={{
          courseId: current?.id ?? "",
          name: detail.name,
          branchId: "",
          mode: detail.mode,
          room: detail.room ?? "",
          startsOn: isoDay(detail.startsOn),
          endsOn: isoDay(detail.endsOn),
          minStudents: String(detail.minStudents),
          maxStudents: String(detail.maxStudents),
          tuition: VND.format(detail.tuitionVnd),
          note: detail.note ?? "",
          teacherId: "",
          slots: detail.slots.map((slot, index) => ({
            key: index + 1,
            weekday: String(slot.weekday),
            start: clock(slot.startMinute),
            duration: String(slot.durationMinutes),
          })),
        }}
      />
    </div>
  );
}
