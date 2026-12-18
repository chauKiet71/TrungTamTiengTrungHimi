/**
 * [VI] Phản hồi cho người dùng (mục 2A.1 "luôn có phản hồi"): hộp thông báo, trạng thái trống có hình minh họa và bước
 *      tiếp theo, trạng thái lỗi có cách sửa, khung tải (skeleton) giữ chỗ để trang không giật. Không chỉ dựa vào màu:
 *      luôn có biểu tượng và chữ.
 * [EN] User feedback (section 2A.1 "always respond"): notice box, empty state with an illustration and the next step,
 *      error state with how to fix it, loading skeletons that hold space so the page does not jump. Never colour alone:
 *      always an icon and words.
 * @req 10
 * @see implementation-plan 2A.1, 2A.3
 */
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./styles";

const NOTICE_TONE = {
  info: { box: "border-info/25 bg-info-soft text-info", Icon: Info },
  success: { box: "border-success/25 bg-success-soft text-success", Icon: CircleCheck },
  warning: { box: "border-warning/25 bg-warning-soft text-warning", Icon: TriangleAlert },
  danger: { box: "border-danger/25 bg-danger-soft text-danger", Icon: CircleAlert },
} as const;

/** [VI] Sắc thái hộp thông báo. / [EN] Notice box tones. */
export type NoticeTone = keyof typeof NOTICE_TONE;

/**
 * [VI] Hộp thông báo có biểu tượng và chữ. `live` để trình đọc màn hình đọc ngay khi hiện (dùng cho lỗi vừa xảy ra).
 * [EN] Notice box with icon and text. `live` makes screen readers announce it on appearance (for fresh errors).
 * @req 10
 */
export function NoticeBox({
  tone,
  title,
  children,
  live = false,
  id,
  action,
}: {
  tone: NoticeTone;
  title: string;
  children?: ReactNode;
  live?: boolean;
  id?: string;
  action?: ReactNode;
}) {
  const { box, Icon } = NOTICE_TONE[tone];
  return (
    <div
      id={id}
      role={live ? "alert" : "status"}
      className={cx("rise flex gap-3 rounded-ctl border px-4 py-3 text-sm", box)}
    >
      <Icon className="mt-0.5 size-[18px] shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {children ? <div className="mt-0.5 text-ink/80">{children}</div> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}

/** [VI] Các hình minh họa trạng thái trống. / [EN] Empty-state illustrations. */
export type Illustration = "inbox" | "search" | "calendar" | "chat" | "done" | "people";

/**
 * [VI] Hình minh họa nét mảnh theo token (tự đổi màu ở chế độ tối), dấu son nhỏ làm điểm nhấn. Thuần trang trí.
 * [EN] Thin-line illustration driven by tokens (recolours in dark mode) with a small vermilion seal accent. Decorative.
 * @req 10
 */
export function EmptyIllustration({ kind, className }: { kind: Illustration; className?: string }) {
  const line = "stroke-muted/60";
  return (
    <svg
      viewBox="0 0 120 90"
      fill="none"
      aria-hidden
      className={cx("h-[72px] w-24", className)}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="60" cy="82" rx="38" ry="4" className="fill-surface-2" />
      {kind === "inbox" ? (
        <g className={line}>
          <path
            d="M22 46 34 20h52l12 26v22a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4Z"
            className="fill-surface"
          />
          <path d="M22 46h22l4 8h24l4-8h22" />
        </g>
      ) : kind === "search" ? (
        <g className={line}>
          <circle cx="52" cy="40" r="22" className="fill-surface" />
          <path d="m68 56 18 18" />
          <path d="M42 40h20" />
        </g>
      ) : kind === "calendar" ? (
        <g className={line}>
          <rect x="24" y="18" width="72" height="56" rx="6" className="fill-surface" />
          <path d="M24 32h72M42 12v12M78 12v12M38 46h8M56 46h8M74 46h8M38 60h8M56 60h8" />
        </g>
      ) : kind === "chat" ? (
        <g className={line}>
          <path
            d="M20 24h56a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6H44l-12 10V58H20a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6Z"
            className="fill-surface"
          />
          <path d="M30 38h36M30 46h22" />
        </g>
      ) : kind === "people" ? (
        <g className={line}>
          <circle cx="46" cy="34" r="12" className="fill-surface" />
          <path d="M24 72c2-14 12-20 22-20s20 6 22 20" className="fill-surface" />
          <circle cx="78" cy="38" r="9" className="fill-surface" />
          <path d="M70 56c4-3 7-4 10-4 8 0 14 6 16 18" />
        </g>
      ) : (
        <g className={line}>
          <circle cx="58" cy="42" r="28" className="fill-surface" />
          <path d="m46 42 9 9 17-18" />
        </g>
      )}
      <rect x="86" y="8" width="16" height="16" rx="4" className="fill-brand" />
    </svg>
  );
}

/**
 * [VI] Trạng thái trống: hình minh họa, câu nói rõ vì sao trống và gợi ý bước tiếp theo (nút hoặc link).
 * [EN] Empty state: an illustration, a line saying why it is empty and a hint at the next step (button or link).
 * @req 10
 */
export function EmptyState({
  title,
  hint,
  action,
  illustration = "inbox",
  compact = false,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  illustration?: Illustration;
  compact?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center gap-2 rounded-ctl bg-surface-2/60 px-4 text-center",
        compact ? "py-6" : "py-10",
      )}
    >
      {compact ? null : <EmptyIllustration kind={illustration} />}
      <p className="font-semibold text-ink">{title}</p>
      {hint ? <p className="max-w-sm text-sm text-muted">{hint}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * [VI] Trạng thái lỗi khi tải dữ liệu: nói điều gì hỏng bằng lời thường và cách thử lại (nút "Thử lại" do nơi dùng
 *      truyền vào). Được trình đọc màn hình đọc ngay.
 * [EN] Error state for failed loads: what broke in plain words and how to retry (the caller passes the "Try again"
 *      control). Announced by screen readers at once.
 * @req 10
 */
export function ErrorState({
  title = "Chưa tải được dữ liệu",
  hint = "Kiểm tra mạng rồi thử lại. Nếu vẫn lỗi, báo Giáo vụ hoặc Chủ trung tâm.",
  action,
}: {
  title?: string;
  hint?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-2 rounded-ctl border border-danger/20 bg-danger-soft/60 px-4 py-8 text-center"
    >
      <CircleAlert className="size-8 text-danger" aria-hidden />
      <p className="font-semibold text-ink">{title}</p>
      <p className="max-w-sm text-sm text-muted">{hint}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * [VI] Một khối giữ chỗ nhấp nháy (tắt nhấp nháy khi người dùng bật giảm chuyển động).
 * [EN] One shimmering placeholder block (no shimmer when the user prefers reduced motion).
 * @req 10
 */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("skeleton rounded-md", className)} />;
}

/**
 * [VI] Vài dòng giữ chỗ cho danh sách (có thể kèm vòng tròn avatar). Có nhãn "Đang tải" cho trình đọc màn hình.
 * [EN] A few placeholder rows for a list (optionally with an avatar circle). Labelled "Loading" for screen readers.
 * @req 10
 */
export function SkeletonRows({ rows = 3, avatar = true }: { rows?: number; avatar?: boolean }) {
  return (
    <div className="space-y-4" role="status" aria-label="Đang tải">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          {avatar ? <Skeleton className="size-10 shrink-0 rounded-full" /> : null}
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
