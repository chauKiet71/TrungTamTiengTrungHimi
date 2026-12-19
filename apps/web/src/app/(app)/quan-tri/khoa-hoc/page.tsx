/**
 * [VI] Màn hình "Khóa học" cho Chủ TT và Giáo vụ (3D, G2-03): danh sách khóa (mã, tên, trình độ, số buổi × phút, học
 *      phí gợi ý, số lớp đang chạy/tổng), thêm/sửa trong hộp thoại, ngừng dùng/dùng lại, nút "Tạo lớp" theo từng khóa.
 *      Khóa đã ngừng dùng gom xuống cuối, mờ đi. Người khác vào thì 404.
 * [EN] The "Courses" screen for owners and staff (3D, G2-03): the course list (code, name, level, sessions × minutes,
 *      suggested fee, open/total classes), create/edit in a dialog, archive/restore, a "Create class" button per
 *      course. Archived courses sit at the bottom, dimmed. Anyone else gets a 404.
 * @req 3D, 10
 */
import { classCountsByCourse, classesRuntime } from "@ttt/domain/classes";
import { coursesRuntime, listCourses, type CourseView } from "@ttt/domain/courses";
import { Badge, cx, NoticeBox } from "@ttt/ui";
import { ArrowLeft, BookMarked, CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArchiveCourseButton, CourseDialogButton } from "@/components/class/course-dialogs";
import { CLASSES_PAGE, COURSE_DONE, COURSE_LEVEL } from "@/lib/class-messages";
import { requireSession } from "@/lib/session";
import { formatVnd } from "@/lib/teacher-messages";
import { PRICE_UNIT_SUFFIX } from "@/lib/tuition-settings-messages";

export const metadata: Metadata = { title: "Khóa học" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang khóa học. / [EN] The courses page.
 * @req 3D
 */
export default function CoursesPage({ searchParams }: PageProps<"/quan-tri/khoa-hoc">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-48 rounded" />
          <div className="skeleton mt-6 h-80 rounded-card" />
        </div>
      }
    >
      <CoursesScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, khóa học và số lớp. / [EN] Reads the session, courses and class counts.
 * @req 3D, 7
 */
async function CoursesScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/khoa-hoc">, "searchParams">) {
  const session = await requireSession();
  const [result, counts, query] = await Promise.all([
    listCourses(coursesRuntime(), session),
    classCountsByCourse(classesRuntime(), session),
    searchParams,
  ]);
  if (!result.ok) notFound();
  const done = COURSE_DONE[first(query.xong) ?? ""];
  const needCourse = first(query["can-khoa"]) === "1" && result.courses.length === 0;
  const active = result.courses.filter((course) => !course.archived);
  const archived = result.courses.filter((course) => course.archived);
  // [VI] G2-12: chỉ Chủ TT đặt giá. / [EN] G2-12: only owners set prices.
  const canPrice = session.user.roles.includes("OWNER");

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={CLASSES_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Lớp học
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Khóa học</h1>
          <p className="mt-2 max-w-prose text-muted">
            Khung chung cho các lớp: số buổi, thời lượng mỗi buổi và học phí gợi ý. Lớp nào cũng
            thuộc một khóa.
          </p>
        </div>
        <CourseDialogButton startOpen={needCourse} canPrice={canPrice} />
      </div>

      {done ? (
        <div className="mt-6">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}
      {needCourse ? (
        <div className="mt-6">
          <NoticeBox tone="info" title="Thêm khóa học trước khi tạo lớp." />
        </div>
      ) : null}

      {result.courses.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <BookMarked className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">Chưa có khóa học nào.</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            Ví dụ: “HSK 3 – 30 buổi × 90 phút”. Bấm “Thêm khóa học” để bắt đầu.
          </p>
        </div>
      ) : (
        <ul className="mt-8 overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {[...active, ...archived].map((course) => (
            <CourseItem
              key={course.id}
              course={course}
              counts={counts.get(course.id) ?? { total: 0, open: 0 }}
              canPrice={canPrice}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * [VI] Một khóa học trong danh sách. / [EN] One course row.
 * @req 3D
 */
function CourseItem({
  course,
  counts,
  canPrice,
}: {
  course: CourseView;
  counts: { total: number; open: number };
  canPrice: boolean;
}) {
  return (
    <li
      className={cx(
        "flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3.5 last:border-b-0 sm:px-5",
        course.archived && "bg-surface-2/60",
      )}
    >
      <div className={cx("min-w-0 flex-1", course.archived && "opacity-70")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-sm font-semibold">
            {course.code}
          </span>
          <span className="font-semibold">{course.name}</span>
          {course.level ? <Badge tone="info">{COURSE_LEVEL[course.level]}</Badge> : null}
          {course.archived ? <Badge tone="neutral">Đã ngừng dùng</Badge> : null}
        </div>
        <p className="mt-1 text-sm text-muted tabular-nums">
          {course.sessionCount} buổi × {course.sessionMinutes} phút
          {course.tuitionVnd != null
            ? ` · ${formatVnd(course.tuitionVnd)} ${PRICE_UNIT_SUFFIX[course.priceUnit]}`
            : ""}
          {" · "}
          {counts.total === 0
            ? "chưa có lớp"
            : `${String(counts.open)} lớp đang chạy / ${String(counts.total)} lớp`}
        </p>
      </div>
      <div className="flex items-center gap-1">
        {course.archived ? null : (
          <Link
            href={`${CLASSES_PAGE}/tao-moi?khoa=${course.id}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-3 text-sm font-semibold text-brand hover:bg-surface-2"
            aria-label={`Tạo lớp theo khóa ${course.code}`}
          >
            <CalendarPlus className="size-4" aria-hidden />
            <span className="hidden sm:inline">Tạo lớp</span>
          </Link>
        )}
        <CourseDialogButton
          course={{
            id: course.id,
            code: course.code,
            name: course.name,
            level: course.level,
            sessionCount: course.sessionCount,
            sessionMinutes: course.sessionMinutes,
            tuitionVnd: course.tuitionVnd,
            priceUnit: course.priceUnit,
            description: course.description,
          }}
          canPrice={canPrice}
        />
        <ArchiveCourseButton
          courseId={course.id}
          code={course.code}
          archived={course.archived}
          openClasses={counts.open}
        />
      </div>
    </li>
  );
}
