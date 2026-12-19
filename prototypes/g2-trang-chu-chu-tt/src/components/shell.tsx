"use client";
/**
 * [VI] Khung giao diện phong cách bản 2 "Bảng điều hành" dùng chung cho mọi màn: thanh bên đen #222 theo vai trò,
 *      thanh đầu trắng (tìm nhanh, chuông), thanh dưới đáy trên điện thoại, cùng các mảnh nhỏ: thẻ, tiêu đề trang, lọc, phân trang,
 *      ô nhập, huy hiệu trạng thái, hộp thoại. Thanh đen trên cùng của bản mẫu có nút màn trước/sau.
 * [EN] Version-2 "Control room" shell shared by every screen: role-based #222 sidebar, white header, mobile bottom bar,
 *      plus small parts: card, page head, filters, pager, inputs, status pills, dialog. The prototype bar has prev/next screen.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import {
  Activity,
  Bell,
  BarChart3,
  BookOpen,
  CalendarDays,
  MessageCircle,
  Wallet,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Home,
  LayoutGrid,
  MoreHorizontal,
  Presentation,
  Search,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { LogoOnDark, Mascot } from "@/components/bits";
import { ROLE_LABEL, SCREENS, type Role } from "@/lib/screens";

export type NavKey = "home" | "classes" | "schedule" | "students" | "teachers" | "finance" | "chat" | "reports" | "accounts" | "system" | "me";

type NavItem = { key: NavKey | "more"; label: string; icon: LucideIcon; badge?: string };

const ME: NavItem = { key: "me", label: "Tôi", icon: UserRound };

/** [VI] Menu theo vai trò: menu thật hiện nay cộng các mục sẽ có (Lịch học, Học phí, Tin nhắn, Báo cáo). [EN] Role menus: current real menu plus upcoming items. */
const NAV: Record<Role, NavItem[]> = {
  owner: [
    { key: "home", label: "Trang chủ", icon: Home },
    { key: "classes", label: "Lớp học", icon: BookOpen },
    { key: "schedule", label: "Lịch học", icon: CalendarDays },
    { key: "students", label: "Học viên", icon: GraduationCap },
    { key: "teachers", label: "Giáo viên", icon: Presentation },
    { key: "finance", label: "Học phí", icon: Wallet },
    { key: "chat", label: "Tin nhắn", icon: MessageCircle },
    { key: "reports", label: "Báo cáo", icon: BarChart3 },
    { key: "accounts", label: "Tài khoản", icon: Users, badge: "1" },
    { key: "system", label: "Hệ thống", icon: Activity },
    ME,
  ],
  staff: [
    { key: "home", label: "Trang chủ", icon: Home },
    { key: "classes", label: "Lớp học", icon: BookOpen },
    { key: "schedule", label: "Lịch học", icon: CalendarDays },
    { key: "students", label: "Học viên", icon: GraduationCap, badge: "2" },
    { key: "teachers", label: "Giáo viên", icon: Presentation },
    { key: "finance", label: "Học phí", icon: Wallet, badge: "3" },
    { key: "chat", label: "Tin nhắn", icon: MessageCircle },
    { key: "accounts", label: "Tài khoản", icon: Users },
    ME,
  ],
  teacher: [
    { key: "home", label: "Hôm nay", icon: Home },
    { key: "classes", label: "Lớp của tôi", icon: BookOpen },
    { key: "chat", label: "Tin nhắn", icon: MessageCircle, badge: "2" },
    ME,
  ],
  student: [
    { key: "home", label: "Trang chủ", icon: Home },
    { key: "classes", label: "Lớp của tôi", icon: BookOpen },
    { key: "finance", label: "Học phí", icon: Wallet },
    { key: "chat", label: "Tin nhắn", icon: MessageCircle },
    ME,
  ],
};

const PEOPLE: Record<Role, { name: string; initials: string; sub: string }> = {
  owner: { name: "Phạm Thu Hoa", initials: "TH", sub: "Chủ trung tâm · Cơ sở 1" },
  staff: { name: "Trần Thị Lan", initials: "TL", sub: "Giáo vụ · Cơ sở 1" },
  teacher: { name: "Lưu Thanh Mai", initials: "LM", sub: "Giáo viên" },
  student: { name: "Nguyễn Minh Anh", initials: "MA", sub: "Học viên · HV0087" },
};

