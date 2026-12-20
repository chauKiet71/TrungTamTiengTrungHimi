/**
 * [VI] Trang "Lương của tôi" (3J, G6-02) cho GV: chọn tháng, số buổi đã được xác nhận, giờ dạy, thành tiền tạm tính,
 *      số đã chốt (nếu Chủ TT đã chốt), từng buổi với đơn giá; lịch sử các tháng đã chốt. Chỉ thấy lương của mình;
 *      không phải GV thì 404.
 * [EN] The "My pay" page (3J, G6-02) for teachers: pick a month, confirmed sessions, hours, the running amount, the
 *      frozen amount (once the owner closed it), each session with its rate; closed-month history. Only their own
 *      pay; non-teachers get a 404.
 * @req 3J, 7, 10
 */
import {
  monthKey,
  monthOf,
  myPayroll,
  parseMonth,
  payrollRuntime,
  shiftMonth,
} from "@ttt/domain/payroll";
import { Badge, NoticeBox, Stat } from "@ttt/ui";
import { ArrowLeft, Banknote, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { durationText, monthLabel, MY_PAY_PAGE, payrollHref } from "@/lib/payroll-messages";
import { requireSession } from "@/lib/session";
import { formatVnd } from "@/lib/teacher-messages";

export const metadata: Metadata = { title: "Lương của tôi" };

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
 * [VI] Trang lương của GV. / [EN] The teacher's pay page.
 * @req 3J
 */
export default function MyPayPage(props: PageProps<"/tai-khoan/luong">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-48 rounded" />
          <div className="skeleton mt-6 h-24 rounded-card" />
          <div className="skeleton h-48 rounded-card" />
        </div>
      }
    >
      <MyPayScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc lương tháng của GV (404 khi không phải GV). / [EN] Reads the teacher's month (404 for non-teachers).
 * @req 3J, 7
 */
async function MyPayScreen({ searchParams }: PageProps<"/tai-khoan/luong">) {
  const session = await requireSession();
  const query = await searchParams;
  const month = parseMonth(first(query.thang)) ?? monthOf(new Date());
  const mine = await myPayroll(payrollRuntime(), session, month);
  if (!mine) notFound();
  const label = monthLabel(month);
  const line = mine.line;
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const linkClass =
    "inline-flex min-h-11 items-center gap-1 rounded-ctl border border-line bg-surface px-3 text-sm font-semibold hover:bg-surface-2";

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/tai-khoan"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Tài khoản của tôi
      </Link>
      <header className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Lương của tôi</h1>
          <p className="mt-1 text-muted">
            Chỉ các buổi Giáo vụ đã xác nhận mới được tính. Bạn chỉ thấy lương của mình.
          </p>
        </div>
        <nav aria-label="Chọn tháng" className="flex items-center gap-2">
          <Link href={payrollHref(MY_PAY_PAGE, monthKey(prev))} className={linkClass}>
            <ChevronLeft className="size-4" aria-hidden />
            {monthLabel(prev)}
          </Link>
          <Link href={payrollHref(MY_PAY_PAGE, monthKey(next))} className={linkClass}>
            {monthLabel(next)}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </nav>
      </header>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <h2 className="font-heading text-xl">{label}</h2>
        {mine.closedVnd !== null ? (
          <Badge tone="success">Đã chốt</Badge>
        ) : mine.running ? (
          <Badge tone="info">Tạm tính, đang trong tháng</Badge>
        ) : (
          <Badge tone="warning">Chờ Chủ trung tâm chốt</Badge>
        )}
      </div>

      {line && line.unpriced > 0 ? (
        <div className="mt-4">
          <NoticeBox tone="warning" title={`${String(line.unpriced)} buổi chưa có mức lương.`}>
            Hãy báo Chủ trung tâm để cập nhật mức lương của bạn.
          </NoticeBox>
        </div>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Stat
          label={mine.closedVnd !== null ? "Lương đã chốt" : "Lương tạm tính"}
          value={formatVnd(mine.closedVnd ?? line?.amountVnd ?? 0)}
          icon={Banknote}
        />
        <Stat
          label="Buổi đã xác nhận"
          value={String(line?.sessions ?? 0)}
          icon={Clock}
          note={durationText(line?.minutes ?? 0)}
        />
      </div>

      <section
        aria-label={`Các buổi ${label.toLowerCase()}`}
        className="mt-6 rounded-card border border-line bg-surface shadow-card"
      >
        {!line || line.items.length === 0 ? (
          <p className="px-5 py-8 text-center text-muted">
            Chưa có buổi dạy nào được xác nhận trong {label.toLowerCase()}.
          </p>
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

      {mine.history.length > 0 ? (
        <section aria-labelledby="lich-su" className="mt-8">
          <h2 id="lich-su" className="font-heading text-xl">
            Các tháng đã chốt
          </h2>
          <ul className="mt-3 divide-y divide-line rounded-card border border-line bg-surface shadow-card">
            {mine.history.map((row) => (
              <li key={row.month.toISOString()}>
                <Link
                  href={payrollHref(MY_PAY_PAGE, monthKey(row.month))}
                  className="flex min-h-11 items-center justify-between gap-3 px-5 py-3 hover:bg-surface-2"
                >
                  <span className="font-semibold">{monthLabel(row.month)}</span>
                  <span className="text-sm text-muted tabular-nums">
                    {formatVnd(row.amountVnd)} · {row.sessions} buổi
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
