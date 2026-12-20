/**
 * [VI] Khung một cuộc trò chuyện (G3-14), kiểu Zalo: tin chia theo ngày, tin của mình bên phải, tên người gửi khi đổi
 *      người (nhóm lớp), cảnh báo khi tin bị che liên lạc, tin đã thu hồi, ảnh và tệp đính kèm, "Đã xem" ở tin cuối của
 *      mình (1-1, hộp thư), "Xem tin cũ hơn". Tin hiện ngay khi bấm gửi ("Đang gửi", lỗi thì "Gửi lại"). Ô soạn: Enter
 *      để gửi, Shift+Enter xuống dòng, không gửi khi bộ gõ tiếng Việt/tiếng Trung đang ghép chữ.
 *      Cập nhật trực tiếp qua Socket.IO (chỉ nhận mã tin rồi tự tải lại qua máy chủ); mất kết nối thì tự hỏi lại 4 giây
 *      một lần, có kết nối thì 30 giây một lần cho chắc.
 * [EN] One conversation (G3-14), Zalo-style: messages grouped by day, mine on the right, sender names when the speaker
 *      changes (class groups), a warning when contacts were masked, recalled messages, image and file attachments,
 *      "Seen" on my last message (1-1, centre inbox), "Show older messages". A message shows the moment it is sent
 *      ("Sending", "Send again" on failure). Composer: Enter sends, Shift+Enter adds a line, nothing is sent while a
 *      Vietnamese/Chinese IME is composing. Live updates over Socket.IO (ids only, then a server reload); without a
 *      connection it polls every 4 seconds, with one every 30 seconds as a safety net.
 * @req 4O, 6.5, 10
 */
