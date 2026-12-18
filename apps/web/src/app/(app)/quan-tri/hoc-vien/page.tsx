/**
 * [VI] Màn hình "Học viên" cho Chủ TT và Giáo vụ (3B, G2-01): tìm không dấu theo họ tên hoặc mã HV, lọc theo trạng thái
 *      (kèm số HV mỗi trạng thái) và trình độ, 25 HV mỗi trang. Danh sách không có SĐT, email hay phụ huynh: muốn xem
 *      phải mở hồ sơ và bấm "Xem liên lạc" (có ghi nhật ký, mục 3M). Lối tắt tới "Thêm HV" và hàng chờ đồng ý phụ huynh.
 *      Người khác vào thì 404.
 * [EN] The "Students" screen for owners and staff (3B, G2-01): accent-free search by name or code, filters by status
 *      (with a count per status) and level, 25 per page. The list has no phone, email or guardians: those need the
 *      profile and its "Show contacts" button (audited, section 3M). Shortcuts to "Add student" and the parental
 *      consent queue. Anyone else gets a 404.
 * @req 3B, 3M, 10
 */
import { listStudents, studentsRuntime, type StudentRow } from "@ttt/domain/students";
import { Avatar, Badge, cx, FIELD_CLASS } from "@ttt/ui";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronRight as Go,
  FileSignature,
  GraduationCap,
  Search,
  UserPlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { STATUS_BADGE } from "@/lib/account-messages";
import { requireSession } from "@/lib/session";
import {
  LEVEL_KEYS,
  LEVEL_LABEL,
  STUDENT_STATUS,
  STUDENT_STATUS_KEYS,
  STUDENT_STATUS_PARAM,
  STUDENTS_PAGE,
  type LevelKey,
  type StudentStatusKey,
} from "@/lib/student-messages";

export const metadata: Metadata = { title: "Học viên" };

