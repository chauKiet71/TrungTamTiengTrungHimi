/**
 * [VI] Danh sách cuộc trò chuyện (G3-14): biểu tượng theo loại (bạn bè, nhóm lớp, hộp thư Trung tâm), tên đã che liên
 *      lạc, dòng xem trước, giờ ngắn, số chưa đọc, nhãn "Chỉ đọc". Dòng đang mở được tô nền. GV/HV chưa có hộp thư
 *      Trung tâm thì có nút "Nhắn Trung tâm" ở đầu.
 * [EN] The conversation list (G3-14): an icon per kind (friend, class group, centre inbox), contact-masked titles, a
 *      preview line, short times, unread counts and a "Read-only" tag. The open row is highlighted. Teachers/students
 *      without a centre thread get a "Message the centre" button on top.
 * @req 4O, 10
 */
import type { ConversationSummary } from "@ttt/domain/chat";
import { cx, initialsOf } from "@ttt/ui";
import { Megaphone, MessageSquarePlus, UsersRound } from "lucide-react";
import Link from "next/link";
import { openCenterAction } from "@/lib/chat-actions";
import { chatHref, CONVERSATION_KIND_LABEL, listTime } from "@/lib/chat-messages";
import { unreadBadge } from "@/lib/notification-messages";

/**
 * [VI] Danh sách cuộc trò chuyện. / [EN] The conversation list.
 * @req 4O
 */
export function ConversationList({
  items,
  activeId,
  now,
  offerCenter,
}: {
  items: readonly ConversationSummary[];
  activeId: string | null;
  now: Date;
  /** [VI] Hiện nút mở hộp thư Trung tâm. / [EN] Show the centre inbox button. */
  offerCenter: boolean;
}) {
  return (
    <nav aria-label="Các cuộc trò chuyện" className="flex min-h-0 flex-col">
      {offerCenter ? (
        <form action={openCenterAction} className="border-b border-line p-3">
          <button
            type="submit"
            className="flex w-full cursor-pointer items-center gap-3 rounded-ctl bg-brand-soft px-3 py-2.5 text-left text-brand transition-colors hover:bg-brand-soft/70"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white">
              <Megaphone className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">Nhắn Trung tâm</span>
              <span className="block text-xs text-ink/70">Hỏi lịch học, học phí, góp ý…</span>
            </span>
          </button>
        </form>
      ) : null}
      {items.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <MessageSquarePlus className="mx-auto size-10 text-muted" aria-hidden />
          <p className="mt-3 font-semibold text-ink">Chưa có cuộc trò chuyện nào</p>
          <p className="mt-1 text-sm text-muted">
            Nhóm lớp tự có khi bạn vào lớp. Muốn nhắn riêng, hãy kết bạn với người cùng lớp.
          </p>
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
          {items.map((item) => {
            const badge = unreadBadge(item.unread);
            const active = item.id === activeId;
            return (
              <li key={item.id}>
                <Link
                  href={chatHref(item.id)}
                  aria-current={active ? "page" : undefined}
                  data-testid="conversation-row"
                  className={cx(
                    "flex items-center gap-3 px-4 py-3 transition-colors",
                    active ? "bg-brand-soft/60" : "hover:bg-surface-2",
                  )}
                >
                  <span
                    aria-hidden
                    className={cx(
                      "grid size-11 shrink-0 place-items-center rounded-full text-sm font-semibold",
                      item.kind === "CENTER"
                        ? "bg-brand text-white"
                        : item.kind === "CLASS"
                          ? "bg-info-soft text-info"
                          : "bg-brand-soft text-brand",
                    )}
                  >
                    {item.kind === "CLASS" ? (
                      <UsersRound className="size-5" />
                    ) : item.kind === "CENTER" ? (
                      <Megaphone className="size-5" />
                    ) : (
                      initialsOf(item.title)
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span
                        className={cx(
                          "min-w-0 flex-1 truncate text-ink",
                          item.unread > 0 ? "font-bold" : "font-semibold",
                        )}
                      >
                        {item.title}
                      </span>
                      {item.lastMessageAt ? (
                        <span
                          className={cx(
                            "shrink-0 text-xs tabular-nums",
                            item.unread > 0 ? "font-semibold text-brand" : "text-muted",
                          )}
                        >
                          {listTime(item.lastMessageAt, now)}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span
                        className={cx(
                          "min-w-0 flex-1 truncate text-sm",
                          item.unread > 0 ? "font-medium text-ink" : "text-muted",
                        )}
                      >
                        {item.preview || CONVERSATION_KIND_LABEL[item.kind]}
                      </span>
                      {item.readOnly ? (
                        <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
                          Chỉ đọc
                        </span>
                      ) : null}
                      {badge ? (
                        <span
                          className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-danger px-1.5 text-[11px] font-bold text-white"
                          aria-label={`${String(item.unread)} tin chưa đọc`}
                        >
                          {badge}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
