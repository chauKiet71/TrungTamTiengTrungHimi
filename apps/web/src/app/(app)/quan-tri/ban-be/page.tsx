/**
 * [VI] Trang "Quan hệ bạn bè" của Chủ TT (4N, G3-14): ngưỡng tuổi GV ↔ HV nhỏ tuổi (sửa được), danh sách quan hệ bạn bè
 *      đang có (mới nhất trước, 30 dòng/trang), hủy một quan hệ (hỏi lại, ghi nhật ký). Người khác mở thì 404.
 * [EN] The owner's "Friendships" page (4N, G3-14): the teacher ↔ minor age threshold (editable), live friendships
 *      (newest first, 30 per page), revoking one (confirmed, audited). Anyone else gets a 404.
 * @req 4N, 7, 10
 */
import { adminFriendships, friendshipsRuntime } from "@ttt/domain/friendships";
import { NoticeBox, Pagination } from "@ttt/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AgeThresholdForm, ConfirmActionButton } from "@/components/chat/friend-controls";
import { FRIENDSHIP_ADMIN_PAGE, friendFailureText, OVERSIGHT_DONE } from "@/lib/chat-messages";
import { revokeFriendshipAction } from "@/lib/friend-actions";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Quan hệ bạn bè" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const DAY = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/**
 * [VI] Trang quan hệ bạn bè của Chủ TT. / [EN] The owner's friendships page.
 * @req 4N
 */
export default function FriendshipAdminPage(props: PageProps<"/quan-tri/ban-be">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-4xl space-y-3 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-56 rounded" />
          <div className="skeleton mt-6 h-24 rounded-card" />
          <div className="skeleton h-48 rounded-card" />
        </div>
      }
    >
      <FriendshipAdmin {...props} />
    </Suspense>
  );
}

async function FriendshipAdmin({ searchParams }: PageProps<"/quan-tri/ban-be">) {
  const session = await requireSession();
  const query = await searchParams;
  const page = Number(first(query.trang)) || 1;
  const view = await adminFriendships(friendshipsRuntime(), session, page);
  if (!view) notFound();
  const done = OVERSIGHT_DONE[first(query.xong) ?? ""];
  const failure = friendFailureText(first(query.loi));
  const pageCount = Math.max(1, Math.ceil(view.total / view.pageSize));

  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="font-heading text-3xl leading-tight">Quan hệ bạn bè</h1>
      <p className="mt-1 max-w-2xl text-muted">
        GV và HV kết bạn với người đang học chung lớp để nhắn riêng. Hủy một quan hệ thì cuộc trò
        chuyện 1-1 của họ chỉ còn để đọc; thao tác được ghi nhật ký.
      </p>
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

      <section
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
        aria-label="Ngưỡng tuổi"
      >
        <h2 className="font-heading text-xl">Giới hạn GV ↔ HV nhỏ tuổi</h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          Hiện tại: HV dưới {view.ageThreshold} tuổi không kết bạn, không nhắn riêng với GV (chỉ
          dùng nhóm lớp và hộp thư Trung tâm).
        </p>
        <AgeThresholdForm current={view.ageThreshold} />
      </section>

      <section className="mt-8" aria-label="Danh sách quan hệ bạn bè">
        <h2 className="font-heading text-xl">
          Đang là bạn bè <span className="text-base font-normal text-muted">({view.total})</span>
        </h2>
        {view.rows.length === 0 ? (
          <p className="mt-3 rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center text-muted">
            Chưa có quan hệ bạn bè nào.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
            {view.rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center"
                data-testid="friendship-row"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {row.firstName} <span className="font-normal text-muted">và</span>{" "}
                    {row.secondName}
                  </p>
                  <p className="text-sm text-muted">Bạn từ {DAY.format(row.since)}</p>
                </div>
                <ConfirmActionButton
                  action={revokeFriendshipAction}
                  fields={{ friendshipId: row.id, page: String(view.page) }}
                  label="Hủy quan hệ"
                  icon="revoke"
                  title={`Hủy quan hệ bạn bè giữa ${row.firstName} và ${row.secondName}?`}
                  consequence="Hai người không nhắn riêng được nữa; tin cũ chỉ còn để đọc. Họ có thể kết bạn lại nếu còn chung lớp."
                  confirmLabel="Hủy quan hệ"
                />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6">
          <Pagination
            page={view.page}
            pageCount={pageCount}
            hrefFor={(target) => `${FRIENDSHIP_ADMIN_PAGE}?trang=${String(target)}`}
            linkComponent={Link}
          />
        </div>
      </section>
    </div>
  );
}
