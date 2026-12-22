/**
 * [VI] Chủ TT đọc một cuộc trò chuyện bất kỳ (6.5, G3-14): bản đã che, tên thật người gửi, 40 tin mỗi trang, "Xem tin cũ
 *      hơn". Mỗi tin có nút xem bản gốc và thu hồi hộ. Mỗi lần mở trang được ghi nhật ký (chat.read).
 * [EN] The owner reads any conversation (6.5, G3-14): masked text, real sender names, 40 per page, "Show older". Each
 *      message has view-original and recall buttons. Every page view is audited (chat.read).
 * @req 6.5, 7, 10
 */
import { chatRuntime, oversightConversation } from "@ttt/domain/chat";
import { Badge, buttonClass, cx, NoticeBox } from "@ttt/ui";
import { ArrowLeft, ChevronUp, Eye, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  OwnerRecallButton,
  ReleaseFileButton,
  ViewOriginalButton,
} from "@/components/chat/oversight-controls";
import {
  attachmentHref,
  CONVERSATION_KIND_LABEL,
  dayLabel,
  FILE_STATE_TEXT,
  messageTime,
  OVERSIGHT_DONE,
  OVERSIGHT_PAGE,
  oversightHref,
} from "@/lib/chat-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Đọc cuộc trò chuyện" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang Chủ TT đọc một cuộc trò chuyện. / [EN] The owner's conversation reading page.
 * @req 6.5
 */
export default function OversightConversationPage(
  props: PageProps<"/quan-tri/giam-sat-chat/[id]">,
) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-3 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton mt-6 h-16 rounded-card" />
          <div className="skeleton h-16 rounded-card" />
        </div>
      }
    >
      <Reader {...props} />
    </Suspense>
  );
}

async function Reader({ params, searchParams }: PageProps<"/quan-tri/giam-sat-chat/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const query = await searchParams;
  const rawBefore = first(query.truoc);
  const before = rawBefore ? new Date(rawBefore) : null;
  const cursor = before && !Number.isNaN(before.getTime()) ? before : null;
  const view = await oversightConversation(chatRuntime(), session, id, { before: cursor });
  if (!view) notFound();
  const done = OVERSIGHT_DONE[first(query.xong) ?? ""];
  const now = new Date();
  const here = cursor
    ? `${oversightHref(id)}?truoc=${encodeURIComponent(cursor.toISOString())}`
    : oversightHref(id);
  const oldest = view.messages[0];

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={OVERSIGHT_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Giám sát chat
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">{view.title}</h1>
      <p className="mt-1 text-muted">{CONVERSATION_KIND_LABEL[view.kind]}</p>
      <div className="mt-4">
        <NoticeBox tone="info" title="Bạn đang đọc với quyền Chủ TT.">
          Lần đọc này đã được ghi vào nhật ký. Nội dung hiển thị là bản đã che; bấm “Xem bản gốc”
          khi cần xử lý vi phạm.
        </NoticeBox>
      </div>
      {done ? (
        <div className="mt-4">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {view.hasMore && oldest ? (
          <Link
            href={`${oversightHref(id)}?truoc=${encodeURIComponent(oldest.createdAt.toISOString())}`}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            <ChevronUp className="size-4" aria-hidden />
            Xem tin cũ hơn
          </Link>
        ) : null}
        {cursor ? (
          <Link href={oversightHref(id)} className={buttonClass({ variant: "ghost", size: "sm" })}>
            Về tin mới nhất
          </Link>
        ) : null}
      </div>

      {view.messages.length === 0 ? (
        <p className="mt-6 rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center text-muted">
          Chưa có tin nhắn nào.
        </p>
      ) : (
        <ol className="mt-4 space-y-3">
          {view.messages.map((message, index) => {
            const previous = view.messages[index - 1];
            const newDay =
              !previous || dayLabel(previous.createdAt, now) !== dayLabel(message.createdAt, now);
            return (
              <li key={message.id} data-testid="oversight-message">
                {newDay ? (
                  <p className="my-3 text-center text-xs font-semibold text-muted">
                    {dayLabel(message.createdAt, now)}
                  </p>
                ) : null}
                <article className="rounded-card border border-line bg-surface p-3 shadow-sm">
                  <header className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="font-semibold">{message.senderName}</span>
                    <time
                      className="text-xs text-muted tabular-nums"
                      dateTime={message.createdAt.toISOString()}
                    >
                      {messageTime(message.createdAt)}
                    </time>
                    {message.recalled ? (
                      <span className="text-xs font-semibold text-muted">· đã thu hồi</span>
                    ) : null}
                  </header>
                  {message.file ? (
                    <a
                      href={attachmentHref(message.id)}
                      target="_blank"
                      rel="noopener"
                      className="mt-2 inline-flex items-center gap-2 rounded-ctl bg-surface-2 px-3 py-2 text-sm font-medium hover:underline"
                    >
                      <FileText className="size-4" aria-hidden />
                      {message.file.name}
                    </a>
                  ) : null}
                  {message.file && message.file.state !== "ready" ? (
                    <Badge tone="warning">{FILE_STATE_TEXT[message.file.state]}</Badge>
                  ) : null}
                  {message.text ? (
                    <p
                      className={cx(
                        "mt-1 text-[15px] break-words whitespace-pre-wrap",
                        message.recalled && "text-muted italic",
                      )}
                    >
                      {message.text}
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-1 border-t border-line pt-2">
                    <ViewOriginalButton messageId={message.id} />
                    {message.recalled ? null : (
                      <OwnerRecallButton messageId={message.id} back={here} />
                    )}
                    {message.file?.state === "held" && !message.recalled ? (
                      <ReleaseFileButton messageId={message.id} back={here} />
                    ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted">
        <Eye className="size-3.5" aria-hidden />
        Chỉ Chủ TT xem được trang này.
      </p>
    </div>
  );
}
