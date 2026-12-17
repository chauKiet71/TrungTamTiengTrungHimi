"use client";
/**
 * [VI] Khung ứng dụng theo vai trò: máy tính có thanh bên trái, điện thoại có thanh trên + thanh điều hướng dưới đáy
 *      (ngón cái với tới được). Thanh "Bản mẫu G1-00" ở trên cùng để đổi hướng, vai trò, trạng thái dữ liệu, chế độ tối.
 * [EN] Role-aware app shell: left sidebar on desktop, top bar + bottom navigation on phones (thumb-reachable).
 *      The "G1-00 prototype" strip on top switches direction, role, data state and dark mode.
 * @req 2A.1, 2A.2, 10
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  BarChart3,
  CalendarDays,
  CheckSquare,
  Columns2,
  Home,
  MessageCircle,
  Moon,
  Settings,
  SlidersHorizontal,
  Sun,
  UserPlus,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { usePrototype, type DataView } from "./prototype-provider";
import { Avatar, Sheet, cx } from "./ui";

export type RoleKey = "chu-trung-tam" | "giao-vu" | "giao-vien" | "hoc-vien";

type NavItem = { label: string; icon: LucideIcon; badge?: number };

// [VI] Menu mỗi vai trò tối đa 5 mục để vừa thanh dưới đáy điện thoại. [EN] Max 5 items per role to fit the phone bottom bar.
export const ROLES: Record<RoleKey, { label: string; person: string; nav: NavItem[]; bell: number }> = {
  "chu-trung-tam": {
    label: "Chủ trung tâm",
    person: "Phạm Thu Hoa",
    bell: 4,
    nav: [
      { label: "Trang chủ", icon: Home },
      { label: "Chờ duyệt", icon: CheckSquare, badge: 3 },
      { label: "Báo cáo", icon: BarChart3 },
      { label: "Tin nhắn", icon: MessageCircle },
      { label: "Cài đặt", icon: Settings },
    ],
  },
  "giao-vu": {
    label: "Giáo vụ",
    person: "Trần Thị Lan",
    bell: 6,
    nav: [
      { label: "Hôm nay", icon: Home },
      { label: "Học viên", icon: Users },
      { label: "Lớp & lịch", icon: CalendarDays },
      { label: "Học phí", icon: Wallet, badge: 2 },
      { label: "Tuyển sinh", icon: UserPlus },
    ],
  },
  "giao-vien": {
    label: "Giáo viên",
    person: "Chen Wei",
    bell: 2,
    nav: [
      { label: "Hôm nay", icon: Home },
      { label: "Lịch dạy", icon: CalendarDays },
      { label: "Lớp", icon: Users },
      { label: "Tin nhắn", icon: MessageCircle, badge: 3 },
      { label: "Tôi", icon: UserRound },
    ],
  },
  "hoc-vien": {
    label: "Học viên",
    person: "Nguyễn Minh Anh",
    bell: 1,
    nav: [
      { label: "Trang chủ", icon: Home },
      { label: "Lịch học", icon: CalendarDays },
      { label: "Học phí", icon: Wallet, badge: 1 },
      { label: "Tin nhắn", icon: MessageCircle },
      { label: "Tôi", icon: UserRound },
    ],
  },
};

/** [VI] Con dấu logo: chữ 中 trên nền màu thương hiệu. [EN] Seal logo: 中 on the brand colour. */
export function Seal({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-ctl bg-brand font-hanzi font-bold text-white dark:text-black",
        size === "lg" ? "size-14 text-3xl" : "size-10 text-xl",
      )}
    >
      中
    </span>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-white/15 bg-white/5 p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={cx(
            "min-h-9 cursor-pointer rounded-md px-3 text-xs font-semibold transition-colors",
            value === o.v ? "bg-white text-neutral-900" : "text-neutral-300 hover:text-white",
          )}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

/**
 * [VI] Thanh điều khiển bản mẫu (không thuộc sản phẩm thật). Phím tắt: D đổi hướng A/B.
 * [EN] Prototype control strip (not part of the real product). Shortcut: D toggles direction A/B.
 */
