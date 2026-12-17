/**
 * [VI] Màn hình "Đồng ý của phụ huynh" cho Chủ TT và Giáo vụ (3A, G1-10). Trên: HV dưới 18 tuổi chưa có đồng ý, mỗi
 *      HV một thẻ để ghi nhận bằng phiếu giấy hoặc mã SMS. Dưới: 10 lần ghi nhận gần nhất, có link xem phiếu (link tạm
 *      5 phút, mỗi lần mở đều ghi audit). Người không phải admin vào đây thì thấy trang 404.
 * [EN] The "Parental consent" screen for owners and staff (3A, G1-10). Top: under-18 students without consent, one card
 *      each to record a paper form or an SMS code. Bottom: the 10 latest records with a link to the form (a 5-minute
 *      link, each opening audited). Non-admins get a 404.
 * @req 3A, 7, 10
 */
import { consentQueue, studentsRuntime, type RecentConsentView } from "@ttt/domain/students";
import { ArrowLeft, CircleCheck, FileText, Inbox, MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { IdleGuard } from "@/components/idle-guard";
import { METHOD_LABEL } from "@/lib/consent-messages";
import { requireSession } from "@/lib/session";
import { ConsentCard } from "./consent-card";

export const metadata: Metadata = { title: "Đồng ý của phụ huynh" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const DAY_MS = 86_400_000;
const VN_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
const VN_DATE_TIME = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * [VI] Trang đồng ý của phụ huynh. / [EN] The parental consent page.
 * @req 3A, 10
 */
export default function ParentalConsentPage({
  searchParams,
}: PageProps<"/quan-tri/dong-y-phu-huynh">) {
  return (
    <Suspense fallback={<ConsentSkeleton />}>
      <ConsentScreen searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, kiểm quyền và hàng chờ. / [EN] Reads the session, checks permission and loads the queue.
 * @req 3A, 7
 */
async function ConsentScreen({
  searchParams,
}: Pick<PageProps<"/quan-tri/dong-y-phu-huynh">, "searchParams">) {
  const session = await requireSession();
  const queue = await consentQueue(await studentsRuntime(), session);
  if (!queue.ok) notFound();
  const params = await searchParams;
  const doneCode = first(params.xong);
  const activated = first(params["kich-hoat"]) === "1";

  // [VI] Ngày hôm nay theo giờ VN, và giới hạn 1 năm cho ngày ký. / [EN] Today in VN time and the 1-year signing limit.
  const today = VN_DATE.format(new Date());
  const earliest = new Date(Date.parse(today) - 365 * DAY_MS).toISOString().slice(0, 10);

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
        <h1 className="mt-2 font-heading text-3xl leading-tight">Đồng ý của phụ huynh</h1>
        <p className="mt-2 max-w-prose text-muted">
          HV dưới 18 tuổi chỉ đăng nhập được khi phụ huynh đã đồng ý. Ghi nhận bằng một trong hai
          cách: tải scan phiếu đã ký, hoặc gửi mã SMS rồi nhập mã phụ huynh đọc lại.
        </p>

        {doneCode ? (
          <div
            role="status"
            className="rise mt-6 flex items-start gap-3 rounded-card border border-success/25 bg-success-soft px-4 py-3 text-sm text-success"
          >
            <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p>
              <span className="font-semibold">Đã ghi nhận đồng ý cho HV {doneCode}.</span>{" "}
              <span className="text-ink/80">
                {activated
                  ? "Tài khoản đã mở, HV đăng nhập được ngay."
                  : "Tài khoản HV mở khi Giáo vụ tạo tài khoản."}
              </span>
            </p>
          </div>
        ) : null}

        <section aria-labelledby="awaiting-title" className="mt-8">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="awaiting-title" className="font-heading text-xl">
              Đang chờ đồng ý
            </h2>
            <span className="text-sm text-muted">{queue.awaiting.length} HV</span>
          </div>

          {queue.awaiting.length === 0 ? (
            <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-success-soft text-success">
                <CircleCheck className="size-6" aria-hidden />
              </span>
              <p className="mt-3 font-semibold">Không còn HV nào phải chờ.</p>
              <p className="mt-1 max-w-sm text-sm text-muted">
                Mọi HV dưới 18 tuổi đều đã có đồng ý của phụ huynh.
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-4">
              {queue.awaiting.map((student) => (
                <li key={student.studentId}>
                  <ConsentCard student={student} today={today} earliest={earliest} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="recent-title" className="mt-12">
          <h2 id="recent-title" className="font-heading text-xl">
            Ghi nhận gần đây
          </h2>
          {queue.recent.length === 0 ? (
            <div className="mt-4 flex items-center gap-3 rounded-card border border-line bg-surface-2 px-4 py-4 text-sm text-muted">
              <Inbox className="size-5 shrink-0" aria-hidden />
              Chưa có lần ghi nhận nào.
            </div>
          ) : (
            <RecentList items={queue.recent} />
          )}
        </section>
      </main>

      <IdleGuard idleTimeoutSeconds={session.idleTimeoutSeconds} />
    </div>
  );
}

/**
 * [VI] Danh sách ghi nhận gần đây: bảng trên máy tính, thẻ trên điện thoại.
 * [EN] Recent records: a table on desktop, cards on phones.
 * @req 3A, 10
 */
function RecentList({ items }: { items: RecentConsentView[] }) {
  return (
    <div className="mt-4 overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <table className="w-full text-left text-sm">
        <thead className="hidden bg-surface-2 text-xs font-semibold tracking-wide text-muted uppercase sm:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3">
              Học viên
            </th>
            <th scope="col" className="px-4 py-3">
              Phụ huynh
            </th>
            <th scope="col" className="px-4 py-3">
              Cách
            </th>
            <th scope="col" className="px-4 py-3">
              Lúc ghi nhận
            </th>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">Phiếu</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((item) => {
            const Icon = item.method === "PAPER_SCAN" ? FileText : MessageSquareText;
            return (
              <tr
                key={item.id}
                className="grid grid-cols-[1fr_auto] gap-x-3 px-4 py-3 sm:table-row sm:p-0"
              >
                <td className="sm:px-4 sm:py-3">
                  <span className="font-semibold">{item.studentName}</span>
                  <span className="ml-2 font-mono text-xs text-muted">{item.studentCode}</span>
                </td>
                <td className="col-start-1 text-muted sm:px-4 sm:py-3 sm:text-ink">
                  {item.guardianName} <span className="text-muted">({item.relationship})</span>
                </td>
                <td className="col-start-1 sm:px-4 sm:py-3">
                  <span className="inline-flex whitespace-nowrap items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold">
                    <Icon className="size-3.5" aria-hidden />
                    {METHOD_LABEL[item.method]}
                  </span>
                  <span className="ml-2 text-xs text-muted sm:hidden">
                    {VN_DATE_TIME.format(item.recordedAt)}
                  </span>
                </td>
                <td className="hidden whitespace-nowrap text-muted tabular-nums sm:table-cell sm:px-4 sm:py-3">
                  {VN_DATE_TIME.format(item.recordedAt)}
                </td>
                <td className="col-start-2 row-span-3 row-start-1 self-center sm:px-4 sm:py-3 sm:text-right">
                  {item.hasScan ? (
                    <a
                      href={`/quan-tri/dong-y-phu-huynh/phieu/${item.id}`}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-2 font-semibold text-brand underline-offset-4 hover:underline"
                    >
                      Xem phiếu
                      <span className="sr-only"> của {item.studentName}</span>
                    </a>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function ConsentSkeleton() {
  return (
    <div className="min-h-dvh" aria-hidden>
      <div className="h-16 border-b border-line bg-surface" />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
        <div className="skeleton h-4 w-24 rounded" />
        <div className="skeleton h-9 w-72 rounded" />
        <div className="skeleton h-4 w-full max-w-xl rounded" />
        <div className="skeleton mt-8 h-56 rounded-card" />
        <div className="skeleton h-56 rounded-card" />
      </div>
    </div>
  );
}
