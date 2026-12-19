/**
 * [VI] Trang "Học phí" của Chủ TT và Giáo vụ (I.2, G2-07): bốn ô số (còn phải thu, quá hạn, chờ duyệt, giao dịch ngân
 *      hàng cần xem — G2-18), nút "Lịch sử nhắc", ô tìm theo tên
 *      hoặc mã HV, các thẻ Còn nợ (hạn gần trước) · Quá hạn · Đã đóng đủ · Đã hủy · Chờ duyệt. Mỗi dòng mở trang khoản
 *      thu để thu tiền mặt, gia hạn, giảm giá. Thẻ "Chờ duyệt" có nút Duyệt/Từ chối cho Chủ TT. Người khác nhận 404.
 * [EN] The owners'/staff "Tuition" page (I.2, G2-07): four figures (owed, overdue, awaiting approval, bank
 *      transactions to review — G2-18), a "Reminder history" link, a search by
 *      student name or code, and tabs Open (nearest due first) · Overdue · Paid · Void · Approvals. Each row opens the
 *      charge to record cash, extend or discount. The approvals tab has Approve/Reject for owners. Others get a 404.
 * @req I.1, I.2, I.4, 7, 10
 */
import { bankReviewCounts, paymentsRuntime } from "@ttt/domain/payments";
import {
  approvalQueue,
  debtList,
  tuitionRuntime,
  type ApprovalView,
  type DebtRow,
} from "@ttt/domain/tuition";
import { Avatar, Badge, buttonClass, cx, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import {
  AlarmClock,
  ArrowLeft,
  Banknote,
  ChevronRight,
  History,
  Hourglass,
  Search,
  Settings,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FilterChips, PageLink } from "@/components/list-controls";
import { DecideButtons } from "@/components/tuition/charge-actions";
import { BANK_PAGE, REMINDER_HISTORY_PAGE } from "@/lib/bank-transaction-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { TUITION_SETTINGS_PAGE } from "@/lib/tuition-settings-messages";
import {
  CHARGE_STATE,
  chargeHref,
  DISCOUNT_KIND,
  dueText,
  formatVnd,
  installmentLabel,
  TUITION_DONE,
  TUITION_PAGE,
  tuitionHref,
  tuitionTabOf,
  tuitionTabParam,
  type TuitionTabId,
} from "@/lib/tuition-messages";

export const metadata: Metadata = { title: "Học phí" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang công nợ học phí. / [EN] The tuition debt page.
 * @req I.2
 */
export default function TuitionPage(props: PageProps<"/quan-tri/hoc-phi">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-48 rounded" />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="skeleton h-24 rounded-card" />
            <div className="skeleton h-24 rounded-card" />
            <div className="skeleton h-24 rounded-card" />
          </div>
          <div className="skeleton mt-6 h-96 rounded-card" />
        </div>
      }
    >
      <TuitionScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc danh sách theo thẻ (404 với người không phải admin). / [EN] Reads the list for a tab (404 for non-admins).
 * @req I.2, 7
 */
async function TuitionScreen({ searchParams }: PageProps<"/quan-tri/hoc-phi">) {
  const session = await requireSession();
  const query = await searchParams;
  const tab = tuitionTabOf(first(query.tab));
  const search = (first(query.q) ?? "").trim();
  const page = Number(first(query.trang) ?? "1") || 1;
  const deps = tuitionRuntime();
  const result = await debtList(deps, session, {
    tab: tab === "approvals" ? "open" : tab,
    search: tab === "approvals" ? "" : search,
    page,
  });
  if (!result.ok) notFound();
  const list = result.list;
  const queue = tab === "approvals" ? await approvalQueue(deps, session) : null;
  const done = TUITION_DONE[first(query.xong) ?? ""];
  const today = vnDay(new Date());
  const counts = list.counts;
  const isOwner = session.user.roles.includes("OWNER");
  // [VI] G2-18: giao dịch ngân hàng cần Giáo vụ xem. / [EN] G2-18: bank transactions staff should look at.
  const bank = await bankReviewCounts(paymentsRuntime(), session);
  const bankOpen = bank ? bank.unmatched + bank.review : 0;

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Trang chủ
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl leading-tight">Học phí</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href={REMINDER_HISTORY_PAGE}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            <History className="size-4" aria-hidden />
            Lịch sử nhắc
          </Link>
          {isOwner ? (
            <Link
              href={TUITION_SETTINGS_PAGE}
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              <Settings className="size-4" aria-hidden />
              Cài đặt học phí
            </Link>
          ) : null}
        </div>
      </div>
      <p className="mt-2 max-w-prose text-muted">
        Khoản thu tự tạo khi HV vào lớp đang học. Bấm một dòng để thu tiền mặt, gia hạn hoặc giảm
        giá. Giảm vượt mức và hủy khoản thu cần Chủ trung tâm duyệt.
      </p>

      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Figure
          icon={Wallet}
          label="Còn phải thu"
          value={formatVnd(counts.outstandingVnd)}
          note={`${String(counts.open)} khoản đang mở`}
          href={tuitionHref("open")}
        />
        <Figure
          icon={AlarmClock}
          label="Quá hạn"
          value={formatVnd(counts.overdueVnd)}
          note={`${String(counts.overdue)} khoản`}
          tone={counts.overdue > 0 ? "danger" : undefined}
          href={tuitionHref("overdue")}
        />
        <Figure
          icon={Hourglass}
          label="Chờ duyệt"
          value={String(counts.approvals)}
          note={isOwner ? "yêu cầu cần bạn duyệt" : "yêu cầu chờ Chủ TT"}
          tone={counts.approvals > 0 ? "warning" : undefined}
          href={tuitionHref("approvals")}
        />
        <Figure
          icon={Banknote}
          label="Giao dịch cần xem"
          value={String(bankOpen)}
          note={
            bank && bank.refundPending > 0
              ? `${String(bank.refundPending)} đề xuất hoàn chờ duyệt`
              : "chưa khớp hoặc chuyển thừa"
          }
          tone={bankOpen > 0 ? "warning" : undefined}
          href={BANK_PAGE}
        />
      </div>

      <section aria-label="Bộ lọc" className="mt-8 space-y-3">
        {tab !== "approvals" ? (
          <form action={TUITION_PAGE} role="search" className="relative">
            {tab !== "open" ? (
              <input type="hidden" name="tab" value={tuitionTabParam(tab)} />
            ) : null}
            <label htmlFor="tuition-search" className="sr-only">
              Tìm theo họ tên hoặc mã HV
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              id="tuition-search"
              name="q"
              type="search"
              defaultValue={search}
              maxLength={64}
              placeholder="Tìm theo họ tên (gõ không dấu cũng được) hoặc mã HV"
              autoComplete="off"
              className={cx(FIELD_CLASS, "pl-11")}
            />
          </form>
        ) : null}
        <FilterChips
          label="Xem"
          options={TABS.map(([key, label]) => ({
            label,
            count: key === "approvals" ? counts.approvals : counts[key],
            href: tuitionHref(key, key === "approvals" ? "" : search),
            active: tab === key,
          }))}
        />
      </section>

      {tab === "approvals" ? (
        <ApprovalList
          rows={queue?.ok ? queue.rows : []}
          canDecide={queue?.ok ? queue.canDecide : false}
        />
      ) : (
        <section aria-labelledby="debt-title" className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="debt-title" className="font-heading text-xl">
              {search ? "Kết quả" : TAB_TITLE[tab]}
            </h2>
            <span className="text-sm text-muted tabular-nums">{list.total} khoản</span>
          </div>
          {list.rows.length === 0 ? (
            <Empty searching={Boolean(search)} tab={tab} />
          ) : (
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
              {list.rows.map((row) => (
                <DebtItem key={row.charge.id} row={row} today={today} />
              ))}
            </ul>
          )}
          {list.pageCount > 1 ? (
            <nav
              aria-label="Phân trang"
              className="mt-4 flex items-center justify-between gap-3 text-sm"
            >
              <PageLink
                href={tuitionHref(tab, search, list.page - 1)}
                disabled={list.page <= 1}
                direction="prev"
              />
              <span className="text-muted tabular-nums">
                Trang {list.page}/{list.pageCount}
              </span>
              <PageLink
                href={tuitionHref(tab, search, list.page + 1)}
                disabled={list.page >= list.pageCount}
                direction="next"
              />
            </nav>
          ) : null}
        </section>
      )}
    </div>
  );
}

const TABS: readonly (readonly [TuitionTabId, string])[] = [
  ["open", "Còn nợ"],
  ["overdue", "Quá hạn"],
  ["paid", "Đã đóng đủ"],
  ["void", "Đã hủy"],
  ["approvals", "Chờ duyệt"],
];

const TAB_TITLE: Record<Exclude<TuitionTabId, "approvals">, string> = {
  open: "Khoản còn nợ, hạn gần trước",
  overdue: "Khoản quá hạn",
  paid: "Đã đóng đủ",
  void: "Đã hủy",
};

/** [VI] Một ô số bấm được. / [EN] A clickable figure. */
function Figure({
  icon: Icon,
  label,
  value,
  note,
  tone,
  href,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  note: string;
  tone?: "danger" | "warning";
  href: string;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-1 rounded-card border border-line bg-surface p-5 shadow-card transition-colors duration-150 hover:bg-surface-2"
    >
      <span className="flex items-center justify-between text-sm text-muted">
        {label}
        <Icon
          className={cx(
            "size-5",
            tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-muted",
          )}
          aria-hidden
        />
      </span>
      <span
        className={cx(
          "font-heading text-2xl font-black tabular-nums",
          tone === "danger" ? "text-danger" : "",
        )}
      >
        {value}
      </span>
      <span className="text-sm text-muted">{note}</span>
    </Link>
  );
}

/** [VI] Một dòng công nợ. / [EN] One debt row. */
function DebtItem({ row, today }: { row: DebtRow; today: string }) {
  const { charge } = row;
  const look = CHARGE_STATE[charge.state];
  const next = charge.next;
  const overdue = next?.state === "overdue";
  const closed = charge.state === "paid" || charge.state === "void";
  return (
    <li>
      <Link
        href={chargeHref(charge.id)}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface-2 sm:px-5"
      >
        <Avatar name={row.studentName} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 font-semibold">
            {row.studentName}
            <span className="text-sm font-normal text-muted">{row.studentCode}</span>
          </span>
          <span className="block truncate text-sm text-muted">{charge.className}</span>
          {next ? (
            <span
              className={cx("block text-sm", overdue ? "font-semibold text-danger" : "text-muted")}
            >
              {installmentLabel(next.seq, charge.installments.length)} ·{" "}
              {dueText(next.dueOn, today)}
            </span>
          ) : null}
          {row.pending.length > 0 ? (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {row.pending.map((kind) => (
                <Badge key={kind} tone="warning" icon={Hourglass}>
                  {kind === "DISCOUNT" ? "Chờ duyệt giảm giá" : "Chờ duyệt hủy"}
                </Badge>
              ))}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-right">
          <span className="font-semibold tabular-nums">
            {formatVnd(closed ? charge.amountVnd : charge.remainingVnd)}
          </span>
          <Badge tone={look.tone}>{look.label}</Badge>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

/** [VI] Khi không có dòng nào. / [EN] When there are no rows. */
function Empty({ searching, tab }: { searching: boolean; tab: TuitionTabId }) {
  const title = searching
    ? "Không có khoản thu nào khớp."
    : tab === "overdue"
      ? "Không có khoản nào quá hạn."
      : tab === "open"
        ? "Không còn khoản nào phải thu."
        : "Chưa có khoản nào.";
  return (
    <div className="mt-3 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
        <Wallet className="size-6" aria-hidden />
      </span>
      <p className="mt-3 font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">
        {searching
          ? "Thử tên không dấu hoặc mã HV."
          : "Khoản thu tự tạo khi HV vào lớp đang học hoặc khi lớp mở."}
      </p>
    </div>
  );
}

/** [VI] Mô tả ngắn một yêu cầu. / [EN] A short request summary. */
function approvalSummary(row: ApprovalView): string {
  if (row.kind === "VOID") return `Hủy khoản thu của ${row.studentName} · ${row.className}`;
  const kind = row.discountKind ? DISCOUNT_KIND[row.discountKind] : "Giảm giá";
  const percent =
    row.percentAfter === null
      ? ""
      : ` · tổng giảm ${String(row.percentAfter).replace(".", ",")}% giá gốc`;
  return `Giảm ${formatVnd(row.amountVnd ?? 0)} (${kind}) cho ${row.studentName} · ${row.className}${percent}`;
}

/** [VI] "dd/mm/yyyy" theo giờ Việt Nam của một thời điểm. / [EN] Vietnam-time "dd/mm/yyyy" of an instant. */
function vnDate(at: Date): string {
  return vnDay(at).split("-").reverse().join("/");
}

/** [VI] Thẻ "Chờ duyệt". / [EN] The approvals tab. */
function ApprovalList({ rows, canDecide }: { rows: ApprovalView[]; canDecide: boolean }) {
  return (
    <section aria-labelledby="approval-title" className="mt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="approval-title" className="font-heading text-xl">
          Yêu cầu chờ duyệt
        </h2>
        <span className="text-sm text-muted tabular-nums">{rows.length} yêu cầu</span>
      </div>
      {rows.length === 0 ? (
        <div className="mt-3 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-success">
            <Hourglass className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">Không có yêu cầu nào đang chờ.</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            Giáo vụ gửi yêu cầu khi giảm giá vượt mức hoặc muốn hủy khoản thu.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <Badge tone={row.kind === "VOID" ? "danger" : "warning"}>
                    {row.kind === "VOID" ? "Hủy khoản thu" : "Giảm giá vượt mức"}
                  </Badge>
                  <p className="mt-2 font-semibold">{approvalSummary(row)}</p>
                  <p className="mt-1 text-[15px]">“{row.reason}”</p>
                  <p className="mt-1 text-sm text-muted">
                    {row.requestedByName} gửi ngày {vnDate(row.requestedAt)} ·{" "}
                    <Link
                      href={chargeHref(row.chargeId)}
                      className="font-semibold text-brand underline-offset-4 hover:underline"
                    >
                      Xem khoản thu
                    </Link>
                  </p>
                </div>
                {canDecide ? (
                  <DecideButtons
                    approvalId={row.id}
                    chargeId={row.chargeId}
                    from="queue"
                    summary={approvalSummary(row)}
                  />
                ) : (
                  <Badge tone="neutral" icon={Hourglass}>
                    Chờ Chủ TT
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
