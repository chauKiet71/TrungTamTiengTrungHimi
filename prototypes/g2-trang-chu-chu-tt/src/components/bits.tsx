/**
 * [VI] Mảnh giao diện nhỏ dùng chung cho 4 phiên bản: logo, linh vật, nút, huy hiệu loại yêu cầu, biểu đồ nhỏ, icon menu.
 * [EN] Small shared UI pieces for the 4 versions: logo, mascot, buttons, request-kind badges, sparklines, menu icons.
 */
import Image from "next/image";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import {
  Activity,
  BarChart3,
  CalendarDays,
  GraduationCap,
  Home,
  MessagesSquare,
  Presentation,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ApprovalKind, HealthTone, NavKey } from "@/lib/data";

export const NAV_ICON: Record<NavKey, LucideIcon> = {
  home: Home,
  classes: CalendarDays,
  students: GraduationCap,
  teachers: Presentation,
  tuition: Wallet,
  chat: MessagesSquare,
  reports: BarChart3,
  accounts: Users,
  system: Activity,
};

/** [VI] Logo ngang Himi Chinese (ảnh gốc). [EN] Horizontal Himi Chinese logo (original image). */
export function LogoWide({ className = "h-8 w-auto" }: { className?: string }) {
  return <Image src="/brand/logo-ngang.png" alt="Himi Chinese" width={1250} height={260} priority className={className} />;
}

/** [VI] Logo chữ cho nền tối (logo gốc có chữ đen). [EN] Wordmark for dark backgrounds (the original has black text). */
export function LogoOnDark() {
  return (
    <span className="flex items-center gap-2.5">
      <Image src="/brand/logo.webp" alt="" width={36} height={36} className="size-9 rounded-full bg-white object-contain p-0.5" />
      <span className="font-heading text-xl font-black tracking-tight">
        <span className="text-red">Himi</span> <span className="text-white">Chinese</span>
      </span>
    </span>
  );
}

/** [VI] Linh vật cánh cụt (tối thiểu 60px theo cẩm nang). [EN] Penguin mascot (min 60px per guideline). */
export function Mascot({ size = 96, className = "" }: { size?: number; className?: string }) {
  return (
    <Image
      src="/brand/mascot.png"
      alt="Linh vật Himi giơ ngón cái"
      width={size}
      height={size}
      className={className}
      style={{ width: size, height: size }}
    />
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "dark" | "soft";
  icon?: LucideIcon;
  size?: "md" | "sm";
};

/** [VI] Nút theo cẩm nang: CTA chính màu đỏ, nút phụ viền. [EN] Brand button: red primary CTA, outlined secondary. */
export function Btn({ variant = "primary", icon: Icon, size = "md", className = "", children, ...rest }: BtnProps) {
  const base =
    "inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50";
  const sz = size === "md" ? "min-h-11 px-4.5 text-[15px]" : "min-h-10 px-3.5 text-sm";
  const tone = {
    primary: "bg-red-ink text-white hover:bg-red-deep shadow-[0_6px_16px_-8px_rgb(217_58_43/0.7)]",
    ghost: "border border-line bg-white text-ink hover:border-ink/30 hover:bg-mist",
    dark: "bg-ink text-white hover:bg-black",
    soft: "bg-red-soft text-red-deep hover:bg-[#ffdcd6]",
  }[variant];
  return (
    <button type="button" className={`${base} ${sz} ${tone} ${className}`} {...rest}>
      {Icon ? <Icon className="size-4" aria-hidden /> : null}
      {children}
    </button>
  );
}

/** [VI] Huy hiệu loại yêu cầu duyệt. [EN] Approval kind badge. */
export function KindBadge({ kind }: { kind: ApprovalKind }) {
  const tone =
    kind === "Hoàn tiền"
      ? "bg-orange-soft text-orange-ink"
      : kind === "Xóa khoản thu"
        ? "bg-ink text-white"
        : "bg-red-soft text-red-deep";
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${tone}`}>{kind}</span>;
}

/** [VI] Chấm trạng thái hệ thống có chữ đi kèm. [EN] Health dot, always paired with text. */
export function HealthDot({ tone }: { tone: HealthTone }) {
  const c = tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-orange" : "bg-red";
  return <span className={`inline-block size-2.5 shrink-0 rounded-full ${c}`} aria-hidden />;
}

/** [VI] Đường xu hướng nhỏ. [EN] Small trend line. */
export function Sparkline({
  values,
  className = "h-8 w-24",
  stroke = "var(--red)",
  fill = true,
}: {
  values: number[];
  className?: string;
  stroke?: string;
  fill?: boolean;
}) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 28 - ((v - min) / (max - min || 1)) * 24]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className={className} aria-hidden>
      {fill ? <path d={`${d} L100,32 L0,32 Z`} fill={stroke} opacity="0.1" /> : null}
      <path d={d} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {last ? <circle cx={last[0]} cy={last[1]} r="2.6" fill={stroke} /> : null}
    </svg>
  );
}

/** [VI] Thanh tiến độ. [EN] Progress bar. */
export function Bar({ value, tone = "red", label }: { value: number; tone?: "red" | "orange" | "ink" | "ok"; label: string }) {
  const c = { red: "bg-red", orange: "bg-orange", ink: "bg-ink", ok: "bg-ok" }[tone];
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-mist">
      <div className={`h-full rounded-full ${c}`} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
}

/** [VI] Tiêu đề khối. [EN] Section heading. */
export function Heading({ children, count, action }: { children: ReactNode; count?: number; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <h2 className="font-heading text-lg font-extrabold">{children}</h2>
      {count !== undefined && count > 0 ? (
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-red-ink px-1.5 text-xs font-bold text-white">{count}</span>
      ) : null}
      {action ? <div className="ml-auto">{action}</div> : null}
    </div>
  );
}
