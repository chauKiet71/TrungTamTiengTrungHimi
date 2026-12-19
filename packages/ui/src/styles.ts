/**
 * [VI] Kiểu dáng dùng chung dạng chuỗi class (không có "use client", nên Server Component dùng được): ghép class, màu
 *      theo sắc thái, ô nhập, nút. Một `<Link>` muốn trông như nút thì gọi `buttonClass()`.
 * [EN] Shared styling as class strings (no "use client", so Server Components can use it): class joining, tone colours,
 *      input fields, buttons. A `<Link>` that should look like a button calls `buttonClass()`.
 * @req 10
 * @see implementation-plan 2A.3
 */

/**
 * [VI] Ghép class, bỏ giá trị rỗng. / [EN] Joins class names, dropping empty values.
 * @req 10
 */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** [VI] Sắc thái màu theo nghĩa. / [EN] Meaning-based colour tones. */
export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

/** [VI] Nền nhạt + chữ đậm cho mỗi sắc thái (huy hiệu, ô biểu tượng). / [EN] Soft background + strong text per tone. */
export const TONE_SOFT: Readonly<Record<Tone, string>> = {
  neutral: "bg-surface-2 text-muted",
  brand: "bg-brand-soft text-brand",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
};

/** [VI] Màu chữ của mỗi sắc thái. / [EN] Text colour per tone. */
export const TONE_TEXT: Readonly<Record<Tone, string>> = {
  neutral: "text-muted",
  brand: "text-brand",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  info: "text-info",
};

/**
 * [VI] Kiểu ô nhập dùng chung: cao 48px, chữ 16px (iPhone không tự phóng to), viền đỏ khi `aria-invalid`.
 * [EN] Shared input styling: 48px tall, 16px text (iPhone does not zoom in), red border when `aria-invalid`.
 */
export const FIELD_CLASS =
  "block w-full min-h-12 rounded-ctl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-ink/40 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-60";

/** [VI] Kiểu nút. / [EN] Button variants. */
export type ButtonVariant = "primary" | "dark" | "secondary" | "ghost" | "danger" | "danger-soft";

/** [VI] Cỡ nút; cỡ nào cũng cao ≥ 44px để dễ chạm. / [EN] Button sizes; every size is ≥ 44px tall for touch. */
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Readonly<Record<ButtonVariant, string>> = {
  primary: "bg-cta text-cta-fg hover:bg-cta-hover",
  // [VI] Nút tối (đen), cho việc phụ nhưng cần nổi bật. / [EN] Dark button, for secondary actions that should stand out.
  dark: "bg-primary text-primary-fg hover:opacity-90",
  secondary: "border border-line bg-surface text-ink hover:bg-surface-2",
  ghost: "text-ink hover:bg-surface-2",
  // [VI] Việc khó hoàn tác (khóa, đặt lại, xóa). / [EN] Hard-to-undo actions (lock, reset, delete).
  danger: "bg-danger text-primary-fg hover:opacity-90",
  // [VI] Việc nguy hiểm nhưng không phải nút chính trên trang. / [EN] Dangerous but not the page's main action.
  "danger-soft": "border border-line bg-surface text-danger hover:bg-danger-soft",
};

const SIZE: Readonly<Record<ButtonSize, string>> = {
  sm: "min-h-11 px-3 text-sm",
  md: "min-h-11 px-4 text-[15px]",
  lg: "min-h-12 px-5 text-base",
};

/**
 * [VI] Chuỗi class của nút; dùng cho `<button>` lẫn `<Link>`.
 * [EN] The button class string; for both `<button>` and `<Link>`.
 * @req 10
 */
export function buttonClass(
  options: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean } = {},
  className?: string,
): string {
  const { variant = "primary", size = "md", block = false } = options;
  return cx(
    "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-ctl font-semibold transition-[background-color,opacity,color] duration-150 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:pointer-events-none aria-disabled:opacity-60",
    SIZE[size],
    VARIANT[variant],
    block && "w-full",
    className,
  );
}