function Sidebar({ role, active }: { role: Role; active: NavKey }) {
  const me = PEOPLE[role];
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-ink px-3 py-5 text-white lg:flex">
      <div className="px-2">
        <LogoOnDark />
      </div>
      <p className="mt-7 px-3 text-[11px] font-semibold tracking-wider text-white/40 uppercase">{role === "owner" || role === "staff" ? "Quản lý" : "Của tôi"}</p>
      <nav className="mt-2 flex flex-col gap-0.5" aria-label="Menu chính">
        {NAV[role].map((n) => {
          const Icon = n.icon;
          const on = n.key === active;
          return (
            <a
              key={n.key}
              href="#"
              aria-current={on ? "page" : undefined}
              className={`relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium ${on ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white"}`}
            >
              {on ? <span className="scarf absolute top-2 bottom-2 left-0 w-1 rounded-full" aria-hidden /> : null}
              <Icon className="size-4.5" aria-hidden />
              {n.label}
              {n.badge ? <span className="ml-auto rounded bg-red px-1.5 text-[11px] font-bold text-ink">{n.badge}</span> : null}
            </a>
          );
        })}
      </nav>
      <div className="mt-auto rounded-xl bg-white/5 p-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full bg-red font-heading text-sm font-black text-ink">{me.initials}</span>
          <div className="min-w-0 text-sm">
            <p className="truncate font-semibold">{me.name}</p>
            <p className="text-xs text-white/50">{me.sub}</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

function Header({ role }: { role: Role }) {
  const admin = role === "owner" || role === "staff";
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2 lg:hidden">
          <Mascot size={36} className="size-9!" />
          <span className="font-heading font-black">
            <span className="text-red-ink">Himi</span> Chinese
          </span>
        </div>
        {admin ? (
          <button type="button" aria-label="Tìm nhanh" className="ml-auto flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:bg-mist lg:ml-0 lg:w-80">
            <Search className="size-4" aria-hidden />
            <span className="hidden truncate whitespace-nowrap sm:inline">Tìm học viên, giáo viên, tài khoản</span>
            <kbd className="ml-auto hidden rounded border border-line px-1 text-[11px] sm:inline">Ctrl K</kbd>
          </button>
        ) : (
          <span className="ml-auto" />
        )}
        <button type="button" aria-label="Thông báo" className="relative grid size-10 cursor-pointer place-items-center rounded-lg hover:bg-mist lg:ml-auto">
          <Bell className="size-5" aria-hidden />
          <span className="absolute top-2 right-2 size-2 rounded-full bg-red" />
        </button>
      </div>
    </header>
  );
}

function BottomNav({ role, active }: { role: Role; active: NavKey }) {
  const items = NAV[role];
  const shown: NavItem[] = items.length > 5 ? [...items.slice(0, 3), { key: "more", label: "Thêm", icon: MoreHorizontal }, ME] : items;
  return (
    <nav aria-label="Menu chính" className="fixed inset-x-0 bottom-0 z-30 flex bg-ink pb-[env(safe-area-inset-bottom)] text-white lg:hidden">
      {shown.map((n) => {
        const Icon = n.icon;
        const on = n.key === active || (n.key === "more" && !shown.some((x) => x.key === active));
        return (
          <a key={n.key} href="#" aria-current={on ? "page" : undefined} className={`relative flex min-h-15 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${on ? "text-white" : "text-white/60"}`}>
            {on ? <span className="scarf absolute top-0 h-1 w-10 rounded-b-full" aria-hidden /> : null}
            <Icon className="size-5" aria-hidden />
            {n.label}
          </a>
        );
      })}
    </nav>
  );
}

/** [VI] Khung trang đã đăng nhập. [EN] Signed-in page frame. */
export function Shell({ role, active, children, wide = false }: { role: Role; active: NavKey; children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-[calc(100vh-44px)] bg-mist">
      <Sidebar role={role} active={active} />
      <div className="min-w-0 flex-1">
        <Header role={role} />
        <main className={`mx-auto space-y-4 px-4 pt-5 pb-24 sm:px-6 lg:pb-10 ${wide ? "max-w-[1400px]" : "max-w-5xl"}`}>{children}</main>
      </div>
      <BottomNav role={role} active={active} />
    </div>
  );
}

