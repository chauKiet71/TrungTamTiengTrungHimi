/**
 * [VI] Huy hiệu trạng thái và avatar. Huy hiệu luôn có chữ (và thường có biểu tượng), không chỉ dựa vào màu, để người
 *      mù màu vẫn đọc được. `StatusBadge` gom sẵn các trạng thái dùng khắp app để mọi màn hình gọi cùng một tên.
 * [EN] Status badges and avatars. Badges always carry text (usually an icon too), never colour alone, so colour-blind
 *      users can read them. `StatusBadge` holds the app-wide statuses so every screen says them the same way.
 * @req 10
 * @see implementation-plan 2A.3
 */
import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleDot,
  Clock3,
  Lock,
  Megaphone,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { initialsOf } from "./logic/text";
import { cx, TONE_SOFT, type Tone } from "./styles";

/**
 * [VI] Huy hiệu nhỏ hình viên thuốc. / [EN] Small pill badge.
 * @req 10
 */
export function Badge({
  tone = "neutral",
  icon: Icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONE_SOFT[tone],
        className,
      )}
    >
      {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
      {children}
    </span>
  );
}

/** [VI] Các trạng thái có huy hiệu chuẩn. / [EN] Statuses with a standard badge. */
export const STATUS_BADGES = {
  paid: { label: "Đã thanh toán", tone: "success", icon: CircleCheck },
  unpaid: { label: "Chưa đóng", tone: "warning", icon: Clock3 },
  overdue: { label: "Quá hạn", tone: "danger", icon: TriangleAlert },
  enrolling: { label: "Đang tuyển", tone: "info", icon: Megaphone },
  active: { label: "Hoạt động", tone: "success", icon: CircleDot },
  pending: { label: "Chờ duyệt", tone: "warning", icon: Clock3 },
  pendingConsent: { label: "Chờ đồng ý", tone: "warning", icon: Clock3 },
  locked: { label: "Đang khóa", tone: "danger", icon: Lock },
  draft: { label: "Nháp", tone: "neutral", icon: CircleDashed },
  done: { label: "Hoàn thành", tone: "success", icon: CircleCheck },
  cancelled: { label: "Đã hủy", tone: "neutral", icon: Ban },
} as const satisfies Record<string, { label: string; tone: Tone; icon: LucideIcon }>;

/** [VI] Tên trạng thái chuẩn. / [EN] A standard status key. */
export type StatusKey = keyof typeof STATUS_BADGES;

/**
 * [VI] Huy hiệu của một trạng thái chuẩn; `label` để đổi chữ khi cần nói rõ hơn ("Quá hạn 3 ngày").
 * [EN] Badge for a standard status; `label` overrides the text when more detail helps ("Quá hạn 3 ngày").
 * @req 10
 */
export function StatusBadge({ status, label }: { status: StatusKey; label?: string }) {
  const meta = STATUS_BADGES[status];
  return (
    <Badge tone={meta.tone} icon={meta.icon}>
      {label ?? meta.label}
    </Badge>
  );
}

const AVATAR_HUES = [
  "bg-brand-soft text-brand",
  "bg-info-soft text-info",
  "bg-success-soft text-success",
  "bg-warning-soft text-warning",
] as const;

/**
 * [VI] Avatar: ảnh đã duyệt nếu có (G2-09), không thì chữ cái đầu; màu cố định theo tên để cùng một người luôn cùng
 *      màu. Thuần trang trí (tên đã hiện cạnh bên). Cỡ "xl" dùng ở trang hồ sơ.
 * [EN] Avatar: the approved photo when there is one (G2-09), otherwise initials; the colour is fixed per name so one
 *      person always gets one colour. Decorative (the name is shown alongside). Size "xl" is for profile pages.
 * @req 10, 6.1
 */
export function Avatar({
  name,
  size = "md",
  src,
}: {
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
  /** [VI] Địa chỉ ảnh đã duyệt. / [EN] URL of the approved photo. */
  src?: string | null;
}) {
  let sum = 0;
  for (let i = 0; i < name.length; i += 1) sum += name.charCodeAt(i);
  const hue = AVATAR_HUES[sum % AVATAR_HUES.length];
  const dim =
    size === "sm"
      ? "size-8 text-xs"
      : size === "lg"
        ? "size-12 text-base"
        : size === "xl"
          ? "size-24 text-2xl"
          : "size-10 text-sm";
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        className={cx("shrink-0 rounded-full bg-surface-2 object-cover", dim)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold",
        dim,
        hue,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
