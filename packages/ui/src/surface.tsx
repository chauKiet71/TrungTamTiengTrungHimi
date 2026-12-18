/**
 * [VI] Thẻ và khung mục. `Section` tự lo 4 trạng thái mà mọi màn hình phải có (mục 2A.5): đang tải → khung giữ chỗ,
 *      trống → lời nhắn + bước tiếp, lỗi → cách sửa, có dữ liệu → nội dung. Ô số liệu và thanh tiến độ cũng có ở đây.
 * [EN] Cards and section frames. `Section` handles the 4 states every screen needs (section 2A.5): loading →
 *      placeholder, empty → message + next step, error → how to fix, ready → content. Stat tiles and progress bars too.
 * @req 10
 * @see implementation-plan 2A.3, 2A.5
 */
import type { LucideIcon } from "lucide-react";
import { useId, type HTMLAttributes, type ReactNode } from "react";
import { EmptyState, ErrorState, SkeletonRows, Skeleton, type Illustration } from "./feedback";
import { cx, TONE_TEXT, type Tone } from "./styles";

/** [VI] Bốn trạng thái dữ liệu của một khung. / [EN] The four data states of a frame. */
export type ViewState = "loading" | "empty" | "error" | "ready";

/** [VI] Nội dung trạng thái trống. / [EN] Empty-state content. */
export interface EmptyCopy {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  illustration?: Illustration;
}

/** [VI] Nội dung trạng thái lỗi. / [EN] Error-state content. */
export interface ErrorCopy {
  title?: string;
  hint?: ReactNode;
  action?: ReactNode;
}

/**
 * [VI] Thẻ nền theo token. / [EN] Token-driven surface card.
 * @req 10
 */
export function Card({
  as: Tag = "section",
  className,
  children,
  ...rest
}: { as?: "section" | "div" | "article" | "li" } & HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cx("rounded-card border border-line bg-surface p-5 shadow-card sm:p-6", className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/**
 * [VI] Hiện đúng một trong 4 trạng thái. Dùng bên trong `Section` hoặc riêng lẻ (bảng, lịch, khung chat).
 * [EN] Renders exactly one of the 4 states. Used inside `Section` or on its own (table, calendar, chat frame).
 * @req 10
 */
export function StateView({
  state,
  empty,
  error,
  skeleton,
  children,
}: {
  state: ViewState;
  empty: EmptyCopy;
  error?: ErrorCopy;
  skeleton?: ReactNode;
  children: ReactNode;
}) {
  if (state === "loading") return <>{skeleton ?? <SkeletonRows />}</>;
  if (state === "empty") return <EmptyState {...empty} />;
  if (state === "error") return <ErrorState {...error} />;
  return <>{children}</>;
}

/**
 * [VI] Khung một mục (ví dụ một khối trên trang chủ): tiêu đề có biểu tượng, số đếm, nút bên phải, và 4 trạng thái.
 * [EN] One section frame (e.g. a home-page block): heading with icon, a count, a right-hand action, and the 4 states.
 * @req 10
 */
export function Section({
  title,
  icon: Icon,
  count,
  action,
  state = "ready",
  empty,
  error,
  skeleton,
  className,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  count?: number;
  action?: ReactNode;
  state?: ViewState;
  empty: EmptyCopy;
  error?: ErrorCopy;
  skeleton?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <Card
      aria-labelledby={headingId}
      aria-busy={state === "loading" || undefined}
      className={className}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={headingId} className="flex items-center gap-2 font-heading text-lg">
          {Icon ? <Icon className="size-5 text-brand" aria-hidden /> : null}
          {title}
          {state === "ready" && count !== undefined && count > 0 ? (
            <span className="rounded-full bg-brand px-2 py-0.5 font-sans text-xs font-bold text-primary-fg tabular-nums">
              {count}
            </span>
          ) : null}
        </h2>
        {state === "ready" ? action : null}
      </div>
      <StateView state={state} empty={empty} error={error} skeleton={skeleton}>
        {children}
      </StateView>
    </Card>
  );
}

/**
 * [VI] Ô số liệu (KPI): nhãn, giá trị lớn, ghi chú thay đổi. Đang tải thì giữ chỗ, trống thì hiện "—".
 * [EN] Stat tile (KPI): label, large value, change note. Loading holds space; empty shows "—".
 * @req 10
 */
export function Stat({
  label,
  value,
  note,
  tone = "neutral",
  icon: Icon,
  state = "ready",
}: {
  label: string;
  value: string;
  note?: string;
  tone?: Tone;
  icon?: LucideIcon;
  state?: ViewState;
}) {
  return (
    <Card as="div" className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{label}</span>
        {Icon ? <Icon className="size-[18px]" aria-hidden /> : null}
      </div>
      {state === "loading" ? (
        <Skeleton className="mt-1 h-8 w-2/3" />
      ) : (
        <p className="font-heading text-2xl tabular-nums sm:text-3xl">
          {state === "ready" ? value : "—"}
        </p>
      )}
      {note && state === "ready" ? (
        <p className={cx("text-xs font-medium", TONE_TEXT[tone])}>{note}</p>
      ) : null}
    </Card>
  );
}

/**
 * [VI] Thanh tiến độ có nhãn cho trình đọc màn hình. / [EN] Progress bar with a screen-reader label.
 * @req 10
 */
export function Progress({
  value,
  label,
  tone = "brand",
  showLabel = true,
}: {
  value: number;
  label: string;
  tone?: "brand" | "success" | "warning" | "danger";
  /** [VI] Hiện tên và phần trăm phía trên thanh (mặc định có). / [EN] Show the name and percent above the bar (default on). */
  showLabel?: boolean;
}) {
  const bar = {
    brand: "bg-brand",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-danger",
  }[tone];
  const clamped = Math.max(0, Math.min(100, value));
  const percent = Math.round(clamped);
  return (
    <div className="space-y-1.5">
      {showLabel ? (
        // [VI] Chữ hiện chỉ cho mắt nhìn; trình đọc màn hình đọc từ thanh tiến độ. / [EN] Visual only; screen readers read the progressbar.
        <div aria-hidden className="flex items-baseline justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">{label}</span>
          <span className="font-semibold tabular-nums">{percent}%</span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
      >
        <div
          className={cx("h-full rounded-full transition-[width] duration-500", bar)}
          style={{ width: `${String(clamped)}%` }}
        />
      </div>
    </div>
  );
}
