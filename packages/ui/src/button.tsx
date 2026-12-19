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
 * [VI] Logo Himi Chinese (linh vật cánh cụt quàng khăn đỏ cam) trong khung tròn trắng. Ảnh nằm ở `public/brand/logo.webp`
 *      của app. Chỉ trang trí: tên trung tâm luôn có chữ đi kèm nên ảnh để `alt=""`.
 * [EN] Himi Chinese logo (penguin mascot with a red-orange scarf) in a white circle. The image lives at the app's
 *      `public/brand/logo.webp`. Decorative only: the centre name is always shown as text, so the image has `alt=""`.
 * @req 10
 */
export function BrandSeal({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/brand/logo.webp"
      alt=""
      aria-hidden
      width={size}
      height={size}
      className="inline-block shrink-0 rounded-full bg-white object-contain p-0.5"
      style={{ width: size, height: size }}
    />
  );
}