/** [VI] Thanh bản mẫu cho các màn: tên màn, vai trò đang xem, màn trước/sau (phím ← →). [EN] Prototype bar for screens. */
export function ScreenBar() {
  const path = usePathname();
  const router = useRouter();
  const slug = path.split("/").pop() ?? "";
  const index = SCREENS.findIndex((s) => s.slug === slug);
  const screen = SCREENS[index];
  const prev = SCREENS[(index - 1 + SCREENS.length) % SCREENS.length];
  const next = SCREENS[(index + 1) % SCREENS.length];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      if (e.key === "ArrowLeft" && prev) router.push(`/man-hinh/${prev.slug}`);
      if (e.key === "ArrowRight" && next) router.push(`/man-hinh/${next.slug}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, prev, next]);

  return (
    <div className="relative z-40 flex h-11 items-center gap-2 bg-[#141414] px-3 text-[13px] text-white/80">
      <Link href="/man-hinh" className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-semibold text-white hover:bg-white/10">
        <LayoutGrid className="size-4" aria-hidden /> <span className="hidden sm:inline">Tất cả màn</span>
      </Link>
      <span className="text-white/30">/</span>
      <span className="min-w-0 truncate text-white">
        {index + 1}. {screen?.title}
        {screen && screen.role !== "guest" ? <span className="hidden text-white/50 md:inline"> · đang xem với vai {ROLE_LABEL[screen.role]}</span> : null}
      </span>
      <div className="ml-auto flex items-center gap-1">
        {prev ? (
          <Link href={`/man-hinh/${prev.slug}`} aria-label={`Màn trước: ${prev.title}`} className="grid size-8 place-items-center rounded-lg hover:bg-white/10">
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
        ) : null}
        <span className="num text-white/50">
          {index + 1}/{SCREENS.length}
        </span>
        {next ? (
          <Link href={`/man-hinh/${next.slug}`} aria-label={`Màn sau: ${next.title}`} className="grid size-8 place-items-center rounded-lg hover:bg-white/10">
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** [VI] Tiêu đề trang có nút bên phải. [EN] Page heading with right-side actions. */
export function PageHead({ eyebrow, title, sub, actions, back }: { eyebrow?: string; title: string; sub?: ReactNode; actions?: ReactNode; back?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back ? (
          <a href="#" className="mb-1 inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
            <ChevronLeft className="size-4" aria-hidden /> {back}
          </a>
        ) : null}
        {eyebrow ? <p className="text-xs font-semibold tracking-wider text-muted uppercase">{eyebrow}</p> : null}
        <h1 className="font-heading text-2xl font-black sm:text-[28px]">{title}</h1>
        {sub ? <div className="mt-0.5 text-sm text-muted">{sub}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/** [VI] Thẻ có thanh tiêu đề. [EN] Card with a title bar. */
export function Card({ title, right, children, className = "", pad = false }: { title?: string; right?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`rounded-xl border border-line bg-white ${className}`}>
      {title ? (
        <div className="flex min-h-12 items-center gap-2 border-b border-line px-4">
          <h2 className="font-heading text-[15px] font-extrabold">{title}</h2>
          {right ? <div className="ml-auto flex items-center gap-2">{right}</div> : null}
        </div>
      ) : null}
      <div className={pad ? "p-4" : ""}>{children}</div>
    </section>
  );
}

/** [VI] Nhóm nút lọc có số đếm. [EN] Filter chips with counts. */
export function Chips({ items, value, onChange, label }: { items: { key: string; label: string; count?: number }[]; value: string; onChange: (k: string) => void; label: string }) {
  return (
    <div className="flex gap-1 overflow-x-auto" role="group" aria-label={label}>
      {items.map((i) => (
        <button
          key={i.key}
          type="button"
          aria-pressed={value === i.key}
          onClick={() => onChange(i.key)}
          className={`flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium ${value === i.key ? "bg-ink text-white" : "text-muted hover:bg-mist hover:text-ink"}`}
        >
          {i.label}
          {i.count !== undefined ? <span className={`num rounded px-1 text-xs ${value === i.key ? "bg-white/20" : "bg-mist"}`}>{i.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** [VI] Ô tìm trong danh sách. [EN] List search box. */
export function SearchBox({ placeholder }: { placeholder: string }) {
  return (
    <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm focus-within:border-ink/40 sm:max-w-xs">
      <Search className="size-4 shrink-0 text-muted" aria-hidden />
      <input aria-label={placeholder} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
    </label>
  );
}

/** [VI] Phân trang. [EN] Pager. */
export function Pager({ from, to, total }: { from: number; to: number; total: number }) {
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-sm text-muted">
      <span className="num">
        {from}–{to} / {total}
      </span>
      <div className="flex gap-1">
        <button type="button" disabled aria-label="Trang trước" className="grid size-9 place-items-center rounded-lg border border-line opacity-40">
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <button type="button" aria-label="Trang sau" className="grid size-9 cursor-pointer place-items-center rounded-lg border border-line text-ink hover:bg-mist">
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

const PILL = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-orange-soft text-orange-ink",
  bad: "bg-red-soft text-red-deep",
  dark: "bg-ink text-white",
  muted: "bg-mist text-muted",
} as const;

export type PillTone = keyof typeof PILL;

/** [VI] Huy hiệu trạng thái. [EN] Status pill. */
export function Pill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold whitespace-nowrap ${PILL[tone]}`}>{children}</span>;
}

