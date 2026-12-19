/**
 * [VI] Trang "Tạo lớp" (3D, Q, G2-03) cho Chủ TT và Giáo vụ. Lớp mới ở trạng thái "Đang tuyển"; có thể chọn khóa sẵn
 *      qua `?khoa=<id>` (nút "Tạo lớp" ở trang Khóa học). Chưa có khóa nào thì chuyển sang trang Khóa học. Người khác 404.
 * [EN] The "Create class" page (3D, Q, G2-03) for owners and staff. New classes start as "Recruiting"; a course may be
 *      preselected with `?khoa=<id>` (the "Create class" button on the Courses page). With no course yet it sends the
 *      user to the Courses page. Anyone else gets a 404.
 * @req 3D, Q
 */
import { classesRuntime, classFormOptions } from "@ttt/domain/classes";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ClassForm } from "@/components/class/class-form";
import { CLASSES_PAGE, COURSES_PAGE } from "@/lib/class-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tạo lớp" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang tạo lớp. / [EN] The create class page.
 * @req 3D
 */
export default function CreateClassPage(props: PageProps<"/quan-tri/lop-hoc/tao-moi">) {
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
      <CreateScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và dữ liệu cho form. / [EN] Reads the session and the form data.
 * @req 3D, 7
 */
async function CreateScreen({ searchParams }: PageProps<"/quan-tri/lop-hoc/tao-moi">) {
  const session = await requireSession();
  const [options, query] = await Promise.all([
    classFormOptions(classesRuntime(), session),
    searchParams,
  ]);
  if (!options.ok) notFound();
  if (options.courses.length === 0) redirect(`${COURSES_PAGE}?can-khoa=1`);
  const preset = options.courses.find((course) => course.id === first(query.khoa));
  const today = options.today.toISOString().slice(0, 10);

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={CLASSES_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Lớp học
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Tạo lớp</h1>
      <p className="mt-2 text-muted">
        Lớp mới ở trạng thái “Đang tuyển”. Thêm HV và GV xong, đủ sĩ số tối thiểu thì mở lớp.
      </p>
      <ClassForm
        courses={options.courses}
        teachers={options.teachers}
        branches={options.branches}
        locked={[]}
        cancelHref={CLASSES_PAGE}
        initial={{
          courseId: preset?.id ?? "",
          name: "",
          branchId: options.branches.length === 1 ? (options.branches[0]?.id ?? "") : "",
          mode: "OFFLINE",
          room: "",
          startsOn: today,
          endsOn: "",
          minStudents: "5",
          maxStudents: "15",
          tuition:
            preset?.suggestedFeeVnd != null
              ? new Intl.NumberFormat("vi-VN").format(preset.suggestedFeeVnd)
              : "",
          note: "",
          teacherId: "",
          slots: [
            {
              key: 1,
              weekday: "1",
              start: "18:00",
              duration: preset ? String(preset.sessionMinutes) : "90",
            },
          ],
        }}
      />
    </div>
  );
}
