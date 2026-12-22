/**
 * [VI] Trang "Giám sát chat" của Chủ TT (6.5, G3-14). Thẻ "Tin bị gắn cờ": tin bị che / nghi lách luật, mới nhất trước,
 *      kèm số vi phạm 7 ngày và tình trạng khóa của người gửi; thao tác xem bản gốc, đọc cuộc trò chuyện, thu hồi hộ,
 *      tạm khóa / mở lại chat. Thẻ "Mọi cuộc trò chuyện": chỉ tên (không nội dung), lọc theo loại, bấm để đọc (có
 *      audit). Mỗi lần mở trang tin bị gắn cờ được ghi nhật ký.
 * [EN] The owner's "Chat oversight" page (6.5, G3-14). "Flagged" tab: masked / suspicious messages, newest first, with
 *      the sender's 7-day violations and suspension; actions view original, read conversation, recall, suspend / lift.
 *      "All conversations" tab: names only (no content), filter by kind, click to read (audited). Every flagged-page
 *      view is audited.
 * @req 6.5, 7, 10
 */
import {
  chatRuntime,
  flaggedOverview,
  oversightConversations,
  type ConversationKindId,
  type FlaggedRow,
} from "@ttt/domain/chat";
import { Badge, cx, NoticeBox, Pagination } from "@ttt/ui";
import { BookOpen, FileText, Flag, MessagesSquare, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import {
  LiftButton,
  OwnerRecallButton,
  ReleaseFileButton,
  SuspendButton,
  ViewOriginalButton,
} from "@/components/chat/oversight-controls";
import {
  attachmentHref,
  CONVERSATION_KIND_LABEL,
  FILE_STATE_TEXT,
  FLAG_LABEL,
  listTime,
  OVERSIGHT_DONE,
  OVERSIGHT_PAGE,
  oversightHref,
  SUSPEND_FAILURE_TEXT,
} from "@/lib/chat-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Giám sát chat" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const KINDS: readonly ConversationKindId[] = ["DIRECT", "CLASS", "CENTER"];

const STAMP = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * [VI] Trang giám sát chat. / [EN] The chat oversight page.
 * @req 6.5
 */
export default function OversightPage(props: PageProps<"/quan-tri/giam-sat-chat">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-3 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-56 rounded" />
          <div className="skeleton mt-6 h-28 rounded-card" />
          <div className="skeleton h-28 rounded-card" />
        </div>
      }
    >
      <OversightScreen {...props} />
    </Suspense>
  );
}