/** [VI] Ô nhập có nhãn, gợi ý, lỗi. [EN] Labelled input with hint and error. */
export function Field({ label, hint, error, required, children }: { label: string; hint?: ReactNode; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">
        {label}
        {required ? <span className="text-red-ink"> *</span> : null}
      </span>
      {children}
      {error ? <span className="mt-1 block text-sm font-medium text-red-deep">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

const CONTROL = "h-11 w-full rounded-lg border bg-white px-3 text-[15px] outline-none focus:border-ink/50 focus:ring-2 focus:ring-red/15";

/** [VI] Ô chữ. [EN] Text input. */
export function Input({ invalid, className = "", ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={`${CONTROL} ${invalid ? "border-red-ink" : "border-line"} ${className}`} {...rest} />;
}

/** [VI] Ô chọn. [EN] Select. */
export function Select({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${CONTROL} border-line ${className}`} {...rest}>
      {children}
    </select>
  );
}

/** [VI] Hộp thoại đơn giản. [EN] Simple dialog. */
export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid items-end sm:place-items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Đóng" className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <div className="rise relative w-full overflow-hidden rounded-t-2xl bg-white sm:max-w-md sm:rounded-2xl">
        <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
          <h2 className="font-heading text-lg font-black">{title}</h2>
          <button type="button" aria-label="Đóng" onClick={onClose} className="ml-auto grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-mist">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-line bg-mist/60 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

/** [VI] Ô thông báo màu. [EN] Coloured notice box. */
export function Notice({ tone, icon: Icon, children }: { tone: "warn" | "bad" | "ok" | "info"; icon?: LucideIcon; children: ReactNode }) {
  const c = { warn: "bg-orange-soft", bad: "bg-red-soft", ok: "bg-ok-soft", info: "bg-mist" }[tone];
  const ic = { warn: "text-orange-ink", bad: "text-red-deep", ok: "text-ok", info: "text-muted" }[tone];
  return (
    <div className={`flex items-start gap-2.5 rounded-xl p-3.5 text-sm text-ink ${c}`}>
      {Icon ? <Icon className={`mt-0.5 size-4.5 shrink-0 ${ic}`} aria-hidden /> : null}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** [VI] Avatar chữ cái đầu. [EN] Initials avatar. */
export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const parts = name.split(" ");
  const ini = ((parts.at(-2)?.[0] ?? "") + (parts.at(-1)?.[0] ?? "")).toUpperCase();
  const s = size === "lg" ? "size-16 text-xl" : "size-9 text-xs";
  return <span className={`grid shrink-0 place-items-center rounded-full bg-ink font-heading font-black text-white ${s}`}>{ini}</span>;
}

/** [VI] Dòng thông tin nhãn – giá trị. [EN] Label–value row. */
export function Info({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-2.5 text-sm">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}