export function PrototypeBar({ role }: { role?: RoleKey }) {
  const { dir, setDir, dark, setDark, view, setView, embed } = usePrototype();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "d") setDir(dir === "a" ? "b" : "a");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dir, setDir]);

  if (embed) return null;

  const dirSeg = (
    <Segmented
      label="Hướng giao diện"
      value={dir}
      onChange={setDir}
      options={[
        { v: "a", l: "A · Mực & Son" },
        { v: "b", l: "B · Ngọc bích" },
      ]}
    />
  );
  const viewSeg = (
    <Segmented<DataView>
      label="Trạng thái dữ liệu"
      value={view}
      onChange={setView}
      options={[
        { v: "data", l: "Có dữ liệu" },
        { v: "loading", l: "Đang tải" },
        { v: "empty", l: "Trống" },
      ]}
    />
  );
  const darkBtn = (
    <button
      type="button"
      onClick={() => setDark(!dark)}
      aria-label={dark ? "Chuyển sang nền sáng" : "Chuyển sang nền tối"}
      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs font-semibold text-neutral-200 hover:bg-white/10"
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      {dark ? "Sáng" : "Tối"}
    </button>
  );
  const roleLinks = (
    <nav aria-label="Đổi vai trò" className="flex flex-wrap gap-1">
      {(Object.keys(ROLES) as RoleKey[]).map((k) => (
        <Link
          key={k}
          href={`/${k}`}
          aria-current={role === k ? "page" : undefined}
          className={cx(
            "inline-flex min-h-9 items-center rounded-md px-2.5 text-xs font-semibold",
            role === k ? "bg-white/15 text-white" : "text-neutral-300 hover:text-white",
          )}
        >
          {ROLES[k].label}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="bg-neutral-900 text-neutral-100">
      <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-3 py-2">
        <Link href="/" className="text-xs font-bold tracking-wide whitespace-nowrap text-neutral-400 hover:text-white">
          BẢN MẪU G1-00
        </Link>
        <div className="hidden flex-1 flex-wrap items-center gap-2 xl:flex">
          {dirSeg}
          {roleLinks}
          <span className="flex-1" />
          {viewSeg}
          {darkBtn}
          <Link
            href={`/so-sanh${role ? `?role=${role}` : ""}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-neutral-900 hover:bg-neutral-200"
          >
            <Columns2 className="size-4" /> So sánh A/B
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-end gap-2 xl:hidden">
          {dirSeg}
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Thêm tùy chọn bản mẫu"
            className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-white/15 px-2.5 text-neutral-200"
          >
            <SlidersHorizontal className="size-4" />
          </button>
        </div>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Tùy chọn bản mẫu">
        <div className="space-y-4 rounded-ctl bg-neutral-900 p-4 text-neutral-100">
          <div className="space-y-1.5">
            <p className="text-xs text-neutral-400">Vai trò</p>
            {roleLinks}
          </div>
          <div className="space-y-1.5">
            <p className="text-xs text-neutral-400">Trạng thái dữ liệu</p>
            {viewSeg}
          </div>
          <div className="flex flex-wrap gap-2">
            {darkBtn}
            <Link
              href={`/so-sanh${role ? `?role=${role}` : ""}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-neutral-900"
            >
              <Columns2 className="size-4" /> So sánh A/B
            </Link>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/**
 * [VI] Khung trang của một vai trò.
 * [EN] Page frame for one role.
 */
export function AppShell({ role, children }: { role: RoleKey; children: React.ReactNode }) {
  const cfg = ROLES[role];
  return (
    <div className="flex min-h-dvh flex-col">
      <PrototypeBar role={role} />
      <div className="flex flex-1">
        {/* [VI] Thanh bên (máy tính). [EN] Sidebar (desktop). */}
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-sidebar-line bg-sidebar text-sidebar-fg lg:flex">
          <div className="flex items-center gap-3 px-5 py-5">
            <Seal />
            <div className="leading-tight">
              <p className="font-heading text-base">Trung tâm tiếng Trung</p>
              <p className="text-xs text-sidebar-muted">{cfg.label}</p>
            </div>
          </div>
          <nav aria-label="Điều hướng chính" className="flex-1 space-y-1 px-3">
            {cfg.nav.map((n, i) => (
              <a
                key={n.label}
                href="#"
                aria-current={i === 0 ? "page" : undefined}
                className={cx(
                  "flex min-h-11 items-center gap-3 rounded-ctl px-3 text-sm font-medium transition-colors",
                  i === 0 ? "bg-sidebar-active text-sidebar-active-fg" : "hover:bg-sidebar-active/60",
                )}
              >
                <n.icon className="size-5" aria-hidden />
                <span className="flex-1">{n.label}</span>
                {n.badge ? <span className="num rounded-full bg-brand px-2 text-xs font-bold text-white dark:text-black">{n.badge}</span> : null}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-3 border-t border-sidebar-line px-5 py-4">
            <Avatar name={cfg.person} size="sm" />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold">{cfg.person}</p>
              <p className="text-xs text-sidebar-muted">{cfg.label}</p>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* [VI] Thanh trên (điện thoại + máy tính). [EN] Top bar (phone + desktop). */}
          <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface/90 px-4 py-2.5 backdrop-blur lg:px-8">
            <span className="lg:hidden">
              <Seal />
            </span>
            <p className="flex-1 truncate text-sm text-muted">
              <span className="font-semibold text-ink">{cfg.label}</span>
              <span className="hidden sm:inline"> · Trung tâm tiếng Trung</span>
            </p>
            <button type="button" aria-label={`Thông báo, ${cfg.bell} mục chưa đọc`} className="relative cursor-pointer rounded-ctl p-2.5 text-ink hover:bg-surface-2">
              <Bell className="size-5" />
              <span className="num absolute top-1 right-1 flex size-4.5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white dark:text-black">
                {cfg.bell}
              </span>
            </button>
            <span className="lg:hidden">
              <Avatar name={cfg.person} size="sm" />
            </span>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">{children}</main>
        </div>
      </div>

      {/* [VI] Thanh điều hướng dưới đáy (điện thoại). [EN] Bottom navigation (phone). */}
      <nav aria-label="Điều hướng chính" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <ul className="mx-auto flex max-w-lg">
          {cfg.nav.map((n, i) => (
            <li key={n.label} className="flex-1">
              <a
                href="#"
                aria-current={i === 0 ? "page" : undefined}
                className={cx("relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", i === 0 ? "text-brand" : "text-muted")}
              >
                <n.icon className="size-5.5" aria-hidden />
                {n.label}
                {n.badge ? (
                  <span className="num absolute top-1.5 left-1/2 ml-2 rounded-full bg-brand px-1.5 text-[10px] font-bold text-white dark:text-black">{n.badge}</span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
