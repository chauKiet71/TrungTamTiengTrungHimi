/**
 * [VI] Trang "Xác nhận buổi dạy" của Chủ TT và Giáo vụ (3F, G2-06): tab "Chờ xác nhận" (buổi đã kết thúc trong 60 ngày,
 *      mới nhất trước; buổi GV chưa điểm danh hiện đỏ, không chọn được) với nút xác nhận nhiều buổi một lần; tab "Đã xác
 *      nhận" (30 ngày gần nhất). Buổi chưa xác nhận không được tính vào lương GV (3J). Người khác nhận 404.
 * [EN] The owners'/staff "Confirm sessions" page (3F, G2-06): a "Pending" tab (sessions ended in the last 60 days,
 *      newest first; ones without attendance are red and cannot be picked) with bulk confirmation; a "Confirmed" tab
 *      (last 30 days). Unconfirmed sessions are not paid (3J). Anyone else gets a 404.
 * @req 3F, 3J, 7, 10
 */
import { attendanceRuntime, confirmationQueue, type QueueRow } from "@ttt/domain/attendance";
import { NoticeBox } from "@ttt/ui";
import { BadgeCheck, ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  ConfirmedQueue,
  PendingQueue,
  type QueueItem,
} from "@/components/attendance/confirm-controls";
import { FilterChips } from "@/components/list-controls";
import { confirmedText, countParam, queueHref, queueTabOf } from "@/lib/attendance-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Xác nhận buổi dạy" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang xác nhận buổi dạy. / [EN] The session confirmation page.
 * @req 3F
 */
export default function ConfirmSessionsPage(props: PageProps<"/quan-tri/xac-nhan-buoi">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-5 w-80 rounded" />
          <div className="skeleton mt-6 h-96 rounded-card" />
        </div>
      }
    >
      <ConfirmScreen {...props} />
    </Suspense>
  );
}

/** [VI] Đổi dòng của module sang dữ liệu gửi xuống trình duyệt. / [EN] Maps a queue row for the browser. */
function toItem(row: QueueRow): QueueItem {
  return {
    sessionId: row.sessionId,
    className: row.className,
    lessonNo: row.lessonNo,
    makeup: row.kind === "MAKEUP",
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    online: row.online,
    room: row.room,
    teacherName: row.teacherName,
    taken: row.taken,
    attended: row.attended,
    total: row.total,
    lateMinutes: row.lateMinutes,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
  };
}

/**
 * [VI] Đọc hàng chờ theo tab (404 với người không phải admin). / [EN] Reads the queue for a tab (404 for non-admins).
 * @req 3F, 7
 */
async function ConfirmScreen({ searchParams }: PageProps<"/quan-tri/xac-nhan-buoi">) {
  const session = await requireSession();
  const query = await searchParams;
  const tab = queueTabOf(first(query.tab));
  const queue = await confirmationQueue(attendanceRuntime(), session, tab);
  if (!queue) notFound();
  const done =
    first(query.xong) === "xac-nhan"
      ? confirmedText(countParam(first(query.so)), countParam(first(query.bo)))
      : null;
  const items = queue.rows.map(toItem);

  return (
    <div className="rise mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6 sm:py-10">
      <div>
        <h1 className="font-heading text-3xl leading-tight">Xác nhận buổi dạy</h1>
        <p className="mt-1 text-muted">
          Buổi chưa xác nhận không được tính vào lương GV. Chỉ xác nhận được buổi đã kết thúc và đã
          điểm danh.
        </p>
      </div>

      {done ? <NoticeBox tone="success" title={done} live /> : null}

      <FilterChips
        label="Xem"
        options={[
          {
            label: "Chờ xác nhận",
            href: queueHref("pending"),
            active: tab === "pending",
            count: queue.ready + queue.blocked,
          },
          {
            label: "Đã xác nhận (30 ngày)",
            href: queueHref("confirmed"),
            active: tab === "confirmed",
            count: queue.confirmed,
          },
        ]}
      />

      {tab === "pending" && queue.blocked > 0 ? (
        <p className="text-sm text-muted">
          <span className="font-semibold text-ink tabular-nums">{queue.ready}</span> buổi đã điểm
          danh chờ xác nhận ·{" "}
          <span className="font-semibold text-danger tabular-nums">{queue.blocked}</span> buổi GV
          chưa điểm danh
        </p>
      ) : null}

      <section className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {items.length === 0 ? (
          <EmptyState tab={tab} />
        ) : tab === "pending" ? (
          <PendingQueue items={items} />
        ) : (
          <ConfirmedQueue items={items} />
        )}
      </section>
    </div>
  );
}

/** [VI] Khi danh sách trống. / [EN] When the list is empty. */
function EmptyState({ tab }: { tab: "pending" | "confirmed" }) {
  const Icon = tab === "pending" ? BadgeCheck : ClipboardCheck;
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <Icon className="size-10 text-success" aria-hidden />
      <p className="font-heading text-lg">
        {tab === "pending"
          ? "Không còn buổi nào chờ xác nhận."
          : "Chưa xác nhận buổi nào trong 30 ngày qua."}
      </p>
      <p className="max-w-prose text-[15px] text-muted">
        {tab === "pending"
          ? "Buổi học sẽ hiện ở đây sau giờ tan lớp. GV điểm danh xong là bạn xác nhận được."
          : "Các buổi bạn xác nhận sẽ hiện ở đây."}
      </p>
    </div>
  );
}
