/**
 * [VI] Nút Tin nhắn trên thanh trên (G3-14), cạnh chuông thông báo: bấm mở trang Tin nhắn, chấm đỏ kèm số tin chưa
 *      đọc. Số được tính lại khi đọc tin (server action gọi `revalidatePath`) và khi trang tự làm mới.
 * [EN] The top-bar Messages button (G3-14), next to the bell: opens Messages and shows a red badge with the unread
 *      count. The count refreshes when messages are read (the server action calls `revalidatePath`) and on page
 *      auto-refresh.
 * @req 4O, 10
 */
import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { CHAT_PAGE, chatButtonLabel } from "@/lib/chat-messages";
import { unreadBadge } from "@/lib/notification-messages";

/**
 * [VI] Nút Tin nhắn có số chưa đọc. / [EN] The Messages button with the unread count.
 * @req 4O
 */
export function ChatButton({ unread }: { unread: number }) {
  const badge = unreadBadge(unread);
  return (
    <Link
      href={CHAT_PAGE}
      aria-label={chatButtonLabel(unread)}
      data-testid="chat-button"
      className="relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-ctl text-ink transition-colors duration-150 hover:bg-surface-2"
    >
      <MessageCircle className="size-5" aria-hidden />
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
