"use client";
/**
 * [VI] Bộ component dùng chung (mầm của packages/ui): thẻ, nút, huy hiệu trạng thái, ô số liệu, khung mục có sẵn
 *      3 trạng thái (đang tải / trống / có dữ liệu), avatar chữ cái đầu, thanh tiến độ, bảng trượt từ dưới lên.
 *      Mọi kích thước, màu, bo góc đọc từ design token nên đổi hướng A/B không phải sửa component.
 * [EN] Shared components (seed of packages/ui): card, button, status badge, stat tile, section with built-in
 *      loading / empty / data states, initials avatar, progress bar, bottom sheet.
 *      Every size, colour and radius comes from design tokens, so switching A/B needs no component change.
 * @req 2A.1, 2A.3
 */
import { useEffect, useId, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox, X } from "lucide-react";
import { usePrototype } from "./prototype-provider";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/** [VI] Thẻ nền theo token. [EN] Token-driven surface card. */
export function Card({
  children,
  className,
  as: Tag = "section",
  ...rest
}: { children: React.ReactNode; className?: string; as?: "section" | "div" | "article" } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cx("rounded-card border border-line bg-surface p-(--pad) shadow-card", className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

const toneClass: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  brand: "bg-brand-soft text-brand",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
};

/**
 * [VI] Huy hiệu trạng thái. Luôn có chữ, không chỉ dựa vào màu (người mù màu vẫn đọc được).
 * [EN] Status badge. Always carries text, never colour alone (readable for colour-blind users).
 */
export function Badge({ tone = "neutral", icon: Icon, children }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", toneClass[tone])}>
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {children}
    </span>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const buttonClass: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-fg hover:opacity-90",
  secondary: "border border-line bg-surface text-ink hover:bg-surface-2",
  ghost: "text-ink hover:bg-surface-2",
  danger: "border border-line bg-surface text-danger hover:bg-danger-soft",
};

/**
 * [VI] Nút bấm: cao tối thiểu 44px để dễ chạm trên điện thoại.
 * [EN] Button: at least 44px tall so it is easy to tap on phones.
 */
export function Button({
  variant = "primary",
  icon: Icon,
  children,
  className,
  size = "md",
  ...rest
}: {
  variant?: ButtonVariant;
  icon?: LucideIcon;
  size?: "md" | "lg";
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-ctl px-4 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        size === "lg" && "min-h-12 px-5 text-base",
        buttonClass[variant],
        className,
      )}
      {...rest}
    >
      {Icon && <Icon className="size-4.5 shrink-0" aria-hidden />}
      {children}
    </button>
  );
}

/** [VI] Avatar chữ cái đầu, màu ổn định theo tên. [EN] Initials avatar with a colour stable per name. */
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const parts = name.trim().split(/\s+/);
  const initials = (parts.length > 1 ? parts[parts.length - 2][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
  const hues = ["bg-brand-soft text-brand", "bg-info-soft text-info", "bg-success-soft text-success", "bg-warning-soft text-warning"];
  const hue = hues[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  const dim = size === "sm" ? "size-8 text-xs" : size === "lg" ? "size-12 text-base" : "size-10 text-sm";
  return (
    <span aria-hidden className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", dim, hue)}>
      {initials}
    </span>
  );
}

/** [VI] Thanh tiến độ có nhãn cho trình đọc màn hình. [EN] Progress bar with a screen-reader label. */
export function Progress({ value, tone = "brand", label }: { value: number; tone?: "brand" | "success" | "warning" | "danger"; label: string }) {
  const bar = { brand: "bg-brand", success: "bg-success", warning: "bg-warning", danger: "bg-danger" }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
      <div className={cx("h-full rounded-full transition-[width] duration-500", bar)} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
}

/**
 * [VI] Khung một mục trên trang chủ, tự xử lý 3 trạng thái theo công tắc của bản mẫu:
 *      đang tải → khung nhấp nháy giữ chỗ (không giật trang), trống → lời nhắn + bước tiếp theo, có dữ liệu → nội dung.
 * [EN] One home-page section that handles 3 states from the prototype switch:
 *      loading → shimmering placeholder (no layout jump), empty → message + next step, data → content.
 */
export function Section({
  title,
  icon: Icon,
  count,
  action,
  empty,
  skeletonRows = 3,
  children,
  className,
}: {
  title: string;
  icon?: LucideIcon;
  count?: number;
  action?: React.ReactNode;
  empty: { title: string; hint: string };
  skeletonRows?: number;
  children: React.ReactNode;
  className?: string;
}) {
  const { view } = usePrototype();
  const headingId = useId();
  return (
    <Card aria-labelledby={headingId} className={className}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={headingId} className="font-heading flex items-center gap-2 text-lg">
          {Icon && <Icon className="size-5 text-brand" aria-hidden />}
          {title}
          {view === "data" && count !== undefined && count > 0 && (
            <span className="num rounded-full bg-brand px-2 py-0.5 font-sans text-xs font-bold text-white dark:text-black">{count}</span>
          )}
        </h2>
        {view === "data" && action}
      </div>
      {view === "loading" ? (
        <div className="space-y-3" aria-busy="true" aria-label="Đang tải">
          {Array.from({ length: skeletonRows }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="skeleton size-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-3.5 w-3/5 rounded" />
                <div className="skeleton h-3 w-2/5 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : view === "empty" ? (
        <div className="flex flex-col items-center gap-2 rounded-ctl bg-surface-2 px-4 py-8 text-center">
          <Inbox className="size-8 text-muted" aria-hidden />
          <p className="font-semibold">{empty.title}</p>
          <p className="max-w-xs text-sm text-muted">{empty.hint}</p>
        </div>
      ) : (
        children
      )}
    </Card>
  );
}

/**
 * [VI] Ô số liệu (KPI): nhãn, giá trị lớn, ghi chú thay đổi.
 * [EN] Stat tile (KPI): label, large value, change note.
 */
export function Stat({ label, value, note, tone = "neutral", icon: Icon }: { label: string; value: string; note?: string; tone?: Tone; icon?: LucideIcon }) {
  const { view } = usePrototype();
  return (
    <Card as="div" className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>{label}</span>
        {Icon && <Icon className="size-4.5" aria-hidden />}
      </div>
      {view === "loading" ? (
        <div className="skeleton mt-1 h-8 w-2/3 rounded" />
      ) : (
        <p className="num font-heading text-xl sm:text-3xl">{view === "empty" ? "—" : value}</p>
      )}
      {note && view === "data" && <p className={cx("text-xs font-medium", toneClass[tone].split(" ")[1])}>{note}</p>}
    </Card>
  );
}

/**
 * [VI] Bảng trượt từ dưới lên trên điện thoại, hộp thoại giữa màn hình trên máy tính. Đóng bằng Esc hoặc bấm nền.
 * [EN] Bottom sheet on phones, centred dialog on desktop. Closes with Esc or a backdrop click.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // [VI] Giữ focus nếu ô bên trong đã tự focus (ví dụ ô tìm kiếm). [EN] Keep focus if an inner field already autofocused (e.g. search).
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center" role="presentation">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="rise relative flex max-h-[92dvh] w-full flex-col rounded-t-card border border-line bg-surface shadow-2xl outline-none sm:max-w-lg sm:rounded-card"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-(--pad) py-3">
          <h2 className="font-heading text-lg">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="cursor-pointer rounded-ctl p-2.5 text-muted hover:bg-surface-2">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-(--pad)">{children}</div>
      </div>
    </div>
  );
}