"use client";
import type { ConversationView, MessageView } from "@ttt/domain/chat";
import { CHAT_LIMITS, CHAT_WARNING, RECALLED_TEXT } from "@ttt/domain/chat/client";
import { MATERIAL_ACCEPT, MATERIAL_LIMITS } from "@ttt/domain/materials/client";
import { Button, ConfirmDialog, cx, Dialog, FIELD_CLASS, initialsOf, useToast } from "@ttt/ui";
import {
  ArrowLeft,
  CheckCheck,
  ChevronUp,
  Clock3,
  FileText,
  Megaphone,
  Paperclip,
  RotateCcw,
  SendHorizontal,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  UsersRound,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import type { Socket } from "socket.io-client";
import {
  loadThreadAction,
  markChatReadAction,
  recallChatAction,
  sendAttachmentAction,
  sendChatAction,
} from "@/lib/chat-actions";
import {
  attachmentHref,
  CHAT_PAGE,
  CONVERSATION_KIND_LABEL,
  dayKey,
  dayLabel,
  FILE_STATE_TEXT,
  messageTime,
  sendFailureText,
} from "@/lib/chat-messages";
import { sizeText } from "@/lib/material-messages";

/** [VI] Tin đang gửi hoặc gửi lỗi (chỉ có ở máy này). / [EN] A message being sent or failed (this device only). */
interface PendingMessage {
  tempId: string;
  text: string;
  status: "sending" | "failed";
  error: string | null;
  createdAt: Date;
}

/** [VI] Gộp tin mới vào danh sách theo mã, sắp theo giờ. / [EN] Merges messages by id, sorted by time. */
function merge(current: readonly MessageView[], incoming: readonly MessageView[]): MessageView[] {
  const byId = new Map<string, MessageView>(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return Array.from(byId.values()).sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
}

const POLL_OFFLINE_MS = 4_000;
const POLL_ONLINE_MS = 30_000;
const TYPING_SHOWN_MS = 4_000;
const NEAR_BOTTOM_PX = 120;

/**
 * [VI] Khung trò chuyện có cập nhật trực tiếp. Chiều cao theo khung cha.
 * [EN] The live chat frame. Its height follows the parent.
 * @req 4O, 10
 */
export function ChatThread({ initial, meId }: { initial: ConversationView; meId: string }) {
  const id = initial.id;
  const toast = useToast();
  const [messages, setMessages] = useState<MessageView[]>(initial.messages);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [meta, setMeta] = useState({
    canSend: initial.canSend,
    blocker: initial.blocker,
    seenUpTo: initial.seenUpTo,
    canAttach: initial.canAttach,
  });
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [typing, setTyping] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [recalling, setRecalling] = useState<MessageView | null>(null);
  const [recallBusy, setRecallBusy] = useState(false);

  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const lastMarked = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /** [VI] Tải lại trang tin mới nhất và gộp vào. / [EN] Reloads the latest page and merges it. */
  const refresh = useCallback(async () => {
    const view = await loadThreadAction(id).catch(() => null);
    if (!view) return;
    setMessages((current) => merge(current, view.messages));
    setMeta({
      canSend: view.canSend,
      blocker: view.blocker,
      seenUpTo: view.seenUpTo,
      canAttach: view.canAttach,
    });
  }, [id]);

  // [VI] Kết nối Socket.IO (cùng nguồn, cookie phiên); chỉ nhận mã rồi tự tải lại. / [EN] Socket.IO (same origin,
  //      session cookie); signals carry ids only, then we reload.
  useEffect(() => {
    let stopped = false;
    let socket: Socket | null = null;
    void import("socket.io-client").then(({ io }) => {
      if (stopped) return;
      const options = {
        path: "/socket.io",
        withCredentials: true,
        transports: ["websocket"],
        reconnectionDelay: 2_000,
        reconnectionDelayMax: 30_000,
      };
      const url = process.env.NEXT_PUBLIC_REALTIME_URL;
      socket = url ? io(url, options) : io(options);
      socketRef.current = socket;
      socket.on("connect", () => {
        setConnected(true);
        socket?.emit("join", { conversationId: id }, (ack: { ok?: boolean } | undefined) => {
          if (ack?.ok) void refresh();
        });
      });
      socket.on("disconnect", () => {
        setConnected(false);
      });
      const onSignal = (signal: { conversationId?: string } | undefined) => {
        if (signal?.conversationId === id) void refresh();
      };
      socket.on("message", onSignal);
      socket.on("update", onSignal);
      socket.on("read", onSignal);
      socket.on("typing", (payload: { conversationId?: string; userId?: string } | undefined) => {
        if (payload?.conversationId !== id || !payload.userId || payload.userId === meId) return;
        // [VI] Lấy tên đã che từ tin cũ, không dùng tên gốc gửi qua socket. / [EN] Use the masked name from loaded
        //      messages, never the raw name sent over the socket.
        const known = messagesRef.current.find((message) => message.senderId === payload.userId);
        setTyping(known?.senderName ?? "Có người");
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => {
          setTyping(null);
        }, TYPING_SHOWN_MS);
      });
    });
    return () => {
      stopped = true;
      socket?.emit("leave", { conversationId: id });
      socket?.disconnect();
      socketRef.current = null;
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, [id, meId, refresh]);

  // [VI] Hỏi lại định kỳ khi trang đang mở. / [EN] Periodic reload while the page is visible.
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (document.visibilityState === "visible") void refresh();
      },
      connected ? POLL_ONLINE_MS : POLL_OFFLINE_MS,
    );
    return () => {
      clearInterval(timer);
    };
  }, [connected, refresh]);

  // [VI] Đánh dấu đã xem khi có tin mới của người khác và trang đang hiện. / [EN] Mark seen when others' messages
  //      arrive while the page is visible.
  useEffect(() => {
    const mark = () => {
      const newest = messages.findLast((message) => !message.mine);
      const at = newest ? newest.createdAt.getTime() : 1;
      if (at <= lastMarked.current || document.visibilityState !== "visible") return;
      lastMarked.current = at;
      void markChatReadAction(id).catch(() => undefined);
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => {
      document.removeEventListener("visibilitychange", mark);
    };
  }, [id, messages]);

  // [VI] Giữ vị trí cuộn: tải tin cũ thì giữ chỗ đang đọc, tin mới thì xuống cuối nếu đang ở gần cuối.
  // [EN] Keep the scroll position: older pages keep the reading spot, new messages scroll down when near the end.
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    if (anchor.current) {
      node.scrollTop = node.scrollHeight - anchor.current.height + anchor.current.top;
      anchor.current = null;
    } else if (stick.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages, pending]);

  const loadOlder = async () => {
    const oldest = messages[0];
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    const view = await loadThreadAction(id, oldest.createdAt.toISOString()).catch(() => null);
    setLoadingOlder(false);
    if (!view) {
      toast({ title: "Chưa tải được tin cũ", body: "Hãy thử lại sau ít phút.", tone: "danger" });
      return;
    }
    const node = scroller.current;
    if (node) anchor.current = { height: node.scrollHeight, top: node.scrollTop };
    setHasMore(view.hasMore);
    setMessages((current) => merge(view.messages, current));
  };

  const deliver = async (tempId: string, text: string) => {
    const result = await sendChatAction(id, text).catch(() => null);
    if (result?.ok) {
      setPending((list) => list.filter((item) => item.tempId !== tempId));
      setMessages((current) => merge(current, [result.message]));
      if (result.message.maskedWarning) {
        toast({ title: "Đã ẩn thông tin liên lạc", body: CHAT_WARNING, tone: "info" });
      }
      return;
    }
    const error = result ? result.text : sendFailureText("unavailable");
    setPending((list) =>
      list.map((item) =>
        item.tempId === tempId ? { ...item, status: "failed" as const, error } : item,
      ),
    );
    // [VI] Bị chặn gửi (hết là bạn, bị khóa…) thì tải lại để hiện lý do. / [EN] When blocked, reload to show why.
    if (result && result.reason !== "unavailable") void refresh();
  };

  const send = (text: string) => {
    const tempId = `tmp-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`;
    stick.current = true;
    setPending((list) => [
      ...list,
      { tempId, text, status: "sending", error: null, createdAt: new Date() },
    ]);
    void deliver(tempId, text);
  };

  const retry = (item: PendingMessage) => {
    setPending((list) =>
      list.map((entry) =>
        entry.tempId === item.tempId
          ? { ...entry, status: "sending" as const, error: null }
          : entry,
      ),
    );
    void deliver(item.tempId, item.text);
  };

  const confirmRecall = async () => {
    if (!recalling) return;
    setRecallBusy(true);
    const result = await recallChatAction(recalling.id).catch(() => null);
    setRecallBusy(false);
    setRecalling(null);
    if (result?.ok) {
      toast({ title: "Đã thu hồi tin nhắn", tone: "success" });
      void refresh();
    } else {
      toast({
        title: "Chưa thu hồi được",
        body: result?.text ?? "Hãy thử lại sau ít phút.",
        tone: "danger",
      });
    }
  };

  const onScroll = () => {
    const node = scroller.current;
    if (node)
      stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < NEAR_BOTTOM_PX;
  };

  const now = new Date();
  const seenAt = meta.seenUpTo?.getTime() ?? 0;
  const lastMine = messages.findLast((message) => message.mine);
  const showNames = initial.kind !== "DIRECT";
  const KindIcon =
    initial.kind === "CLASS" ? UsersRound : initial.kind === "CENTER" ? Megaphone : null;

  return (
    <section
      aria-label={`Trò chuyện: ${initial.title}`}
      className="flex h-full min-h-0 flex-col overflow-hidden bg-surface lg:rounded-card lg:border lg:border-line lg:shadow-card"
    >
      <header className="flex items-center gap-3 border-b border-line px-2 py-2 sm:px-4">
        <Link
          href={CHAT_PAGE}
          aria-label="Quay lại danh sách tin nhắn"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-ink hover:bg-surface-2 lg:hidden"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <span
          aria-hidden
          className={cx(
            "grid size-10 shrink-0 place-items-center rounded-full font-semibold",
            initial.kind === "CENTER"
              ? "bg-brand text-white"
              : initial.kind === "CLASS"
                ? "bg-info-soft text-info"
                : "bg-brand-soft text-brand",
          )}
        >
          {KindIcon ? <KindIcon className="size-5" /> : initialsOf(initial.title)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold text-ink" data-testid="chat-title">
            {initial.title}
          </h1>
          <p className="truncate text-xs text-muted" aria-live="polite">
            {typing ? (
              <span className="font-medium text-brand">{typing} đang soạn tin…</span>
            ) : (
              CONVERSATION_KIND_LABEL[initial.kind]
            )}
          </p>
        </div>
      </header>

      <div
        ref={scroller}
        onScroll={onScroll}
        role="log"
        aria-label={`Tin nhắn với ${initial.title}`}
        className="min-h-0 flex-1 overflow-y-auto bg-surface-2/40 px-3 py-4 sm:px-5"
      >
        {hasMore ? (
          <div className="mb-3 flex justify-center">
            <button
              type="button"
              onClick={() => void loadOlder()}
              disabled={loadingOlder}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink shadow-sm transition-colors hover:bg-surface-2 disabled:cursor-wait disabled:opacity-60"
            >
              <ChevronUp className="size-4" aria-hidden />
              {loadingOlder ? "Đang tải…" : "Xem tin cũ hơn"}
            </button>
          </div>
        ) : null}

        {messages.length === 0 && pending.length === 0 ? (
          <div className="grid h-full place-items-center px-6 text-center">
            <div>
              <p className="font-heading text-lg text-ink">Chưa có tin nhắn</p>
              <p className="mt-1 text-sm text-muted">
                {meta.canSend
                  ? "Gửi lời chào đầu tiên nhé. Số điện thoại, link liên lạc trong tin sẽ được che theo quy định."
                  : "Cuộc trò chuyện này chưa có tin nào."}
              </p>
            </div>
          </div>
        ) : null}

        <ol className="space-y-1">
          {messages.map((message, index) => {
            const previous = messages[index - 1];
            const day = dayKey(message.createdAt);
            const newDay = !previous || dayKey(previous.createdAt) !== day;
            const showName =
              showNames && !message.mine && (newDay || previous.senderId !== message.senderId);
            const seen =
              initial.kind !== "CLASS" &&
              message.id === lastMine?.id &&
              message.createdAt.getTime() <= seenAt;
            return (
              <li key={message.id} data-testid="chat-message" data-mine={message.mine}>
                {newDay ? (
                  <p className="my-3 text-center">
                    <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-muted shadow-sm">
                      {dayLabel(message.createdAt, now)}
                    </span>
                  </p>
                ) : null}
                <div className={cx("flex flex-col", message.mine ? "items-end" : "items-start")}>
                  {showName ? (
                    <p className="mt-2 mb-0.5 px-1 text-xs font-semibold text-muted">
                      {message.senderName}
                    </p>
                  ) : null}
                  <Bubble message={message} />
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 px-1 text-[11px] text-muted tabular-nums">
                    <time dateTime={message.createdAt.toISOString()}>
                      {messageTime(message.createdAt)}
                    </time>
                    {seen ? (
                      <span className="inline-flex items-center gap-0.5 text-brand">
                        <CheckCheck className="size-3.5" aria-hidden />
                        Đã xem
                      </span>
                    ) : null}
                    {message.canRecall ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRecalling(message);
                        }}
                        className="inline-flex min-h-7 cursor-pointer items-center gap-0.5 rounded px-1 font-medium hover:text-ink hover:underline"
                      >
                        <Undo2 className="size-3" aria-hidden />
                        Thu hồi
                      </button>
                    ) : null}
                  </p>
                  {message.maskedWarning ? (
                    <p
                      role="note"
                      className="mt-0.5 flex max-w-[85%] items-start gap-1 rounded-lg bg-warning-soft px-2 py-1 text-xs text-warning sm:max-w-[70%]"
                    >
                      <ShieldAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                      {CHAT_WARNING}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
          {pending.map((item) => (
            <li key={item.tempId} className="flex flex-col items-end" data-testid="chat-pending">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-primary-fg opacity-70 sm:max-w-[70%]">
                {item.text}
              </div>
              {item.status === "sending" ? (
                <p className="mt-0.5 inline-flex items-center gap-1 px-1 text-[11px] text-muted">
                  <Clock3 className="size-3" aria-hidden />
                  Đang gửi
                </p>
              ) : (
                <div className="mt-0.5 max-w-[85%] px-1 text-right text-xs sm:max-w-[70%]">
                  <p className="font-semibold text-danger" role="alert">
                    Chưa gửi được. {item.error}
                  </p>
                  <div className="mt-0.5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        retry(item);
                      }}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded px-1.5 font-medium text-ink hover:underline"
                    >
                      <RotateCcw className="size-3" aria-hidden />
                      Gửi lại
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPending((list) => list.filter((entry) => entry.tempId !== item.tempId));
                      }}
                      className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded px-1.5 text-muted hover:underline"
                    >
                      <X className="size-3" aria-hidden />
                      Bỏ
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>

      <Composer
        conversationId={id}
        canSend={meta.canSend}
        blockerText={meta.blocker ? sendFailureText(meta.blocker) : null}
        canAttach={meta.canAttach}
        onSend={send}
        onTyping={() => socketRef.current?.emit("typing", { conversationId: id })}
        onAttached={(message) => {
          stick.current = true;
          setMessages((current) => merge(current, [message]));
        }}
      />

      <ConfirmDialog
        open={recalling !== null}
        onClose={() => {
          setRecalling(null);
        }}
        onConfirm={() => void confirmRecall()}
        title="Thu hồi tin nhắn?"
        consequence={`Mọi người sẽ chỉ thấy câu “${RECALLED_TEXT}”. Không hoàn tác được.`}
        confirmLabel="Thu hồi"
        danger
        pending={recallBusy}
      />
    </section>
  );
}

/** [VI] Nội dung một bong bóng tin. / [EN] One message bubble. */
function Bubble({ message }: { message: MessageView }) {
  if (message.recalled) {
    return (
      <div className="max-w-[85%] rounded-2xl border border-dashed border-line px-3.5 py-2 text-sm text-muted italic sm:max-w-[70%]">
        {RECALLED_TEXT}
      </div>
    );
  }
  const tone = message.mine
    ? "rounded-br-md bg-primary text-primary-fg"
    : "rounded-bl-md bg-surface text-ink shadow-sm ring-1 ring-line";
  // [VI] G5-04: tệp chưa quét xong hoặc bị giữ thì người khác chỉ thấy câu báo; người gửi vẫn thấy tệp của mình.
  // [EN] G5-04: a file not yet scanned or held shows others only a notice; the sender still sees their own file.
  const fileState = message.file?.state ?? "ready";
  const fileOpen = fileState === "ready" || message.mine;
  return (
    <div
      className={cx(
        "max-w-[85%] overflow-hidden rounded-2xl text-[15px] leading-relaxed break-words whitespace-pre-wrap sm:max-w-[70%]",
        tone,
      )}
    >
      {message.file && !fileOpen ? (
        <p
          className="flex items-center gap-2 bg-surface-2 px-3.5 py-2.5 text-sm text-muted"
          data-testid="file-hidden"
        >
          <ShieldCheck className="size-5 shrink-0" aria-hidden />
          {FILE_STATE_TEXT[fileState === "held" ? "held" : "checking"]}
        </p>
      ) : null}
      {message.kind === "IMAGE" && message.file && fileOpen ? (
        <a href={attachmentHref(message.id)} target="_blank" rel="noopener" className="block">
          {/* [VI] Ảnh qua link tạm của máy chủ, không tối ưu được bằng next/image. / [EN] Images come through a
              short-lived server link, so next/image cannot optimise them. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={attachmentHref(message.id)}
            alt={message.file.name}
            loading="lazy"
            className="max-h-72 w-full bg-surface-2 object-cover"
          />
        </a>
      ) : null}
      {message.kind === "FILE" && message.file && fileOpen ? (
        <a
          href={attachmentHref(message.id)}
          target="_blank"
          rel="noopener"
          className={cx(
            "flex items-center gap-3 px-3.5 py-2.5 hover:opacity-90",
            message.mine ? "bg-black/10" : "bg-surface-2",
          )}
        >
          <FileText className="size-8 shrink-0" aria-hidden />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{message.file.name}</span>
            <span className="block text-xs opacity-80">{sizeText(message.file.size)} · Mở tệp</span>
          </span>
        </a>
      ) : null}
      {message.file && fileOpen && fileState !== "ready" ? (
        <p className="px-3.5 pt-1.5 text-xs opacity-80" data-testid="file-state">
          {FILE_STATE_TEXT[fileState]}
        </p>
      ) : null}
      {message.text ? <p className="px-3.5 py-2">{message.text}</p> : null}
    </div>
  );
}

/** [VI] Ô soạn tin, nút gửi tệp (ai gửi tin được đều gửi tệp được, G5-04), hoặc lý do không gửi được. / [EN] The
 *      composer, the attach button (anyone who may send, G5-04), or why sending is blocked. */
function Composer({
  conversationId,
  canSend,
  blockerText,
  canAttach,
  onSend,
  onTyping,
  onAttached,
}: {
  conversationId: string;
  canSend: boolean;
  blockerText: string | null;
  canAttach: boolean;
  onSend: (text: string) => void;
  onTyping: () => void;
  onAttached: (message: MessageView) => void;
}) {
  const [draft, setDraft] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  if (!canSend) {
    return (
      <p
        className="border-t border-line px-4 py-3 text-center text-sm text-muted"
        data-testid="chat-blocked"
      >
        {blockerText ?? "Bạn không gửi được tin vào cuộc trò chuyện này."}
      </p>
    );
  }

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft("");
    if (field.current) field.current.style.height = "";
    field.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setDraft(event.target.value);
    onTyping();
    // [VI] Ô tự cao theo nội dung, tối đa ~5 dòng. / [EN] The box grows with its content, up to ~5 lines.
    event.target.style.height = "auto";
    event.target.style.height = `${String(Math.min(event.target.scrollHeight, 140))}px`;
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="border-t border-line bg-surface p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3"
    >
      <div className="flex items-end gap-2">
        {canAttach ? (
          <>
            <button
              type="button"
              aria-label="Gửi ảnh hoặc tệp"
              onClick={() => picker.current?.click()}
              className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-ctl text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <Paperclip className="size-5" aria-hidden />
            </button>
            <input
              ref={picker}
              type="file"
              accept={MATERIAL_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              data-testid="chat-file-input"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
          </>
        ) : null}
        <label htmlFor={`composer-${conversationId}`} className="sr-only">
          Soạn tin nhắn
        </label>
        <textarea
          id={`composer-${conversationId}`}
          ref={field}
          rows={1}
          value={draft}
          maxLength={CHAT_LIMITS.bodyMax}
          placeholder="Nhập tin nhắn…"
          onChange={onChange}
          onKeyDown={onKeyDown}
          className="max-h-36 min-h-11 flex-1 resize-none rounded-ctl border border-line bg-surface-2/50 px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 focus:border-ink/40 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand"
        />
        <button
          type="submit"
          disabled={draft.trim() === ""}
          aria-label="Gửi"
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-ctl bg-cta text-cta-fg transition-colors hover:bg-cta-hover disabled:cursor-not-allowed disabled:opacity-40"
        >
          <SendHorizontal className="size-5" aria-hidden />
        </button>
      </div>
      {draft.length > CHAT_LIMITS.bodyMax - 200 ? (
        <p className="mt-1 px-1 text-right text-xs text-muted tabular-nums">
          {draft.length}/{CHAT_LIMITS.bodyMax}
        </p>
      ) : null}
      <AttachDialog
        conversationId={conversationId}
        file={file}
        onClose={() => {
          setFile(null);
        }}
        onSent={(message) => {
          setFile(null);
          onAttached(message);
        }}
      />
    </form>
  );
}

/** [VI] Hộp xác nhận gửi tệp, có chú thích. / [EN] The attachment confirm dialog with an optional caption. */
function AttachDialog({
  conversationId,
  file,
  onClose,
  onSent,
}: {
  conversationId: string;
  file: File | null;
  onClose: () => void;
  onSent: (message: MessageView) => void;
}) {
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooLarge = file !== null && file.size > MATERIAL_LIMITS.maxBytes;

  const close = () => {
    setCaption("");
    setError(null);
    onClose();
  };

  const upload = async () => {
    if (!file || tooLarge) return;
    setBusy(true);
    setError(null);
    const data = new FormData();
    data.set("conversationId", conversationId);
    data.set("file", file);
    data.set("caption", caption);
    const result = await sendAttachmentAction(data).catch(() => null);
    setBusy(false);
    if (result?.ok) {
      setCaption("");
      onSent(result.message);
    } else {
      setError(result ? result.text : sendFailureText("unavailable"));
    }
  };

  return (
    <Dialog
      open={file !== null}
      onClose={close}
      title="Gửi ảnh hoặc tệp"
      description="Tệp được kiểm tra tự động trước khi người khác mở được. Tệp có số điện thoại, mã QR hay link liên lạc sẽ bị giữ lại chờ Chủ trung tâm duyệt."
      footer={
        <>
          <Button type="button" variant="secondary" onClick={close} disabled={busy}>
            Quay lại
          </Button>
          <Button type="button" onClick={() => void upload()} disabled={busy || tooLarge}>
            {busy ? "Đang gửi…" : "Gửi tệp"}
          </Button>
        </>
      }
    >
      {file ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 rounded-ctl bg-surface-2 px-3 py-2 text-sm">
            <FileText className="size-5 shrink-0 text-muted" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
            <span className="text-muted tabular-nums">{sizeText(file.size)}</span>
          </p>
          {tooLarge ? (
            <p className="text-sm font-semibold text-danger" role="alert">
              {sendFailureText("file_too_large")}
            </p>
          ) : null}
          <label className="block text-sm font-semibold" htmlFor={`caption-${conversationId}`}>
            Chú thích (không bắt buộc)
          </label>
          <textarea
            id={`caption-${conversationId}`}
            value={caption}
            maxLength={CHAT_LIMITS.bodyMax}
            rows={2}
            onChange={(event) => {
              setCaption(event.target.value);
            }}
            className={cx(FIELD_CLASS, "resize-none")}
          />
          {error ? (
            <p className="text-sm font-semibold text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
