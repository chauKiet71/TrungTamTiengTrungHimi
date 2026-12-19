/**
 * [VI] Màn hình "Lớp học" cho Chủ TT và Giáo vụ (3D, Q, G2-03): lọc trạng thái (kèm số lớp), lọc khóa học, tìm tên lớp
 *      không dấu. Mỗi lớp hiện khóa, lịch học, GV phụ trách, thước sĩ số (vạch tối thiểu) và ngày bắt đầu. Nút "Tạo lớp"
 *      và lối sang "Khóa học". Người khác vào thì 404.
 * [EN] The "Classes" screen for owners and staff (3D, Q, G2-03): status filter (with counts), course filter,
 *      accent-free class name search. Each class shows its course, schedule, teacher, seat meter (minimum marker) and
 *      start date. A "Create class" button and a link to "Courses". Anyone else gets a 404.
 * @req 3D, Q, 10
 */
import { classesRuntime, listClasses, type ClassRow } from "@ttt/domain/classes";
import { formatCalendarDate } from "@ttt/shared";
import { cx, FIELD_CLASS } from "@ttt/ui";
import {
  ArrowLeft,
  BookMarked,
  ChevronRight as Go,
  Plus,
  School,
  Search,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AutoSubmitSelect } from "@/components/class/auto-submit-select";
import { ClassStatusBadge, ScheduleLine, SeatMeter } from "@/components/class/class-bits";
import { FilterChips, PageLink } from "@/components/list-controls";
import {
  CLASS_MODE,
  CLASS_STATUS,
  CLASS_STATUS_PARAM,
  CLASSES_PAGE,
  COURSES_PAGE,
  type ClassStatusKey,
} from "@/lib/class-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Lớp học" };

const STATUS_KEYS = Object.keys(CLASS_STATUS) as ClassStatusKey[];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** [VI] Bộ lọc đang chọn. / [EN] The active filters. */
interface Filters {
  q: string;
  status?: ClassStatusKey;
  courseId?: string;
  page: number;
}

/** [VI] Đường dẫn danh sách với bộ lọc. / [EN] List URL for filters. */
function listHref(filters: Filters, change: Partial<Filters>): string {
  const next = { ...filters, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.status) params.set("trang-thai", CLASS_STATUS_PARAM[next.status]);
  if (next.courseId) params.set("khoa", next.courseId);
  if (next.page > 1) params.set("trang", String(next.page));
  const query = params.toString();
  return query ? `${CLASSES_PAGE}?${query}` : CLASSES_PAGE;
}

/**
 * [VI] Trang danh sách lớp. / [EN] The class list page.
 * @req 3D
 */