const LEVEL_PARAM: Record<LevelKey, string> = {
  HSK1: "hsk1",
  HSK2: "hsk2",
  HSK3: "hsk3",
  HSK4: "hsk4",
  HSK5: "hsk5",
  HSK6: "hsk6",
  CONVERSATION: "giao-tiep",
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const fromParam = <K extends string>(map: Record<K, string>, value: string | undefined) =>
  (Object.keys(map) as K[]).find((key) => map[key] === value);

/** [VI] Bộ lọc đang chọn. / [EN] The active filters. */
interface Filters {
  q: string;
  status?: StudentStatusKey;
  level?: LevelKey;
  page: number;
}

/**
 * [VI] Đường dẫn danh sách với bộ lọc (về trang 1 khi đổi lọc). / [EN] List URL for filters (page resets on change).
 */
function listHref(filters: Filters, change: Partial<Filters>): string {
  const next = { ...filters, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.status) params.set("trang-thai", STUDENT_STATUS_PARAM[next.status]);
  if (next.level) params.set("trinh-do", LEVEL_PARAM[next.level]);
  if (next.page > 1) params.set("trang", String(next.page));
  const query = params.toString();
  return query ? `${STUDENTS_PAGE}?${query}` : STUDENTS_PAGE;
}

/**
 * [VI] Trang danh sách HV. / [EN] The student list page.
 * @req 3B, 10
 */
export default function StudentsPage({ searchParams }: PageProps<"/quan-tri/hoc-vien">) {
  return (
    <Suspense fallback={<StudentsSkeleton />}>
      <StudentsScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, bộ lọc, danh sách. / [EN] Reads the session, filters and list.
 * @req 3B, 7
 */
async function StudentsScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/hoc-vien">, "searchParams">) {
  const session = await requireSession();
  const params = await searchParams;
  const filters: Filters = {
    q: (first(params.q) ?? "").slice(0, 64),
    status: fromParam(STUDENT_STATUS_PARAM, first(params["trang-thai"])),
    level: fromParam(LEVEL_PARAM, first(params["trinh-do"])),
    page: Math.max(1, Number.parseInt(first(params.trang) ?? "1", 10) || 1),
  };
  const list = await listStudents(await studentsRuntime(), session, {
    search: filters.q,
    status: filters.status,
    level: filters.level,
    page: filters.page,
  });
  if (!list.ok) notFound();
  const filtered = Boolean(filters.q || filters.status || filters.level);
  const everyone = STUDENT_STATUS_KEYS.reduce((sum, key) => sum + list.countByStatus[key], 0);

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
          <h1 className="font-heading text-3xl leading-tight">Học viên</h1>
          <p className="mt-2 max-w-prose text-muted">
            Hồ sơ, trình độ và trạng thái học. Liên lạc của HV chỉ hiện khi bạn bấm xem trong hồ sơ.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/quan-tri/dong-y-phu-huynh"
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-line bg-surface px-4 text-[15px] font-semibold hover:bg-surface-2"
          >
            <FileSignature className="size-5" aria-hidden />
            Đồng ý phụ huynh
          </Link>
          <Link
            href="/quan-tri/tai-khoan/tao-moi"
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-primary px-4 text-[15px] font-semibold text-primary-fg transition-opacity duration-150 hover:opacity-90"
          >
            <UserPlus className="size-5" aria-hidden />
            Thêm học viên
          </Link>
        </div>
      </div>

      <section aria-label="Bộ lọc" className="mt-8 space-y-3">
        <form action={STUDENTS_PAGE} role="search" className="relative">
          {filters.status ? (
            <input type="hidden" name="trang-thai" value={STUDENT_STATUS_PARAM[filters.status]} />
          ) : null}
          {filters.level ? (
            <input type="hidden" name="trinh-do" value={LEVEL_PARAM[filters.level]} />
          ) : null}
          <label htmlFor="student-search" className="sr-only">
            Tìm theo họ tên hoặc mã HV
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            id="student-search"
            name="q"
            type="search"
            defaultValue={filters.q}
            maxLength={64}
            placeholder="Tìm theo họ tên (gõ không dấu cũng được) hoặc mã HV"
            autoComplete="off"
            className={cx(FIELD_CLASS, "pl-11")}
          />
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
            ...STUDENT_STATUS_KEYS.map((status) => ({
              label: STUDENT_STATUS[status].label,
              count: list.countByStatus[status],
              href: listHref(filters, { status }),
              active: filters.status === status,
            })),
          ]}
        />
        <FilterChips
          label="Trình độ"
          options={[
            {
              label: "Mọi trình độ",
              href: listHref(filters, { level: undefined }),
              active: !filters.level,
            },
            ...LEVEL_KEYS.map((level) => ({
              label: LEVEL_LABEL[level],
              href: listHref(filters, { level }),
              active: filters.level === level,
            })),
          ]}
        />
      </section>

      <section aria-labelledby="list-title" className="mt-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="list-title" className="font-heading text-xl">
            {filtered ? "Kết quả" : "Mọi học viên"}
          </h2>
          <span className="text-sm text-muted tabular-nums">{list.total} học viên</span>
        </div>

        {list.rows.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
              <GraduationCap className="size-6" aria-hidden />
            </span>
            <p className="mt-3 font-semibold">
              {filtered ? "Không có học viên nào khớp." : "Chưa có học viên nào."}
            </p>
            {filtered ? (
              <Link
                href={STUDENTS_PAGE}
                className="mt-2 inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                Bỏ bộ lọc
              </Link>
            ) : (
              <p className="mt-1 max-w-sm text-sm text-muted">
                Tạo tài khoản học viên để có hồ sơ đầu tiên.
              </p>
            )}
          </div>
        ) : (
          <StudentTable rows={list.rows} />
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
 * [VI] Một hàng nút lọc, cuộn ngang trên điện thoại. / [EN] A row of filter chips, scrolling on phones.
 */
function FilterChips({
  label,
  options,
}: {
  label: string;
  options: { label: string; href: string; active: boolean; count?: number }[];
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="hidden w-20 shrink-0 pt-2.5 text-sm text-muted sm:block">{label}</span>
      <ul
        aria-label={label}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        {options.map((option) => (
          <li key={option.href} className="shrink-0">
            <Link
              href={option.href}
              aria-current={option.active ? "page" : undefined}
              className={cx(
                "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors duration-150",
                option.active
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-line bg-surface text-ink hover:bg-surface-2",
              )}
            >
              {option.label}
              {option.count !== undefined ? (
                <span
                  className={cx(
                    "tabular-nums",
                    option.active ? "text-primary-fg/80" : "text-muted",
                  )}
                >
                  {option.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * [VI] Nút trang trước/sau. / [EN] Previous/next page link.
 */
function PageLink({
  href,
  disabled,
  direction,
}: {
  href: string;
  disabled: boolean;
  direction: "prev" | "next";
}) {
  const content =
    direction === "prev" ? (
      <>
        <ChevronLeft className="size-4" aria-hidden />
        Trang trước
      </>
    ) : (
      <>
        Trang sau
        <ChevronRight className="size-4" aria-hidden />
      </>
    );
  const className =
    "inline-flex min-h-11 items-center gap-1 rounded-ctl border border-line bg-surface px-3 font-semibold";
  return disabled ? (
    <span aria-disabled className={cx(className, "text-muted opacity-50")}>
      {content}
    </span>
  ) : (
    <Link href={href} className={cx(className, "hover:bg-surface-2")}>
      {content}
    </Link>
  );
}

/**
 * [VI] Bảng HV: bảng trên máy tính, thẻ trên điện thoại; bấm cả dòng để mở hồ sơ.
 * [EN] Students: a table on desktop, cards on phones; the whole row opens the profile.
 * @req 3B, 10
 */
function StudentTable({ rows }: { rows: StudentRow[] }) {
  return (
    <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <table className="w-full text-left text-sm">
        <thead className="hidden bg-surface-2 text-xs font-semibold tracking-wide text-muted uppercase md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3">
              Học viên
            </th>
            <th scope="col" className="px-4 py-3">
              Tuổi
            </th>
            <th scope="col" className="px-4 py-3">
              Trình độ
            </th>
            <th scope="col" className="px-4 py-3">
              Trạng thái
            </th>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">Mở hồ sơ</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <StudentRowView key={row.id} row={row} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * [VI] Một dòng HV. Tài khoản không ở trạng thái "hoạt động" thì có thêm huy hiệu nhắc.
 * [EN] One student row. An account that is not "active" gets an extra reminder badge.
 */
function StudentRowView({ row }: { row: StudentRow }) {
  const status = STUDENT_STATUS[row.status];
  const accountBadge =
    row.account && row.account.status !== "ACTIVE" && row.account.status !== "DEACTIVATED"
      ? STATUS_BADGE[row.account.status as keyof typeof STATUS_BADGE]
      : undefined;
  return (
    <tr className="relative grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors duration-150 hover:bg-surface-2 md:table-row md:p-0">
      <td className="row-span-2 md:hidden">
        <Avatar name={row.fullName} />
      </td>
      <td className="min-w-0 md:px-4 md:py-3">
        <div className="flex items-center gap-3">
          <span className="hidden md:inline-flex">
            <Avatar name={row.fullName} size="sm" />
          </span>
          <div className="min-w-0">
            <Link
              href={`${STUDENTS_PAGE}/${row.id}`}
              className="font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-ctl focus-visible:after:outline-2 focus-visible:after:outline-brand"
            >
              {row.fullName}
            </Link>
            <span className="block font-mono text-xs text-muted">{row.code}</span>
          </div>
        </div>
      </td>
      <td className="col-start-2 text-xs text-muted md:px-4 md:py-3 md:text-sm md:text-ink tabular-nums">
        <span>{row.age} tuổi</span>
        <span className="md:hidden">
          {" · "}
          {row.level ? LEVEL_LABEL[row.level] : "Chưa xếp trình độ"}
        </span>
      </td>
      <td className="hidden md:table-cell md:px-4 md:py-3">
        {row.level ? LEVEL_LABEL[row.level] : <span className="text-muted">Chưa xếp</span>}
      </td>
      <td className="col-start-3 row-span-2 row-start-1 flex flex-col items-end gap-1 md:table-cell md:px-4 md:py-3">
        <div className="flex flex-col items-end gap-1 md:flex-row md:flex-wrap md:items-center md:gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          {accountBadge ? (
            <Badge tone={accountBadge.tone === "muted" ? "neutral" : accountBadge.tone}>
              {accountBadge.label}
            </Badge>
          ) : null}
        </div>
      </td>
      <td className="hidden text-right text-muted md:table-cell md:px-4 md:py-3">
        <Go className="ml-auto size-4" aria-hidden />
      </td>
    </tr>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function StudentsSkeleton() {
  return (
    <div aria-hidden>
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
        <div className="skeleton h-4 w-24 rounded" />
        <div className="skeleton h-9 w-48 rounded" />
        <div className="skeleton h-12 w-full rounded-ctl" />
        <div className="skeleton h-10 w-full max-w-xl rounded-full" />
        <div className="skeleton mt-6 h-96 rounded-card" />
      </div>
    </div>
  );
}
