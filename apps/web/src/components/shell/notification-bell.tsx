/**
 * [VI] Chuông thông báo trên thanh trên (G2-13): bấm mở trang Thông báo, chấm đỏ kèm số chưa đọc. Số được tính lại sau
 *      mỗi thao tác đọc (server action gọi `revalidatePath`).
 * [EN] The top-bar notification bell (G2-13): opens the Notifications page and shows a red badge with the unread count.
 *      The count refreshes after each read action (the server action calls `revalidatePath`).
 * @req 3K, 10
 */
import { Bell } from "lucide-react";
import Link from "next/link";
import { bellLabel, NOTIFICATIONS_PAGE, unreadBadge } from "@/lib/notification-messages";

/**
 * [VI] Nút chuông có số chưa đọc. / [EN] The bell button with the unread count.
 * @req 3K
 */
export function NotificationBell({ unread }: { unread: number }) {
  const badge = unreadBadge(unread);
  return (
    <Link
      href={NOTIFICATIONS_PAGE}
      aria-label={bellLabel(unread)}
      data-testid="notification-bell"
      className="relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-ctl text-ink transition-colors duration-150 hover:bg-surface-2"
    >
      <Bell className="size-5" aria-hidden />
      {badge ? (
        <span
          aria-hidden
          className="absolute top-1.5 right-1 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] leading-none font-bold text-white ring-2 ring-surface"
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}
