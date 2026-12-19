/**
 * [VI] Màn hình "Giáo viên" cho Chủ TT và Giáo vụ (3C, G2-02): tìm không dấu theo họ tên, lọc trạng thái (kèm số GV),
 *      chuyên môn, số bằng cấp, tình trạng hợp đồng (nhắc khi sắp hết hạn). Chỉ Chủ TT có cột "Lương": Giáo vụ không
 *      nhận dữ liệu lương từ máy chủ, không chỉ bị ẩn trên giao diện. Có mục "Tài khoản GV chưa có hồ sơ" để tạo bù.
 *      Người khác vào thì 404.
 * [EN] The "Teachers" screen for owners and staff (3C, G2-02): accent-free name search, status filter (with counts),
 *      specialisation, qualification count, contract state (flagged when expiring). Only owners get the "Pay" column:
 *      staff never receive pay data from the server, it is not merely hidden. A "Teacher accounts without a profile"
 *      block lets admins add the missing profiles. Anyone else gets a 404.
 * @req 3C, 7, 10
 */
import { listTeachers, type TeacherRow } from "@ttt/domain/teachers";
import { formatCalendarDate } from "@ttt/shared";
import { Avatar, Badge, cx, FIELD_CLASS } from "@ttt/ui";
import {
  ArrowLeft,
  ChevronRight as Go,
  Presentation,
  Search,
  UserPlus,
  UserRoundPlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FilterChips, PageLink } from "@/components/list-controls";