async function OversightScreen({ searchParams }: PageProps<"/quan-tri/giam-sat-chat">) {
  const session = await requireSession();
  const query = await searchParams;
  const tab = first(query.tab) === "tat-ca" ? "all" : "flagged";
  const page = Number(first(query.trang)) || 1;
  const rawKind = first(query.loai);
  const kind = KINDS.find((value) => value === rawKind) ?? null;
  const deps = chatRuntime();
  const now = new Date();
  const done = OVERSIGHT_DONE[first(query.xong) ?? ""];
  const failureKey = first(query.loi);
  const failure = failureKey
    ? (SUSPEND_FAILURE_TEXT[failureKey] ?? SUSPEND_FAILURE_TEXT.unavailable)
    : null;

  const flagged = tab === "flagged" ? await flaggedOverview(deps, session, page) : null;
  const all = tab === "all" ? await oversightConversations(deps, session, { kind, page }) : null;
  if (!flagged && !all) notFound();

  const params = new URLSearchParams();
  if (tab === "all") params.set("tab", "tat-ca");
  if (kind) params.set("loai", kind);
  if (page > 1) params.set("trang", String(page));
  const back = params.size > 0 ? `${OVERSIGHT_PAGE}?${params.toString()}` : OVERSIGHT_PAGE;

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="font-heading text-3xl leading-tight">Giám sát chat</h1>
      <p className="mt-1 max-w-2xl text-muted">
        Tin bị che thông tin liên lạc hoặc nghi lách luật. Mọi lần xem, đọc bản gốc, thu hồi hay
        khóa chat đều được ghi vào nhật ký hệ thống.
      </p>

      <div
        className="mt-5 inline-flex rounded-ctl border border-line bg-surface p-1"
        role="tablist"
      >
        <TabLink
          href={OVERSIGHT_PAGE}
          active={tab === "flagged"}
          icon={<Flag className="size-4" aria-hidden />}
        >
          Tin bị gắn cờ
        </TabLink>
        <TabLink
          href={`${OVERSIGHT_PAGE}?tab=tat-ca`}
          active={tab === "all"}
          icon={<MessagesSquare className="size-4" aria-hidden />}
        >
          Mọi cuộc trò chuyện
        </TabLink>
      </div>

      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}
      {failure ? (
        <div className="mt-5">
          <NoticeBox tone="danger" title={failure} live />
        </div>
      ) : null}

      {flagged ? (
        <>
          <p className="mt-6 text-sm text-muted">{flagged.total} tin bị gắn cờ.</p>
          {flagged.rows.length === 0 ? (
            <div className="mt-4 rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center">
              <ShieldAlert className="mx-auto size-10 text-success" aria-hidden />
              <p className="mt-3 font-semibold">Chưa có tin nào bị gắn cờ.</p>
            </div>
          ) : (
            <ul className="mt-3 space-y-3">
              {flagged.rows.map((row) => (
                <FlaggedCard key={row.id} row={row} back={back} now={now} />
              ))}
            </ul>
          )}
          <div className="mt-6">
            <Pagination
              page={flagged.page}
              pageCount={flagged.pageCount}
              hrefFor={(target) => `${OVERSIGHT_PAGE}?trang=${String(target)}`}
              linkComponent={Link}
            />
          </div>
        </>
      ) : null}

      {all ? (
        <>
          <div className="mt-6 flex flex-wrap gap-2" aria-label="Lọc theo loại">
            <FilterChip href={`${OVERSIGHT_PAGE}?tab=tat-ca`} active={kind === null}>
              Tất cả
            </FilterChip>
            {KINDS.map((value) => (
              <FilterChip
                key={value}
                href={`${OVERSIGHT_PAGE}?tab=tat-ca&loai=${value}`}
                active={kind === value}
              >
                {CONVERSATION_KIND_LABEL[value]}
              </FilterChip>
            ))}
          </div>
          {all.rows.length === 0 ? (
            <p className="mt-6 rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center text-muted">
              Chưa có cuộc trò chuyện nào có tin.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
              {all.rows.map((row) => (
                <li key={row.id}>
                  <Link
                    href={oversightHref(row.id)}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                    data-testid="oversight-conversation"
                  >
                    <BookOpen className="size-5 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{row.title}</span>
                      <span className="block text-sm text-muted">
                        {CONVERSATION_KIND_LABEL[row.kind]}
                        {row.readOnly ? " · Chỉ đọc" : ""}
                      </span>
                    </span>
                    {row.lastMessageAt ? (
                      <span className="shrink-0 text-xs text-muted tabular-nums">
                        {listTime(row.lastMessageAt, now)}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6">
            <Pagination
              page={all.page}
              pageCount={all.pageCount}
              hrefFor={(target) =>
                `${OVERSIGHT_PAGE}?tab=tat-ca${kind ? `&loai=${kind}` : ""}&trang=${String(target)}`
              }
              linkComponent={Link}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

function TabLink({
  href,
  active,
  icon,
  children,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      role="tab"
      aria-selected={active}
      className={cx(
        "inline-flex min-h-10 items-center gap-1.5 rounded-ctl px-3.5 text-sm font-semibold transition-colors",
        active ? "bg-primary text-primary-fg" : "text-muted hover:text-ink",
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors",
        active
          ? "border-primary bg-primary text-primary-fg"
          : "border-line bg-surface hover:bg-surface-2",
      )}
    >
      {children}
    </Link>
  );
}

/** [VI] Một tin bị gắn cờ và các thao tác. / [EN] One flagged message and its actions. */
function FlaggedCard({ row, back, now }: { row: FlaggedRow; back: string; now: Date }) {
  const { violations, suspension } = row.moderation;
  return (
    <li
      className="rounded-card border border-line bg-surface p-4 shadow-card"
      data-testid="flagged-row"
      data-sender={row.senderName}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{row.senderName}</span>
        <Badge tone={violations >= 3 ? "danger" : "warning"}>{violations} vi phạm / 7 ngày</Badge>
        {suspension ? (
          <Badge tone="danger">
            Đang khóa chat
            {suspension.endsAt ? ` đến ${STAMP.format(suspension.endsAt)}` : " (đến khi mở lại)"}
          </Badge>
        ) : null}
        <span className="ml-auto text-xs text-muted tabular-nums">
          {listTime(row.createdAt, now)}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">
        {CONVERSATION_KIND_LABEL[row.conversationKind]} ·{" "}
        <Link
          href={oversightHref(row.conversationId)}
          className="font-medium text-ink underline-offset-2 hover:underline"
        >
          {row.conversationTitle}
        </Link>
      </p>
      <p
        className={cx(
          "mt-3 rounded-ctl bg-surface-2 px-3 py-2 text-[15px] break-words whitespace-pre-wrap",
          row.recalled && "text-muted line-through",
        )}
      >
        {row.text || (row.file ? "" : "(tệp đính kèm)")}
      </p>
      {row.file ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <a
            href={attachmentHref(row.id)}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-2 rounded-ctl bg-surface-2 px-3 py-2 font-medium hover:underline"
          >
            <FileText className="size-4" aria-hidden />
            {row.file.name}
          </a>
          {row.file.state === "ready" ? null : (
            <Badge tone="warning">{FILE_STATE_TEXT[row.file.state]}</Badge>
          )}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {row.flags.map((flag) => (
          <Badge
            key={flag}
            tone={flag === "SUSPICIOUS" ? "warning" : flag === "RECALLED" ? "neutral" : "info"}
          >
            {FLAG_LABEL[flag]}
          </Badge>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <ViewOriginalButton messageId={row.id} />
        <Link
          href={oversightHref(row.conversationId)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-3 text-sm font-semibold text-ink hover:bg-surface-2"
        >
          <BookOpen className="size-4" aria-hidden />
          Đọc cuộc trò chuyện
        </Link>
        {row.recalled ? null : <OwnerRecallButton messageId={row.id} back={back} />}
        {row.file?.state === "held" && !row.recalled ? (
          <ReleaseFileButton messageId={row.id} back={back} />
        ) : null}
        {suspension ? (
          <LiftButton userId={row.senderId} name={row.senderName} back={back} />
        ) : (
          <SuspendButton userId={row.senderId} name={row.senderName} back={back} />
        )}
      </div>
    </li>
  );
}
