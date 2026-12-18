/**
 * [VI] Vài component giao diện tối thiểu cho G1-07 (nút, hộp thông báo, con dấu thương hiệu), đọc màu từ token hướng A.
 *      G1-12 chuyển chúng vào packages/ui cùng bộ component đầy đủ ở mục 2A.3.
 * [EN] A few minimal UI components for G1-07 (button, notice box, brand seal) reading colours from direction A tokens.
 *      G1-12 moves them into packages/ui alongside the full component set of section 2A.3.
 * @req 10
 * @see implementation-plan 2A.3
 */
import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * [VI] Ghép class, bỏ giá trị rỗng. / [EN] Joins class names, dropping empty values.
 * @req 10
 */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * [VI] Kiểu ô nhập dùng chung. Đặt ở file không có "use client" để cả Server Component dùng được (hằng số xuất từ file
 *      client sẽ thành tham chiếu client, không còn là chuỗi).
 * [EN] Shared input styling. Lives in a file without "use client" so Server Components can use it too (a constant
 *      exported from a client file becomes a client reference, not a string).
 * @req 10
 */
export const FIELD_CLASS =
  "block w-full min-h-12 rounded-ctl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-ink/40 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand aria-invalid:border-danger";

const BUTTON_VARIANT = {
  primary: "bg-primary text-primary-fg hover:opacity-90",
  secondary: "border border-line bg-surface text-ink hover:bg-surface-2",
  ghost: "text-ink hover:bg-surface-2",
  // [VI] Việc khó hoàn tác (khóa, đặt lại mật khẩu; G1-11). / [EN] Hard-to-undo actions (lock, reset; G1-11).
  danger: "bg-danger text-primary-fg hover:opacity-90",
} as const;

/**
 * [VI] Nút bấm cao tối thiểu 44px (dễ chạm trên điện thoại), có trạng thái bận và vô hiệu rõ ràng.
 * [EN] Button at least 44px tall (easy to tap on phones) with clear busy and disabled states.
 * @req 10
 */
export function Button({
  variant = "primary",
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON_VARIANT }) {
  return (
    <button
      className={cx(
        "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-ctl px-4 text-[15px] font-semibold transition-[background-color,opacity] duration-150 disabled:cursor-not-allowed disabled:opacity-60",
        BUTTON_VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

const NOTICE_TONE = {
  info: { box: "border-info/25 bg-info-soft text-info", Icon: Info },
  warning: { box: "border-warning/25 bg-warning-soft text-warning", Icon: TriangleAlert },
  danger: { box: "border-danger/25 bg-danger-soft text-danger", Icon: CircleAlert },
} as const;

/**
 * [VI] Hộp thông báo có biểu tượng và chữ (không chỉ dựa vào màu). `live` để trình đọc màn hình đọc ngay khi hiện.
 * [EN] Notice box with icon and text (never colour alone). `live` makes screen readers announce it when it appears.
 * @req 10
 */
export function NoticeBox({
  tone,
  title,
  children,
  live = false,
  id,
}: {
  tone: keyof typeof NOTICE_TONE;
  title: string;
  children?: ReactNode;
  live?: boolean;
  id?: string;
}) {
  const { box, Icon } = NOTICE_TONE[tone];
  return (
    <div
      id={id}
      role={live ? "alert" : "status"}
      className={cx("rise flex gap-3 rounded-ctl border px-4 py-3 text-sm", box)}
    >
      <Icon className="mt-0.5 size-[18px] shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {children ? <p className="mt-0.5 text-ink/80">{children}</p> : null}
      </div>
    </div>
  );
}

/**
 * [VI] Con dấu đỏ son với chữ 学 (học), dùng làm logo tạm cho tới khi trung tâm gửi logo thật.
 * [EN] Vermilion seal with 学 ("learn"), a stand-in logo until the centre provides its own.
 * @req 10
 */
export function BrandSeal({ size = 40 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-[10px] bg-brand font-hanzi font-bold text-primary-fg shadow-card"
      style={{ width: size, height: size, fontSize: size * 0.55 }}
    >
      学
    </span>
  );
}
