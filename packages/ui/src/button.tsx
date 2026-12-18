/**
 * [VI] Nút bấm và con dấu thương hiệu. Nút cao tối thiểu 44px, có trạng thái đang xử lý (vòng xoay + `aria-busy`, tự
 *      khóa để không bấm hai lần) và trạng thái vô hiệu rõ ràng.
 * [EN] Button and brand seal. Buttons are at least 44px tall, with a busy state (spinner + `aria-busy`, self-disabling
 *      so it cannot be double-submitted) and a clear disabled state.
 * @req 10
 * @see implementation-plan 2A.1, 2A.3
 */
import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./styles";

/** [VI] Thuộc tính của nút. / [EN] Button props. */
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  icon?: LucideIcon;
  /** [VI] Đang xử lý: hiện vòng xoay, khóa nút. / [EN] Busy: shows a spinner, disables the button. */
  loading?: boolean;
};

/**
 * [VI] Nút bấm. Không tự đặt `type`: trong form, nút mặc định là nút gửi như HTML gốc.
 * [EN] Button. It does not set `type`: inside a form it submits by default, like plain HTML.
 * @req 10
 */
export function Button({
  variant,
  size,
  block,
  icon: Icon,
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={buttonClass({ variant, size, block }, className)}
      disabled={Boolean(disabled) || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <LoaderCircle
          className="size-[18px] shrink-0 animate-spin motion-reduce:animate-none"
          aria-hidden
        />
      ) : Icon ? (
        <Icon className="size-[18px] shrink-0" aria-hidden />
      ) : null}
      {children}
    </button>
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
