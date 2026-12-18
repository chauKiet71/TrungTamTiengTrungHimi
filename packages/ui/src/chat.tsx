/**
 * [VI] Khung trò chuyện (mục 2A.3; nối dữ liệu thật ở G3): danh sách tin chia theo ngày, tin của mình bên phải, tin
 *      người khác bên trái kèm tên khi đổi người, trạng thái "đang gửi"/"chưa gửi được" để hiện tin ngay khi bấm gửi
 *      (mục 2A.1), dấu báo tin đã che thông tin liên lạc (mục 6). Ô soạn: Enter để gửi, Shift+Enter xuống dòng, không
 *      gửi khi bộ gõ tiếng Việt/tiếng Trung đang ghép chữ.
 * [EN] Chat frame (section 2A.3; wired to real data in G3): messages grouped by day, mine on the right, others on the
 *      left with the name when the speaker changes, "sending"/"not sent" states so a message shows the moment it is
 *      sent (section 2A.1), and a marker for messages whose contact details were masked (section 6). Composer: Enter
 *      sends, Shift+Enter adds a line, nothing is sent while a Vietnamese/Chinese IME is still composing.
 * @req 10, 4O, 6
 * @see implementation-plan 2A.1, 2A.3
 */
"use client";
import { Clock3, RotateCcw, SendHorizontal, ShieldAlert } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { longDay, todayInVietnam } from "./logic/calendar";
import { StateView, type EmptyCopy, type ErrorCopy, type ViewState } from "./surface";
import { cx } from "./styles";

/** [VI] Một tin nhắn. / [EN] One message. */
export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  /** [VI] Thời điểm gửi, chuỗi ISO. / [EN] Send time, ISO string. */
  sentAt: string;
  status?: "sending" | "sent" | "failed";
  /** [VI] Đã che số điện thoại/link (mục 6). / [EN] Phone numbers/links were masked (section 6). */
  masked?: boolean;
}

/** [VI] Độ dài tối đa một tin. / [EN] Maximum message length. */
export const CHAT_MAX_LENGTH = 2000;

/** [VI] Một tin đã tính sẵn cách hiện. / [EN] A message with its display decided. */
interface MessageRow {
  message: ChatMessage;
  day: string;
  showDay: boolean;
  mine: boolean;
  showName: boolean;
}

/**
 * [VI] Quyết định dòng ngày và tên người gửi cho từng tin (hiện tên khi đổi người hoặc sang ngày mới).
 * [EN] Decides the day separator and sender name per message (name shown when the speaker or the day changes).
 */
function layoutMessages(messages: readonly ChatMessage[], meId: string): MessageRow[] {
  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const day = todayInVietnam(new Date(message.sentAt));
    const showDay = !previous || todayInVietnam(new Date(previous.sentAt)) !== day;
    const mine = message.authorId === meId;
    return {
      message,
      day,
      showDay,
      mine,
      showName: !mine && (showDay || previous.authorId !== message.authorId),
    };
  });
}

const TIME = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * [VI] Khung trò chuyện. Chiều cao theo khung cha (đặt cha cao cố định hoặc flex).
 * [EN] Chat frame. Its height follows the parent (give the parent a fixed height or flex).
 * @req 10, 4O
 */
