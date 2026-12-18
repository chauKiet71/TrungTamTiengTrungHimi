/**
 * [VI] Màn hình "Tài khoản" cho Chủ TT và Giáo vụ (3A, G1-11): tìm theo tên hoặc tên đăng nhập, lọc theo vai trò và
 *      trạng thái, 25 dòng mỗi trang, nút "Tạo tài khoản". Mỗi dòng có trạng thái (kể cả đang tạm khóa vì sai mật khẩu),
 *      2FA, lần đăng nhập gần nhất và nút thao tác. Giáo vụ chỉ thao tác được trên tài khoản GV và HV (chốt 17/12/2026).
 *      Chủ TT thấy cảnh báo khi một tài khoản Chủ TT/Giáo vụ đang bị khóa do sai mật khẩu. Người khác vào thì 404.
 * [EN] The "Accounts" screen for owners and staff (3A, G1-11): search by name or username, filter by role and status,
 *      25 rows per page, a "Create account" button. Each row shows the status (including a wrong-password lock), 2FA,
 *      the last sign-in and an actions button. Staff can act only on teacher and student accounts (decided 17/12/2026).
 *      Owners see a warning when an owner/staff account is locked by wrong passwords. Anyone else gets a 404.
 * @req 3A, 7, 10
 */
import { ROLE_LABEL_VI } from "@ttt/shared";
import {
  accountsRuntime,
  listAccountsForAdmin,
  lockedAdminAccounts,
  type AccountRow,
} from "@ttt/domain/accounts";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { IdleGuard } from "@/components/idle-guard";
import { LockedAdminsBanner } from "@/components/locked-admins-banner";
import { FIELD_CLASS, cx } from "@/components/ui";
import { STATUS_BADGE, minutesLeft, type RoleKey, type StatusKey } from "@/lib/account-messages";
import { requireSession } from "@/lib/session";
import { AccountActionsMenu } from "./account-actions-menu";

export const metadata: Metadata = { title: "Tài khoản" };

const PAGE = "/quan-tri/tai-khoan";

// [VI] Tham số URL bằng tiếng Việt không dấu. / [EN] URL parameters in accent-free Vietnamese.
const ROLE_PARAM: Record<RoleKey, string> = {
  OWNER: "chu-tt",
  STAFF: "giao-vu",
  TEACHER: "giao-vien",
  STUDENT: "hoc-vien",
};
const STATUS_PARAM: Record<StatusKey, string> = {
  ACTIVE: "hoat-dong",
  PENDING_CONSENT: "cho-dong-y",
  LOCKED: "dang-khoa",
  DEACTIVATED: "ngung",
};
const ROLES = Object.keys(ROLE_PARAM) as RoleKey[];
const STATUSES = Object.keys(STATUS_PARAM) as StatusKey[];

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const fromParam = <K extends string>(map: Record<K, string>, value: string | undefined) =>
  (Object.keys(map) as K[]).find((key) => map[key] === value);

const VN_DATE_TIME = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const BADGE_TONE = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  muted: "bg-surface-2 text-muted",
} as const;

/** [VI] Bộ lọc đang chọn. / [EN] The active filters. */
interface Filters {
  q: string;
  role?: RoleKey;
  status?: StatusKey;
  page: number;
}

/**
 * [VI] Đường dẫn danh sách với bộ lọc (bỏ trang khi đổi lọc). / [EN] List URL for filters (page resets on filter change).
 */
function listHref(filters: Filters, change: Partial<Filters>): string {
  const next = { ...filters, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.role) params.set("vai-tro", ROLE_PARAM[next.role]);
  if (next.status) params.set("trang-thai", STATUS_PARAM[next.status]);
  if (next.page > 1) params.set("trang", String(next.page));
  const query = params.toString();
  return query ? `${PAGE}?${query}` : PAGE;
}

/**
 * [VI] Trang tài khoản. / [EN] The accounts page.
 * @req 3A, 10
 */
