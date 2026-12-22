/**
 * [VI] Trang "Gửi thông báo" (3K, G6-05), chỉ Chủ TT và Giáo vụ: form gửi cho toàn trung tâm, một lớp hoặc một người
 *      (`?lop=<mã>` chọn sẵn lớp), bên dưới là các thông báo đã gửi của mọi admin: gửi cho ai, ai gửi, lúc nào, bao
 *      nhiêu người đã đọc, 20 dòng/trang. Người khác gặp 404.
 * [EN] The "Send a notice" page (3K, G6-05), owners and staff only: a form for the whole centre, one class or one person
 *      (`?lop=<id>` preselects a class), then every admin's sent notices: target, sender, time and how many have read
 *      it, 20 per page. Others get a 404.
 * @req 3K, 7, 10
 */
import {
  broadcastOptions,
  broadcastRuntime,
  sentBroadcasts,
  type BroadcastView,
} from "@ttt/domain/notifications";
import { formatVnTimestamp } from "@ttt/shared";
import { Badge, buttonClass } from "@ttt/ui";
import { ArrowLeft, Eye } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { BroadcastForm } from "@/components/notifications/broadcast-form";
import {
  BROADCAST_PAGE,
  broadcastTargetText,
  readText,
  SCOPE_COPY,
} from "@/lib/broadcast-messages";
import { NOTIFICATIONS_PAGE, timeAgo } from "@/lib/notification-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Gửi thông báo" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang gửi thông báo. / [EN] The send page.
 * @req 3K
 */
export default function BroadcastPage(props: PageProps<"/quan-tri/thong-bao">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-56 rounded" />
          <div className="skeleton mt-6 h-96 rounded-card" />
          <div className="skeleton h-24 rounded-card" />
        </div>
      }
    >
      <BroadcastScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc lựa chọn và lịch sử (404 khi không phải admin). / [EN] Reads choices and history (404 for non-admins).
 * @req 3K, 7
 */
async function BroadcastScreen({ searchParams }: PageProps<"/quan-tri/thong-bao">) {
  const session = await requireSession();
  const query = await searchParams;
  const older = first(query.cu) ?? null;
  const deps = broadcastRuntime();
  const [options, history] = await Promise.all([
    broadcastOptions(deps, session),
    sentBroadcasts(deps, session, { older }),
  ]);
  if (!options || !history) notFound();
  const asked = first(query.lop);
  const preselected = options.classes.find((row) => row.id === asked && row.count > 0);
  const now = new Date();

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={NOTIFICATIONS_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Thông báo
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Gửi thông báo</h1>
      <p className="mt-1 text-muted">
        Người nhận thấy ở chuông trong ứng dụng. Ai đã bật thông báo đẩy thì điện thoại cũng báo.
      </p>

      <div className="mt-6">
        <BroadcastForm
          draftId={randomUUID()}
          centerCount={options.centerCount}
          classes={options.classes}
          initialClassId={preselected?.id ?? null}
        />
      </div>

      <section aria-labelledby="da-gui" className="mt-10">
        <h2 id="da-gui" className="font-heading text-xl">
          Đã gửi
        </h2>
        {history.items.length === 0 ? (
          <p className="mt-3 rounded-card border border-dashed border-line bg-surface px-4 py-6 text-[15px] text-muted">
            {older ? "Đã hết thông báo cũ." : "Chưa có thông báo nào được gửi."}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
            {history.items.map((item) => (
              <li key={item.id}>
                <SentRow item={item} now={now} />
              </li>
            ))}
          </ul>
        )}
        {history.older ? (
          <div className="mt-5 flex justify-center">
            <Link
              href={`${BROADCAST_PAGE}?cu=${encodeURIComponent(history.older)}#da-gui`}
              className={buttonClass({ variant: "ghost" })}
            >
              Xem thông báo cũ hơn
            </Link>
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** [VI] Một thông báo đã gửi. / [EN] One sent notice. */
function SentRow({ item, now }: { item: BroadcastView; now: Date }) {
  return (
    <article className="p-4" data-testid="sent-broadcast">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge tone={item.scope === "CENTER" ? "brand" : "neutral"}>
          {broadcastTargetText(item.scope, item.targetName)}
        </Badge>
        {item.scope === "CENTER" ? null : (
          <span className="sr-only">({SCOPE_COPY[item.scope].label})</span>
        )}
        <span className="ml-auto inline-flex items-center gap-1.5 text-sm text-muted tabular-nums">
          <Eye className="size-4" aria-hidden />
          {readText(item.read, item.recipients)}
        </span>
      </div>
      <h3 className="mt-2 leading-snug font-semibold break-words">{item.title}</h3>
      <p className="mt-0.5 text-sm break-words text-muted">{item.body}</p>
      <p className="mt-2 text-xs text-muted">
        {item.senderName}
        {" · "}
        <time dateTime={item.sentAt.toISOString()} title={formatVnTimestamp(item.sentAt)}>
          {timeAgo(item.sentAt, now)}
        </time>
      </p>
    </article>
  );
}