import { requireSession } from "@/lib/session";
import {
  CONTRACT_STATE,
  formatPayRate,
  TEACHER_STATUS,
  TEACHER_STATUS_PARAM,
  TEACHERS_PAGE,
  type TeacherStatusKey,
} from "@/lib/teacher-messages";
import { AttachProfileButton } from "./attach-profile";
import { teachersDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Giáo viên" };

const STATUS_KEYS = Object.keys(TEACHER_STATUS) as TeacherStatusKey[];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** [VI] Bộ lọc đang chọn. / [EN] The active filters. */
interface Filters {
  q: string;
  status?: TeacherStatusKey;
  page: number;
}

/** [VI] Đường dẫn danh sách với bộ lọc. / [EN] List URL for filters. */
function listHref(filters: Filters, change: Partial<Filters>): string {
  const next = { ...filters, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.status) params.set("trang-thai", TEACHER_STATUS_PARAM[next.status]);
  if (next.page > 1) params.set("trang", String(next.page));
  const query = params.toString();
  return query ? `${TEACHERS_PAGE}?${query}` : TEACHERS_PAGE;
}

/**
 * [VI] Trang danh sách GV. / [EN] The teacher list page.
 * @req 3C, 10
 */
export default function TeachersPage({ searchParams }: PageProps<"/quan-tri/giao-vien">) {
  return (
    <Suspense fallback={<TeachersSkeleton />}>
      <TeachersScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, bộ lọc, danh sách. / [EN] Reads the session, filters and list.
 * @req 3C, 7
 */
async function TeachersScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/giao-vien">, "searchParams">) {
  const session = await requireSession();
  const params = await searchParams;
  const statusParam = first(params["trang-thai"]);
  const filters: Filters = {
    q: (first(params.q) ?? "").slice(0, 64),
    status: STATUS_KEYS.find((key) => TEACHER_STATUS_PARAM[key] === statusParam),
    page: Math.max(1, Number.parseInt(first(params.trang) ?? "1", 10) || 1),
  };
  const list = await listTeachers(teachersDeps(), session, {
    search: filters.q,
    status: filters.status,
    page: filters.page,
  });
  if (!list.ok) notFound();
  const filtered = Boolean(filters.q || filters.status);
  const everyone = list.countByStatus.ACTIVE + list.countByStatus.LEFT;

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
          <h1 className="font-heading text-3xl leading-tight">Giáo viên</h1>
          <p className="mt-2 max-w-prose text-muted">
            {list.showsPay
              ? "Hồ sơ, bằng cấp, hợp đồng và mức lương. Chỉ Chủ TT thấy lương."
              : "Hồ sơ, bằng cấp và tình trạng hợp đồng. Lương và file hợp đồng chỉ Chủ TT xem."}
          </p>
        </div>
        <Link
          href="/quan-tri/tai-khoan/tao-moi?vai-tro=giao-vien"
          className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-cta px-4 text-[15px] font-semibold whitespace-nowrap text-cta-fg transition-colors duration-150 hover:bg-cta-hover"
        >
          <UserPlus className="size-5" aria-hidden />
          Thêm giáo viên
        </Link>
      </div>

      {list.withoutProfile.length > 0 ? (
        <section
          aria-labelledby="orphans-title"
          className="mt-6 rounded-card border border-warning/40 bg-warning-soft p-4 sm:p-5"
        >
          <h2 id="orphans-title" className="flex items-center gap-2 font-semibold">
            <UserRoundPlus className="size-5 text-warning" aria-hidden />
            {list.withoutProfile.length} tài khoản GV chưa có hồ sơ
          </h2>
          <p className="mt-1 text-sm text-muted">
            Các tài khoản này tạo trước khi có hồ sơ GV. Tạo hồ sơ để thêm bằng cấp, hợp đồng và xếp
            lớp.
          </p>
          <ul className="mt-3 divide-y divide-line rounded-ctl border border-line bg-surface">
            {list.withoutProfile.map((account) => (
              <li key={account.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
                <Avatar name={account.displayName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{account.displayName}</p>
                  <p className="font-mono text-xs text-muted">{account.username}</p>
                </div>
                <AttachProfileButton userId={account.id} name={account.displayName} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Bộ lọc" className="mt-8 space-y-3">
        <form action={TEACHERS_PAGE} role="search" className="relative">
          {filters.status ? (
            <input type="hidden" name="trang-thai" value={TEACHER_STATUS_PARAM[filters.status]} />
          ) : null}
          <label htmlFor="teacher-search" className="sr-only">
            Tìm theo họ tên
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            id="teacher-search"
            name="q"
            type="search"
            defaultValue={filters.q}
            maxLength={64}
            placeholder="Tìm theo họ tên (gõ không dấu cũng được)"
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
            ...STATUS_KEYS.map((status) => ({
              label: TEACHER_STATUS[status].label,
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
            {filtered ? "Kết quả" : "Mọi giáo viên"}
          </h2>
          <span className="text-sm text-muted tabular-nums">{list.total} giáo viên</span>
        </div>
        {list.rows.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
              <Presentation className="size-6" aria-hidden />
            </span>
            <p className="mt-3 font-semibold">
              {filtered ? "Không có giáo viên nào khớp." : "Chưa có giáo viên nào."}
            </p>
            {filtered ? (
              <Link
                href={TEACHERS_PAGE}
                className="mt-2 inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
              >
                Bỏ bộ lọc
              </Link>
            ) : (
              <p className="mt-1 max-w-sm text-sm text-muted">
                Bấm “Thêm giáo viên” để tạo tài khoản và hồ sơ đầu tiên.
              </p>
            )}
          </div>
        ) : (
          <TeacherTable rows={list.rows} showsPay={list.showsPay} />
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
 * [VI] Bảng GV: bảng trên máy tính, thẻ trên điện thoại; bấm cả dòng để mở hồ sơ.
 * [EN] Teachers: a table on desktop, cards on phones; the whole row opens the profile.
 * @req 3C, 10
 */
function TeacherTable({ rows, showsPay }: { rows: TeacherRow[]; showsPay: boolean }) {
  return (
    <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <table className="w-full text-left text-sm">
        <thead className="hidden bg-surface-2 text-xs font-semibold tracking-wide text-muted uppercase md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3">
              Giáo viên
            </th>
            <th scope="col" className="px-4 py-3">
              Hợp đồng
            </th>
            {showsPay ? (
              <th scope="col" className="px-4 py-3">
                Lương
              </th>
            ) : null}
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
            <TeacherRowView key={row.id} row={row} showsPay={showsPay} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** [VI] Ô tình trạng hợp đồng. / [EN] Contract state cell. */
function ContractCell({ contract }: { contract: TeacherRow["contract"] }) {
  if (!contract) return <Badge tone="warning">Chưa có hợp đồng</Badge>;
  const state = CONTRACT_STATE[contract.state];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone={state.tone}>{state.label}</Badge>
      {contract.endsOn && contract.state !== "upcoming" ? (
        <span className="text-xs text-muted tabular-nums">
          {contract.state === "expired" ? "từ" : "đến"} {formatCalendarDate(contract.endsOn)}
        </span>
      ) : null}
    </span>
  );
}

/**
 * [VI] Một dòng GV. / [EN] One teacher row.
 */
function TeacherRowView({ row, showsPay }: { row: TeacherRow; showsPay: boolean }) {
  const status = TEACHER_STATUS[row.status];
  const pay = row.payRate ? formatPayRate(row.payRate) : "Chưa đặt";
  return (
    <tr className="relative grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 transition-colors duration-150 hover:bg-surface-2 md:table-row md:p-0">
      <td className="row-span-3 self-start md:hidden">
        <Avatar name={row.fullName} />
      </td>
      <td className="min-w-0 md:px-4 md:py-3">
        <div className="flex items-center gap-3">
          <span className="hidden md:inline-flex">
            <Avatar name={row.fullName} size="sm" />
          </span>
          <div className="min-w-0">
            <Link
              href={`${TEACHERS_PAGE}/${row.id}`}
              className="font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-ctl focus-visible:after:outline-2 focus-visible:after:outline-brand"
            >
              {row.fullName}
            </Link>
            <span className="block truncate text-xs text-muted">
              {row.specialization ?? "Chưa ghi chuyên môn"}
              {" · "}
              {row.qualificationCount} bằng cấp
            </span>
          </div>
        </div>
      </td>
      <td className="col-start-2 md:px-4 md:py-3">
        <ContractCell contract={row.contract} />
      </td>
      {showsPay ? (
        <td className="col-start-2 text-sm tabular-nums md:px-4 md:py-3">
          <span className="text-muted md:hidden">Lương: </span>
          <span className={row.payRate ? "font-semibold" : "text-muted"}>{pay}</span>
        </td>
      ) : null}
      <td className="col-start-3 row-span-3 row-start-1 self-start md:table-cell md:px-4 md:py-3">
        <Badge tone={status.tone}>{status.label}</Badge>
      </td>
      <td className="hidden text-right text-muted md:table-cell md:px-4 md:py-3">
        <Go className="ml-auto size-4" aria-hidden />
      </td>
    </tr>
  );
}

/** [VI] Khung chờ. / [EN] Placeholder. */
function TeachersSkeleton() {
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
