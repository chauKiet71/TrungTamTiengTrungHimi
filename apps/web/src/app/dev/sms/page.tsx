/**
 * [VI] Hộp thư SMS giả lập (3A, G1-10), chỉ có khi chạy dev: xem tin "đã gửi" cho phụ huynh để thử luồng mã SMS khi
 *      chưa có nhà cung cấp SMS thật. Production luôn trả 404 (cả trang lẫn dữ liệu đều tắt).
 * [EN] Fake SMS inbox (3A, G1-10), dev only: shows the texts "sent" to guardians so the SMS code flow can be tried before
 *      a real SMS provider exists. Production always returns 404 (both the page and the data are off).
 * @req 3A
 */
import { devSmsInbox } from "@ttt/domain/students";
import { MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";

export const metadata: Metadata = { title: "SMS giả lập (dev)", robots: { index: false } };

const TIME = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

/**
 * [VI] Trang hộp thư dev. / [EN] The dev inbox page.
 * @req 3A
 */
export default function DevSmsPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <p className="inline-block rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-bold text-warning">
        Chỉ môi trường dev
      </p>
      <h1 className="mt-3 font-heading text-3xl">SMS giả lập</h1>
      <p className="mt-2 text-muted">
        50 tin gần nhất, giữ trong 1 ngày. Tải lại trang để xem tin mới.
      </p>
      <Suspense fallback={<div className="skeleton mt-6 h-40 rounded-card" aria-hidden />}>
        <Inbox />
      </Suspense>
    </main>
  );
}

/**
 * [VI] Danh sách tin, mới nhất trước. / [EN] The texts, newest first.
 */
async function Inbox() {
  await io();
  const messages = await devSmsInbox();
  if (messages.length === 0) {
    return (
      <div className="mt-6 rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center text-muted">
        Chưa có tin nào.
      </div>
    );
  }
  return (
    <ol className="mt-6 space-y-3">
      {messages.map((message) => (
        <li
          key={`${message.sentAt}-${message.to}`}
          className="rounded-card border border-line bg-surface p-4 shadow-card"
        >
          <p className="flex items-center justify-between gap-3 text-sm text-muted">
            <span className="inline-flex items-center gap-2 font-mono text-ink tabular-nums">
              <MessageSquareText className="size-4" aria-hidden />
              {message.to}
            </span>
            <time dateTime={message.sentAt}>{TIME.format(new Date(message.sentAt))}</time>
          </p>
          <p className="mt-2 break-words">{message.text}</p>
          <p className="mt-1 text-xs text-muted">{message.text.length}/160 ký tự</p>
        </li>
      ))}
    </ol>
  );
}
