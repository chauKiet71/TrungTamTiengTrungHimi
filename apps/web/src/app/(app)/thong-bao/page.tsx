/**
 * [VI] Trang "Thông báo" (3K, I.4, G2-13) cho cả 4 vai trò: thông báo của chính mình, mới trước, 30 dòng/trang. Dòng
 *      chưa đọc có nền nhạt và chấm màu; bấm vào thì đánh dấu đã đọc rồi mở trang liên quan. Nút "Đánh dấu đã đọc tất
 *      cả" khi còn thông báo chưa đọc. Chủ TT và Giáo vụ có thêm nút "Gửi thông báo" (G6-05). Trống thì hiện lời giải thích thông báo nào sẽ đến đây.
 * [EN] The "Notifications" page (3K, I.4, G2-13) for all 4 roles: one's own notifications, newest first, 30 per page.
 *      Unread rows get a tinted background and a dot; clicking marks the row read and opens the related page. A "Mark
 *      all as read" button shows while anything is unread. Owners and staff also get "Send a notice" (G6-05). The empty state explains what will arrive here.
 * @req 3K, I.4, 10
 */
import {
  myNotifications,
  notificationsRuntime,
  type NotificationKindId,
  type NotificationView,
} from "@ttt/domain/notifications";
import { isAdminRole } from "@ttt/shared";
import { buttonClass, cx, NoticeBox } from "@ttt/ui";
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellOff,
  BellPlus,
  CalendarClock,
  CalendarOff,
  CheckCheck,
  ChevronRight,
  ImageIcon,
  ImageOff,
  Landmark,
  MessageCircle,
  ReceiptText,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BROADCAST_PAGE } from "@/lib/broadcast-messages";
import { markAllReadAction, openNotificationAction } from "@/lib/notification-actions";
import {
  KIND_LABEL,
  NOTIFICATIONS_DONE,
  NOTIFICATIONS_PAGE,
  timeAgo,
} from "@/lib/notification-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Thông báo" };

