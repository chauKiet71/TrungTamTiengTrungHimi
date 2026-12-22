/**
 * [VI] Trang "Duyệt ảnh đại diện" (6.1, G2-09) cho Chủ TT và Giáo vụ: lưới ảnh chờ duyệt (cũ trước), mỗi ảnh to kèm ảnh
 *      đang dùng để so sánh, tên, vai trò, thời điểm gửi; nút Duyệt một chạm và Từ chối có lý do. Người khác nhận 404.
 *      G5-04: ảnh sạch được bộ quét tự duyệt, trang chỉ còn ảnh bộ quét gắn cờ (kèm loại phát hiện) hoặc không đọc được.
 * [EN] The "Review avatars" page (6.1, G2-09) for owners and staff: a grid of pending photos (oldest first), each large
 *      with the current photo for comparison, name, role and submit time; one-tap Approve and Reject with a reason.
 *      Anyone else gets a 404. G5-04: the scanner auto-approves clean photos, so only flagged (with finding kinds) or
 *      unreadable ones remain.
 * @req 6.1, 6.3.6, 7
 */
import { pendingPhotoQueue, photoRuntime, type PendingPhotoView } from "@ttt/domain/accounts";
import { formatVnTimestamp, ROLE_LABEL_VI } from "@ttt/shared";
import { Avatar, Badge, NoticeBox } from "@ttt/ui";
import { ArrowLeft, ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReviewPhotoActions } from "@/components/photo/photo-controls";
import {
  avatarSrc,
  PHOTO_DONE,
  SCAN_FINDING_LABEL,
  SCAN_OUTCOME_LABEL,
} from "@/lib/photo-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Duyệt ảnh đại diện" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang duyệt ảnh. / [EN] The review page.
 * @req 6.1
 */
export default function PhotoReviewPage(props: PageProps<"/quan-tri/duyet-anh">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-72 rounded" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="skeleton h-72 rounded-card" />
            <div className="skeleton h-72 rounded-card" />
          </div>
        </div>
      }
    >
      <PhotoReviewScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc hàng chờ (404 nếu không phải admin). / [EN] Reads the queue (404 for non-admins).
 * @req 6.1, 7
 */
async function PhotoReviewScreen({ searchParams }: PageProps<"/quan-tri/duyet-anh">) {
  const session = await requireSession();
  const [queue, query] = await Promise.all([
    pendingPhotoQueue(photoRuntime(), session),
    searchParams,
  ]);
  if (!queue.ok) notFound();
  const done = PHOTO_DONE[first(query.anh) ?? ""];
  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Trang chủ
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Duyệt ảnh đại diện</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Ảnh sạch được kiểm tra tự động và dùng ngay. Ở đây chỉ còn ảnh bộ quét nghi có thông tin
        liên lạc hoặc không đọc được. Từ chối ảnh có số điện thoại, mã QR, tên mạng xã hội hoặc nội
        dung không phù hợp.
      </p>
      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      {queue.items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <ImageIcon className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">Không còn ảnh nào chờ duyệt.</p>
          <p className="mt-1 text-sm text-muted">
            Ảnh bộ quét nghi có thông tin liên lạc sẽ hiện ở đây.
          </p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-sm text-muted tabular-nums">
            {queue.total} ảnh đang chờ
            {queue.total > queue.items.length ? `, đang hiện ${String(queue.items.length)}` : ""}
          </p>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {queue.items.map((item) => (
              <PhotoCard key={item.id} item={item} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/**
 * [VI] Một ảnh chờ duyệt. / [EN] One pending photo.
 * @req 6.1
 */
function PhotoCard({ item }: { item: PendingPhotoView }) {
  return (
    <li className="flex flex-col rounded-card border border-line bg-surface p-4 shadow-card">
      {/* [VI] Ảnh đi qua link tạm có chữ ký, next/image không tối ưu được. / [EN] Signed short-lived link; next/image cannot optimise it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        loading="lazy"
        src={avatarSrc(item.id) ?? ""}
        alt={`Ảnh mới của ${item.user.displayName}`}
        className="mx-auto aspect-square w-full max-w-60 rounded-ctl bg-surface-2 object-cover sm:max-w-none"
      />
      <div className="mt-3 flex items-start gap-3">
        <Avatar name={item.user.displayName} src={avatarSrc(item.user.currentPhotoId)} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{item.user.displayName}</p>
          <p className="text-sm text-muted tabular-nums">Gửi {formatVnTimestamp(item.createdAt)}</p>
        </div>
      </div>
      <div className="mt-3 rounded-ctl bg-warning-soft px-3 py-2 text-sm">
        <p className="font-semibold">{SCAN_OUTCOME_LABEL[item.scan.outcome]}</p>
        {item.scan.findings.length > 0 ? (
          <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Bộ quét thấy">
            {item.scan.findings.map((finding) => (
              <li key={finding}>
                <Badge tone="warning">{SCAN_FINDING_LABEL[finding] ?? finding}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Vai trò">
        {item.user.roles.map((role) => (
          <li key={role}>
            <Badge tone="neutral">{ROLE_LABEL_VI[role]}</Badge>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <ReviewPhotoActions photoId={item.id} name={item.user.displayName} />
      </div>
    </li>
  );
}