export default function AccountsPage({ searchParams }: PageProps<"/quan-tri/tai-khoan">) {
  return (
    <Suspense fallback={<AccountsSkeleton />}>
      <AccountsScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, bộ lọc, danh sách. / [EN] Reads the session, filters and the list.
 * @req 3A, 7
 */
async function AccountsScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/tai-khoan">, "searchParams">) {
  const session = await requireSession();
  const params = await searchParams;
  const filters: Filters = {
    q: (first(params.q) ?? "").slice(0, 64),
    role: fromParam(ROLE_PARAM, first(params["vai-tro"])),
    status: fromParam(STATUS_PARAM, first(params["trang-thai"])),
    page: Math.max(1, Number.parseInt(first(params.trang) ?? "1", 10) || 1),
  };
  const deps = await accountsRuntime();
  const list = await listAccountsForAdmin(deps, session, {
    search: filters.q,
    role: filters.role,
    status: filters.status,
    page: filters.page,
  });
  if (!list.ok) notFound();
  const lockedAdmins = await lockedAdminAccounts(deps, session);
  const filtered = Boolean(filters.q || filters.role || filters.status);

  return (
    <div className="min-h-dvh">
      <AppHeader displayName={session.user.displayName} />

      <main className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Trang chủ
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl leading-tight">Tài khoản</h1>
            <p className="mt-2 max-w-prose text-muted">
              Tạo tài khoản, khóa khi cần, đặt lại mật khẩu cho người quên.
            </p>
          </div>
          <Link
            href={`${PAGE}/tao-moi`}
            className="inline-flex min-h-11 items-center gap-2 rounded-ctl bg-primary px-4 text-[15px] font-semibold text-primary-fg transition-opacity duration-150 hover:opacity-90"
          >
            <UserPlus className="size-5" aria-hidden />
            Tạo tài khoản
          </Link>
        </div>

        {lockedAdmins.length > 0 ? <LockedAdminsBanner admins={lockedAdmins} /> : null}

        <section aria-label="Bộ lọc" className="mt-8 space-y-3">
          <form action={PAGE} role="search" className="relative">
            {filters.role ? (
              <input type="hidden" name="vai-tro" value={ROLE_PARAM[filters.role]} />
            ) : null}
            {filters.status ? (
              <input type="hidden" name="trang-thai" value={STATUS_PARAM[filters.status]} />
            ) : null}
            <label htmlFor="account-search" className="sr-only">
              Tìm theo họ tên hoặc tên đăng nhập
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              id="account-search"
              name="q"
              type="search"
              defaultValue={filters.q}
              maxLength={64}
              placeholder="Tìm theo họ tên hoặc tên đăng nhập"
              autoComplete="off"
              className={cx(FIELD_CLASS, "pl-11")}
            />
          </form>
          <FilterChips
            label="Vai trò"
            options={[
              {
                label: "Tất cả",
                href: listHref(filters, { role: undefined }),
                active: !filters.role,
              },
              ...ROLES.map((role) => ({
                label: ROLE_LABEL_VI[role],
                href: listHref(filters, { role }),
                active: filters.role === role,
              })),
            ]}
          />
          <FilterChips
            label="Trạng thái"
            options={[
              {
                label: "Mọi trạng thái",
                href: listHref(filters, { status: undefined }),
                active: !filters.status,
              },
              ...STATUSES.map((status) => ({
                label: STATUS_BADGE[status].label,
                href: listHref(filters, { status }),
                active: filters.status === status,
              })),
            ]}
          />
        </section>

        <section aria-labelledby="list-title" className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="list-title" className="font-heading text-xl">
              {filtered ? "Kết quả" : "Mọi tài khoản"}
            </h2>
            <span className="text-sm text-muted tabular-nums">{list.total} tài khoản</span>
          </div>

          {list.rows.length === 0 ? (
            <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
                <Users className="size-6" aria-hidden />
              </span>
              <p className="mt-3 font-semibold">
                {filtered ? "Không có tài khoản nào khớp." : "Chưa có tài khoản nào."}
              </p>
              {filtered ? (
                <Link
                  href={PAGE}
                  className="mt-2 inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
                >
                  Bỏ bộ lọc
                </Link>
              ) : null}
            </div>
          ) : (
            <AccountTable rows={list.rows} />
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
      </main>

      <IdleGuard idleTimeoutSeconds={session.idleTimeoutSeconds} />
    </div>
  );
}

/**
 * [VI] Một hàng nút lọc dạng thẻ, cuộn ngang trên điện thoại. / [EN] A row of filter chips, scrolling on phones.
 */
function FilterChips({
  label,
  options,
}: {
  label: string;
  options: { label: string; href: string; active: boolean }[];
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
                "inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors duration-150",
                option.active
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-line bg-surface text-ink hover:bg-surface-2",
              )}
            >
              {option.label}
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
 * [VI] Bảng tài khoản: bảng trên máy tính, thẻ trên điện thoại. / [EN] Accounts: a table on desktop, cards on phones.
 * @req 3A, 10
 */
function AccountTable({ rows }: { rows: AccountRow[] }) {
  return (
    <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <table className="w-full text-left text-sm">
        <thead className="hidden bg-surface-2 text-xs font-semibold tracking-wide text-muted uppercase md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3">
              Người dùng
            </th>
            <th scope="col" className="px-4 py-3">
              Vai trò
            </th>
            <th scope="col" className="px-4 py-3">
              Trạng thái
            </th>
            <th scope="col" className="px-4 py-3">
              Đăng nhập gần nhất
            </th>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <AccountRowView key={row.id} row={row} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * [VI] Một dòng tài khoản. / [EN] One account row.
 */
function AccountRowView({ row }: { row: AccountRow }) {
  const badge = STATUS_BADGE[row.status];
  const admin = row.roles.some((role) => role === "OWNER" || role === "STAFF");
  return (
    <tr className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 px-4 py-3 md:table-row md:p-0">
      <td className="min-w-0 md:px-4 md:py-3">
        <span className="font-semibold">{row.displayName}</span>
        {row.isSelf ? (
          <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">
            Bạn
          </span>
        ) : null}
        <span className="block truncate font-mono text-xs text-muted">{row.username}</span>
      </td>
      <td className="col-start-1 text-muted md:px-4 md:py-3 md:text-ink">
        {row.roles.map((role) => ROLE_LABEL_VI[role]).join(", ")}
        {admin ? (
          <span
            className={cx(
              "ml-2 inline-flex items-center gap-1 text-xs whitespace-nowrap",
              row.twoFactorEnabled ? "text-success" : "text-warning",
            )}
          >
            <ShieldCheck className="size-3.5" aria-hidden />
            {row.twoFactorEnabled ? "2FA" : "Chưa bật 2FA"}
          </span>
        ) : null}
      </td>
      <td className="col-start-1 md:px-4 md:py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cx(
              "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
              BADGE_TONE[badge.tone],
            )}
          >
            {badge.label}
          </span>
          {row.signInLockedSeconds ? (
            <span className="inline-flex rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-warning">
              Sai mật khẩu, khóa {minutesLeft(row.signInLockedSeconds)}
            </span>
          ) : null}
          {row.mustChangePassword && row.status === "ACTIVE" ? (
            <span className="text-xs whitespace-nowrap text-muted">Chưa đổi mật khẩu tạm</span>
          ) : null}
        </div>
        {row.status === "LOCKED" && row.lockReason ? (
          <p className="mt-1 max-w-xs text-xs text-muted">Lý do: {row.lockReason}</p>
        ) : null}
      </td>
      <td className="col-start-1 text-xs text-muted tabular-nums md:px-4 md:py-3 md:text-sm md:whitespace-nowrap">
        <span className="md:hidden">Đăng nhập: </span>
        {row.lastLoginAt ? VN_DATE_TIME.format(row.lastLoginAt) : "Chưa đăng nhập"}
      </td>
      <td className="col-start-2 row-span-4 row-start-1 self-center md:px-2 md:py-2 md:text-right">
        {row.isSelf ? (
          <Link
            href="/tai-khoan/bao-mat"
            className="inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
          >
            Bảo mật
          </Link>
        ) : (
          <AccountActionsMenu
            target={{
              userId: row.id,
              displayName: row.displayName,
              username: row.username,
              locked: row.status === "LOCKED",
              signInLockedSeconds: row.signInLockedSeconds,
              canManage: row.canManage,
              canResetTwoFactor: row.canResetTwoFactor,
            }}
          />
        )}
      </td>
    </tr>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function AccountsSkeleton() {
  return (
    <div className="min-h-dvh" aria-hidden>
      <div className="h-16 border-b border-line bg-surface" />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
        <div className="skeleton h-4 w-24 rounded" />
        <div className="skeleton h-9 w-56 rounded" />
        <div className="skeleton h-12 w-full rounded-ctl" />
        <div className="skeleton h-10 w-full max-w-xl rounded-full" />
        <div className="skeleton mt-6 h-96 rounded-card" />
      </div>
    </div>
  );
}
