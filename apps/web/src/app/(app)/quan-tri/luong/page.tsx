/**
 * [VI] Trang "Lương giáo viên" (3J, G6-02), chỉ Chủ TT: chọn tháng (trước/sau), tổng tiền, số GV, số buổi và giờ dạy;
 *      bảng từng GV (buổi đã xác nhận, giờ dạy, thành tiền, số đã chốt), bấm một GV để xem từng buổi (ngày, lớp, thời
 *      lượng, đơn giá, tiền); cảnh báo buổi chưa có đơn giá và số tính lại lệch bản đã chốt; nút "Chốt lương" khi tháng
 *      đã qua, "Mở lại" khi đã chốt; lịch sử các tháng đã chốt. Người khác gặp 404.
 * [EN] The "Teacher pay" page (3J, G6-02), owners only: pick a month (previous/next), the total, teacher count,
 *      sessions and hours; a table per teacher (confirmed sessions, hours, amount, frozen amount), tap a teacher to see
 *      each session (day, class, length, rate, pay); warnings for unpriced sessions and drift from the frozen numbers;
 *      "Close payroll" once the month is over, "Reopen" when closed; closed-month history. Others get a 404.
 * @req 3J, 7, 10
 */
import {
  monthKey,
  monthOf,
  monthPayroll,
  parseMonth,
  payrollRuntime,
  shiftMonth,
  type MonthPayroll,
  type PayLineView,
} from "@ttt/domain/payroll";
import { formatCalendarDate, formatVnTimestamp } from "@ttt/shared";
import { Badge, cx, NoticeBox, Stat } from "@ttt/ui";
import { ArrowLeft, Banknote, ChevronLeft, ChevronRight, Clock, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PayrollLockButton } from "@/components/payroll/payroll-controls";
import {
  durationText,
  monthLabel,
  PAYROLL_DONE,
  PAYROLL_PAGE,
  payrollHref,
} from "@/lib/payroll-messages";
import { requireSession } from "@/lib/session";
import { formatVnd } from "@/lib/teacher-messages";

export const metadata: Metadata = { title: "Lương giáo viên" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const VN_TIME = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});

/**
 * [VI] Trang lương GV. / [EN] The teacher pay page.
 * @req 3J
 */
export default function PayrollPage(props: PageProps<"/quan-tri/luong">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton mt-6 h-24 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
        </div>
      }
    >
      <PayrollScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc bảng lương tháng (404 khi không phải Chủ TT). / [EN] Reads the month's payroll (404 for non-owners).
 * @req 3J, 7
 */