/** [VI] Biểu tượng và màu theo loại. / [EN] Icon and colour per kind. */
const KIND_STYLE: Record<NotificationKindId, { icon: LucideIcon; tone: string }> = {
  TUITION_REMINDER: { icon: Wallet, tone: "bg-brand-soft text-brand" },
  TUITION_OVERDUE: { icon: AlertTriangle, tone: "bg-danger-soft text-danger" },
  BANK_ACCOUNT_CHANGED: { icon: Landmark, tone: "bg-warning-soft text-warning" },
  AVATAR_APPROVED: { icon: ImageIcon, tone: "bg-success-soft text-success" },
  AVATAR_REJECTED: { icon: ImageOff, tone: "bg-warning-soft text-warning" },
  PAYMENT_RECEIVED: { icon: ReceiptText, tone: "bg-success-soft text-success" },
  SCHEDULE_CHANGED: { icon: CalendarClock, tone: "bg-info-soft text-info" },
  HOLIDAY_ADDED: { icon: CalendarOff, tone: "bg-warning-soft text-warning" },
  GENERAL: { icon: Bell, tone: "bg-surface-2 text-muted" },
  CHAT_MESSAGE: { icon: MessageCircle, tone: "bg-brand-soft text-brand" },
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang thông báo. / [EN] The notifications page.
 * @req 3K
 */
export default function NotificationsPage(props: PageProps<"/thong-bao">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-3 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-48 rounded" />
          <div className="skeleton mt-6 h-20 rounded-card" />
          <div className="skeleton h-20 rounded-card" />
          <div className="skeleton h-20 rounded-card" />
        </div>
      }
    >
      <NotificationsScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và một trang thông báo. / [EN] Reads the session and one page of notifications.
 * @req 3K, 9
 */
async function NotificationsScreen({ searchParams }: PageProps<"/thong-bao">) {
  const session = await requireSession();
  const query = await searchParams;
  const older = first(query.cu) ?? null;
  const view = await myNotifications(notificationsRuntime(), session, { older });
  const done = NOTIFICATIONS_DONE[first(query.xong) ?? ""];
  const failed = first(query.loi) !== undefined;
  const now = new Date();

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Trang chủ
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Thông báo</h1>
          <p className="mt-1 text-muted">
            {view.unread > 0
              ? `Bạn có ${String(view.unread)} thông báo chưa đọc.`
              : "Bạn đã đọc hết thông báo."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {view.unread > 0 ? (
            <form action={markAllReadAction}>
              <button type="submit" className={buttonClass({ variant: "secondary" })}>
                <CheckCheck className="size-4" aria-hidden />
                Đánh dấu đã đọc tất cả
              </button>
            </form>
          ) : null}
          {session.user.roles.some(isAdminRole) ? (
            <Link href={BROADCAST_PAGE} className={buttonClass({ variant: "primary" })}>
              <BellPlus className="size-4" aria-hidden />
              Gửi thông báo
            </Link>
          ) : null}
        </div>
      </div>

      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}
      {failed ? (
        <div className="mt-5">
          <NoticeBox tone="danger" title="Chưa làm được, bạn thử lại sau ít phút nhé." live />
        </div>
      ) : null}

      {view.items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <BellOff className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">Chưa có thông báo nào.</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            Nhắc học phí, kết quả duyệt ảnh và các thay đổi quan trọng sẽ hiện ở đây.
          </p>
        </div>
      ) : (
        <ul className="mt-6 space-y-2" aria-label="Danh sách thông báo">
          {view.items.map((item) => (
            <li key={item.id}>
              <NotificationRow item={item} now={now} />
            </li>
          ))}
        </ul>
      )}

      {view.older ? (
        <div className="mt-6 flex justify-center">
          <Link
            href={`${NOTIFICATIONS_PAGE}?cu=${encodeURIComponent(view.older)}`}
            className={buttonClass({ variant: "ghost" })}
          >
            Xem thông báo cũ hơn
          </Link>
        </div>
      ) : older ? (
        <p className="mt-6 text-center text-sm text-muted">Đã hết thông báo.</p>
      ) : null}
    </div>
  );
}

/**
 * [VI] Một dòng thông báo: cả dòng là nút bấm (đánh dấu đã đọc rồi mở trang liên quan).
 * [EN] One notification row: the whole row is a button (marks read, then opens the related page).
 */
function NotificationRow({ item, now }: { item: NotificationView; now: Date }) {
  const { icon: Icon, tone } = KIND_STYLE[item.kind];
  return (
    <form action={openNotificationAction}>
      <input type="hidden" name="id" value={item.id} />
      <button
        type="submit"
        data-testid="notification-row"
        data-read={item.read ? "true" : "false"}
        className={cx(
          "flex w-full cursor-pointer items-start gap-3 rounded-card border p-4 text-left transition-colors duration-150 hover:border-brand/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
          item.read ? "border-line bg-surface" : "border-brand/25 bg-brand-soft",
        )}
      >
        <span className={cx("grid size-10 shrink-0 place-items-center rounded-full", tone)}>
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span className="font-semibold tracking-wide uppercase">{KIND_LABEL[item.kind]}</span>
            <span aria-hidden>·</span>
            <time dateTime={item.createdAt.toISOString()}>{timeAgo(item.createdAt, now)}</time>
            {item.read ? null : <span className="sr-only">, chưa đọc</span>}
          </span>
          <span
            className={cx("mt-1 block leading-snug", item.read ? "font-medium" : "font-semibold")}
          >
            {item.title}
          </span>
          <span className="mt-0.5 block text-sm text-muted">{item.body}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-2 self-stretch">
          {item.read ? null : <span aria-hidden className="mt-1 size-2.5 rounded-full bg-brand" />}
          {item.href ? <ChevronRight className="mt-auto size-5 text-muted" aria-hidden /> : null}
        </span>
      </button>
    </form>
  );
}