export default function ClassesPage({ searchParams }: PageProps<"/quan-tri/lop-hoc">) {
  return (
    <Suspense fallback={<ClassesSkeleton />}>
      <ClassesScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, bộ lọc, danh sách. / [EN] Reads the session, filters and list.
 * @req 3D, 7
 */
async function ClassesScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/lop-hoc">, "searchParams">) {
  const session = await requireSession();
  const params = await searchParams;
  const statusParam = first(params["trang-thai"]);
  const filters: Filters = {
    q: (first(params.q) ?? "").slice(0, 64),
    status: STATUS_KEYS.find((key) => CLASS_STATUS_PARAM[key] === statusParam),
    courseId: first(params.khoa) || undefined,
    page: Math.max(1, Number.parseInt(first(params.trang) ?? "1", 10) || 1),
  };
  const list = await listClasses(classesRuntime(), session, {
    search: filters.q,
    status: filters.status,
    courseId: filters.courseId,
    page: filters.page,
  });
  if (!list.ok) notFound();
  const filtered = Boolean(filters.q || filters.status || filters.courseId);
  const everyone = STATUS_KEYS.reduce((sum, key) => sum + list.countByStatus[key], 0);
  const noCourse = list.courses.length === 0;

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Trang chủ
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Lớp học</h1>
          <p className="mt-2 max-w-prose text-muted">
            Tạo lớp, xếp GV và HV. Lớp đủ sĩ số tối thiểu và có GV thì mở lớp để bắt đầu học.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={COURSES_PAGE}
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-line bg-surface px-4 text-[15px] font-semibold transition-colors duration-150 hover:bg-surface-2"
          >
            <BookMarked className="size-5" aria-hidden />
            Khóa học
          </Link>
          <Link
            href={noCourse ? COURSES_PAGE : `${CLASSES_PAGE}/tao-moi`}
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-cta px-4 text-[15px] font-semibold whitespace-nowrap text-cta-fg transition-colors duration-150 hover:bg-cta-hover"
          >
            <Plus className="size-5" aria-hidden />
            Tạo lớp
          </Link>
        </div>
      </div>

      {noCourse ? (
        <p className="mt-6 rounded-card border border-info/40 bg-info-soft px-4 py-3 text-[15px]">
          Chưa có khóa học nào. Thêm khóa học (ví dụ “HSK 3 – 30 buổi”) trước, rồi tạo lớp theo khóa
          đó.
        </p>
      ) : null}

      <section aria-label="Bộ lọc" className="mt-8 space-y-3">
        <form
          action={CLASSES_PAGE}
          role="search"
          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]"
        >
          {filters.status ? (
            <input type="hidden" name="trang-thai" value={CLASS_STATUS_PARAM[filters.status]} />
          ) : null}
          <div className="relative">
            <label htmlFor="class-search" className="sr-only">
              Tìm theo tên lớp
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              id="class-search"
              name="q"
              type="search"
              defaultValue={filters.q}
              maxLength={64}
              placeholder="Tìm theo tên lớp (gõ không dấu cũng được)"
              autoComplete="off"
              className={cx(FIELD_CLASS, "pl-11")}
            />
          </div>
          <div>
            <label htmlFor="class-course" className="sr-only">
              Lọc theo khóa học
            </label>
            <AutoSubmitSelect id="class-course" name="khoa" defaultValue={filters.courseId ?? ""}>
              <option value="">Mọi khóa học</option>
              {list.courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.name}
                </option>
              ))}
            </AutoSubmitSelect>
          </div>
        </form>
        <FilterChips
          label="Trạng thái"
          options={[
            {
              label: "Tất cả",
              count: everyone,
              href: listHref(filters, { status: undefined }),
              active: !filters.status,
            },
            ...STATUS_KEYS.map((status) => ({
              label: CLASS_STATUS[status].label,
              count: list.countByStatus[status],
              href: listHref(filters, { status }),
              active: filters.status === status,
            })),
          ]}
        />
      </section>

      <section aria-labelledby="list-title" className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="list-title" className="font-heading text-xl">
            {filtered ? "Kết quả" : "Mọi lớp"}
          </h2>
          <span className="text-sm text-muted tabular-nums">{list.total} lớp</span>
        </div>
        {list.rows.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
              <School className="size-6" aria-hidden />
            </span>
            <p className="mt-3 font-semibold">
              {filtered ? "Không có lớp nào khớp." : "Chưa có lớp nào."}
            </p>
            {filtered ? (
              <Link
                href={CLASSES_PAGE}
                className="mt-2 inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                Bỏ bộ lọc
              </Link>
            ) : (
              <p className="mt-1 max-w-sm text-sm text-muted">
                Bấm “Tạo lớp” để mở lớp tuyển sinh đầu tiên.
              </p>
            )}
          </div>
        ) : (
          <ul className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
            {list.rows.map((row) => (
              <ClassListItem key={row.id} row={row} />
            ))}
          </ul>
        )}
        {list.pageCount > 1 ? (
          <nav
            aria-label="Phân trang"
            className="mt-4 flex items-center justify-between gap-3 text-sm"
          >
            <PageLink
              href={listHref(filters, { page: list.page - 1 })}
              disabled={list.page <= 1}
              direction="prev"
            />
            <span className="text-muted tabular-nums">
              Trang {list.page}/{list.pageCount}
            </span>
            <PageLink
              href={listHref(filters, { page: list.page + 1 })}
              disabled={list.page >= list.pageCount}
              direction="next"
            />
          </nav>
        ) : null}
      </section>
    </div>
  );
}

/**
 * [VI] Một lớp trong danh sách; bấm cả dòng để mở lớp. / [EN] One class row; the whole row opens the class.
 * @req 3D
 */
function ClassListItem({ row }: { row: ClassRow }) {
  return (
    <li className="relative border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-surface-2">
      <div className="grid gap-x-5 gap-y-2 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-center sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`${CLASSES_PAGE}/${row.id}`}
              className="font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-ctl focus-visible:after:outline-2 focus-visible:after:outline-brand"
            >
              {row.name}
            </Link>
            <span className="sm:hidden">
              <ClassStatusBadge status={row.status} />
            </span>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted">
            {row.course ? `${row.course.code} · ${row.course.name}` : "Chưa rõ khóa học"}
            {" · "}
            {row.mode === "ONLINE" ? CLASS_MODE.ONLINE : (row.room ?? CLASS_MODE.OFFLINE)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <ScheduleLine slots={row.slots} />
            <span className="inline-flex items-center gap-1.5">
              <UserRound className="size-4 shrink-0 text-muted" aria-hidden />
              {row.teacher ? (
                row.teacher.fullName
              ) : (
                <span className="font-medium text-warning">Chưa có GV</span>
              )}
            </span>
            <span className="text-muted tabular-nums">Từ {formatCalendarDate(row.startsOn)}</span>
          </div>
        </div>
        <SeatMeter
          enrolled={row.enrolledCount}
          min={row.minStudents}
          max={row.maxStudents}
          compact
        />
        <div className="hidden items-center gap-3 sm:flex">
          <ClassStatusBadge status={row.status} />
          <Go className="size-4 text-muted" aria-hidden />
        </div>
      </div>
    </li>
  );
}

/** [VI] Khung chờ. / [EN] Placeholder. */
function ClassesSkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
      <div className="skeleton h-4 w-24 rounded" />
      <div className="skeleton h-9 w-48 rounded" />
      <div className="skeleton h-12 w-full rounded-ctl" />
      <div className="skeleton h-10 w-full max-w-md rounded-full" />
      <div className="skeleton mt-6 h-80 rounded-card" />
    </div>
  );
}