export function ChatFrame({
  title,
  subtitle,
  headerActions,
  meId,
  messages,
  onSend,
  onRetry,
  state = "ready",
  empty,
  error,
  disabledReason,
}: {
  title: string;
  subtitle?: string;
  headerActions?: ReactNode;
  meId: string;
  messages: readonly ChatMessage[];
  onSend: (text: string) => void;
  onRetry?: (id: string) => void;
  state?: ViewState;
  empty: EmptyCopy;
  error?: ErrorCopy;
  /** [VI] Có thì khóa ô soạn và nói lý do. / [EN] When set, locks the composer and says why. */
  disabledReason?: string;
}) {
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // [VI] Có tin mới thì cuộn xuống cuối. / [EN] Scroll to the end when a message arrives.
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length]);

  const send = (event?: SyntheticEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || disabledReason) return;
    onSend(text);
    setDraft("");
    if (field.current) field.current.style.height = "";
    field.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
  };

  const today = todayInVietnam();

  return (
    <div className="flex h-full min-h-96 flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold text-ink">{title}</h2>
          {subtitle ? <p className="truncate text-xs text-muted">{subtitle}</p> : null}
        </div>
        {headerActions}
      </div>

      <div
        ref={scroller}
        role="log"
        aria-label={`Tin nhắn ${title}`}
        className="flex-1 space-y-1 overflow-y-auto px-3 py-4 sm:px-4"
      >
        <StateView
          state={state === "ready" && messages.length === 0 ? "empty" : state}
          empty={{ illustration: "chat", ...empty }}
          error={error}
        >
          {layoutMessages(messages, meId).map(({ message, day, showDay, mine, showName }) => {
            return (
              <div key={message.id}>
                {showDay ? (
                  <p className="my-3 text-center text-xs font-semibold text-muted">
                    {day === today ? "Hôm nay" : longDay(day)}
                  </p>
                ) : null}
                <div className={cx("flex flex-col", mine ? "items-end" : "items-start")}>
                  {showName ? (
                    <p className="mt-2 mb-0.5 px-1 text-xs font-semibold text-muted">
                      {message.authorName}
                    </p>
                  ) : null}
                  <div
                    className={cx(
                      "max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] leading-relaxed break-words whitespace-pre-wrap sm:max-w-[70%]",
                      mine
                        ? "rounded-br-md bg-primary text-primary-fg"
                        : "rounded-bl-md bg-surface-2 text-ink",
                      message.status === "sending" && "opacity-70",
                    )}
                  >
                    {message.body}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1.5 px-1 text-[11px] text-muted tabular-nums">
                    {message.masked ? (
                      <span className="inline-flex items-center gap-1 text-warning">
                        <ShieldAlert className="size-3.5" aria-hidden />
                        Đã ẩn thông tin liên lạc
                      </span>
                    ) : null}
                    {message.status === "sending" ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock3 className="size-3" aria-hidden />
                        Đang gửi
                      </span>
                    ) : message.status === "failed" ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-danger">
                        Chưa gửi được
                        {onRetry ? (
                          <button
                            type="button"
                            onClick={() => {
                              onRetry(message.id);
                            }}
                            className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded px-1.5 underline-offset-2 hover:underline"
                          >
                            <RotateCcw className="size-3" aria-hidden />
                            Gửi lại
                          </button>
                        ) : null}
                      </span>
                    ) : (
                      <time dateTime={message.sentAt}>{TIME.format(new Date(message.sentAt))}</time>
                    )}
                  </p>
                </div>
              </div>
            );
          })}
        </StateView>
      </div>

      <form onSubmit={send} className="border-t border-line p-2 sm:p-3">
        {disabledReason ? (
          <p className="px-2 py-2 text-center text-sm text-muted">{disabledReason}</p>
        ) : (
          <div className="flex items-end gap-2">
            <label htmlFor="chat-composer" className="sr-only">
              Soạn tin nhắn
            </label>
            <textarea
              id="chat-composer"
              ref={field}
              rows={1}
              value={draft}
              maxLength={CHAT_MAX_LENGTH}
              placeholder="Nhập tin nhắn…"
              onChange={(event) => {
                setDraft(event.target.value);
                // [VI] Ô tự cao theo nội dung, tối đa ~5 dòng. / [EN] The box grows with its content, up to ~5 lines.
                event.target.style.height = "auto";
                event.target.style.height = `${String(Math.min(event.target.scrollHeight, 140))}px`;
              }}
              onKeyDown={onKeyDown}
              className="max-h-36 min-h-11 flex-1 resize-none rounded-ctl border border-line bg-surface-2/50 px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 focus:border-ink/40 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand"
            />
            <button
              type="submit"
              disabled={draft.trim() === ""}
              aria-label="Gửi"
              className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-ctl bg-primary text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SendHorizontal className="size-5" aria-hidden />
            </button>
          </div>
        )}
        {draft.length > CHAT_MAX_LENGTH - 200 ? (
          <p className="mt-1 px-1 text-right text-xs text-muted tabular-nums">
            {draft.length}/{CHAT_MAX_LENGTH}
          </p>
        ) : null}
      </form>
    </div>
  );
}