async function PayrollScreen({ searchParams }: PageProps<"/quan-tri/luong">) {
  const session = await requireSession();
  const query = await searchParams;
  const month = parseMonth(first(query.thang)) ?? monthOf(new Date());
  const book = await monthPayroll(payrollRuntime(), session, month);
  if (!book) notFound();
  const chosen = first(query.gv);
  const detail = chosen ? (book.lines.find((line) => line.teacherId === chosen) ?? null) : null;
  const done = PAYROLL_DONE[first(query.xong) ?? ""];
  const key = monthKey(month);
  const label = monthLabel(month);
  const sessions = book.lines.reduce((sum, line) => sum + line.sessions, 0);
  const minutes = book.lines.reduce((sum, line) => sum + line.minutes, 0);

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Trang chủ
      </Link>
      <header className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Lương giáo viên</h1>
          <p className="mt-1 text-muted">
            Tính từ các buổi Giáo vụ đã xác nhận, nhân với mức lương của từng giáo viên.
          </p>
        </div>
        <MonthSwitcher month={month} />
      </header>

      <div className="mt-5 space-y-3">
        {done ? <NoticeBox tone="success" title={done} live /> : null}
        {book.drift ? (
          <NoticeBox tone="warning" title="Số tính lại đang khác bản đã chốt.">
            Có buổi được xác nhận hoặc bỏ xác nhận sau khi chốt. Bản đã chốt vẫn giữ nguyên; mở lại
            nếu muốn chốt theo số mới.
          </NoticeBox>
        ) : null}
        {book.unpriced > 0 ? (
          <NoticeBox tone="warning" title={`${String(book.unpriced)} buổi chưa có mức lương.`}>
            Các buổi này đang tính 0 đồng. Đặt mức lương ở hồ sơ giáo viên trước khi chốt.
          </NoticeBox>
        ) : null}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Stat
          label={`Tổng lương ${label.toLowerCase()}`}
          value={formatVnd(book.totalVnd)}
          icon={Banknote}
          note={book.closed ? `Đã chốt: ${formatVnd(book.closed.totalVnd)}` : undefined}
        />
        <Stat label="Giáo viên" value={String(book.lines.length)} icon={Users} />
        <Stat
          label="Buổi đã xác nhận"
          value={String(sessions)}
          icon={Clock}
          note={durationText(minutes)}
        />
      </div>

      <section
        aria-labelledby="bang-luong"
        className="mt-6 rounded-card border border-line bg-surface shadow-card"
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="bang-luong" className="font-heading text-xl">
              {label}
            </h2>
            {book.closed ? (
              <Badge tone="success">Đã chốt {formatVnTimestamp(book.closed.closedAt)}</Badge>
            ) : book.running ? (
              <Badge tone="info">Đang trong tháng</Badge>
            ) : (
              <Badge tone="warning">Chưa chốt</Badge>
            )}
          </div>
          {book.canClose ? (
            <PayrollLockButton
              mode="close"
              month={key}
              label={label}
              consequence={`Tổng ${formatVnd(book.totalVnd)} cho ${String(book.lines.length)} giáo viên sẽ được giữ nguyên, kể cả khi buổi dạy được sửa sau đó.`}
            />
          ) : book.closed ? (
            <PayrollLockButton
              mode="reopen"
              month={key}
              label={label}
              consequence="Bản đã chốt sẽ bị bỏ và lương được tính lại từ các buổi đã xác nhận. Việc mở lại được ghi vào nhật ký."
            />
          ) : null}
        </header>
        {book.lines.length === 0 ? (
          <p className="px-5 py-8 text-center text-muted">
            Chưa có buổi dạy nào được xác nhận trong {label.toLowerCase()}.
          </p>
        ) : (
          <PayTable book={book} monthKey={key} chosen={detail?.teacherId ?? null} />
        )}
      </section>

      {detail ? <SessionDetail line={detail} /> : null}

      {book.history.length > 0 ? (
        <section aria-labelledby="lich-su" className="mt-8">
          <h2 id="lich-su" className="font-heading text-xl">
            Các tháng đã chốt
          </h2>
          <ul className="mt-3 divide-y divide-line rounded-card border border-line bg-surface shadow-card">
            {book.history.map((row) => (
              <li key={row.month.toISOString()}>
                <Link
                  href={payrollHref(PAYROLL_PAGE, monthKey(row.month))}
                  className="flex min-h-11 items-center justify-between gap-3 px-5 py-3 hover:bg-surface-2"
                >
                  <span className="font-semibold">{monthLabel(row.month)}</span>
                  <span className="text-sm text-muted tabular-nums">
                    {formatVnd(row.totalVnd)} · chốt {formatCalendarDate(row.closedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/**
 * [VI] Chuyển tháng trước/sau. / [EN] Previous/next month links.
 * @req 3J
 */
function MonthSwitcher({ month }: { month: Date }) {
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const linkClass =
    "inline-flex min-h-11 items-center gap-1 rounded-ctl border border-line bg-surface px-3 text-sm font-semibold hover:bg-surface-2";
  return (
    <nav aria-label="Chọn tháng" className="flex items-center gap-2">
      <Link href={payrollHref(PAYROLL_PAGE, monthKey(prev))} className={linkClass}>
        <ChevronLeft className="size-4" aria-hidden />
        {monthLabel(prev)}
      </Link>
      <Link href={payrollHref(PAYROLL_PAGE, monthKey(next))} className={linkClass}>
        {monthLabel(next)}
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </nav>
  );
}

/**
 * [VI] Bảng lương từng GV. / [EN] The per-teacher pay table.
 * @req 3J
 */
function PayTable({
  book,
  monthKey: key,
  chosen,
}: {
  book: MonthPayroll;
  monthKey: string;
  chosen: string | null;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-sm">
        <caption className="sr-only">Lương từng giáo viên</caption>
        <thead>
          <tr className="border-b border-line bg-surface-2 text-left">
            <th scope="col" className="px-5 py-3 font-semibold">
              Giáo viên
            </th>
            <th scope="col" className="px-3 py-3 text-right font-semibold">
              Buổi
            </th>
            <th scope="col" className="px-3 py-3 text-right font-semibold">
              Giờ dạy
            </th>
            <th scope="col" className="px-3 py-3 text-right font-semibold">
              Thành tiền
            </th>
            {book.closed ? (
              <th scope="col" className="px-5 py-3 text-right font-semibold">
                Đã chốt
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {book.lines.map((line) => (
            <tr
              key={line.teacherId}
              className={cx(line.teacherId === chosen && "bg-primary/5")}
              aria-current={line.teacherId === chosen ? "true" : undefined}
            >
              <th scope="row" className="px-5 py-3 text-left font-semibold">
                <Link
                  href={payrollHref(PAYROLL_PAGE, key, line.teacherId)}
                  className="text-brand hover:underline"
                >
                  {line.teacherName}
                </Link>
                {line.unpriced > 0 ? (
                  <span className="block text-xs font-normal text-warning">
                    {line.unpriced} buổi chưa có mức lương
                  </span>
                ) : null}
              </th>
              <td className="px-3 py-3 text-right tabular-nums">{line.sessions}</td>
              <td className="px-3 py-3 text-right tabular-nums">{durationText(line.minutes)}</td>
              <td className="px-3 py-3 text-right font-bold tabular-nums">
                {formatVnd(line.amountVnd)}
              </td>
              {book.closed ? (
                <td
                  className={cx(
                    "px-5 py-3 text-right tabular-nums",
                    line.frozenVnd !== line.amountVnd && "font-semibold text-warning",
                  )}
                >
                  {formatVnd(line.frozenVnd ?? 0)}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * [VI] Từng buổi của một GV. / [EN] One teacher's sessions.
 * @req 3J
 */
function SessionDetail({ line }: { line: PayLineView }) {
  return (
    <section
      aria-labelledby="chi-tiet"
      className="mt-6 rounded-card border border-line bg-surface shadow-card"
    >
      <h2 id="chi-tiet" className="border-b border-line px-5 py-4 font-heading text-xl">
        Chi tiết: {line.teacherName}
      </h2>
      {line.items.length === 0 ? (
        <p className="px-5 py-6 text-muted">Không còn buổi nào được xác nhận trong tháng.</p>
      ) : (
        <ul className="divide-y divide-line">
          {line.items.map((item) => (
            <li
              key={item.sessionId}
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[15px]"
            >
              <span className="min-w-0">
                <span className="block font-semibold">{item.className}</span>
                <span className="block text-sm text-muted tabular-nums">
                  {VN_TIME.format(item.startsAt)} · {durationText(item.minutes)}
                </span>
              </span>
              <span className="text-right tabular-nums">
                <span className="block font-bold">{formatVnd(item.amountVnd)}</span>
                <span className="block text-sm text-muted">
                  {item.rateVnd === null
                    ? "Chưa có mức lương"
                    : `${formatVnd(item.rateVnd)}/${item.unit === "HOUR" ? "giờ" : "buổi"}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
