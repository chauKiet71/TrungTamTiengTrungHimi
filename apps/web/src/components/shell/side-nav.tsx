/**
 * [VI] Thanh bên trái trên màn hình rộng (từ 1024px), nền đen #222 theo phong cách bản 2: logo Himi, menu theo vai trò
 *      (mục đang mở có vạch khăn đỏ cam bên trái và đọc là "trang hiện tại"), cuối thanh là tên người dùng và nút đăng
 *      xuất. Màn hình hẹp dùng thanh dưới đáy thay.
 * [EN] Left sidebar on wide screens (1024px and up), #222 background per version 2: Himi logo, role menu (the current
 *      item has a red-orange scarf bar on its left and is announced as "current page"), with the user's name and a
 *      sign-out button at the bottom. Narrow screens use the bottom bar.
 * @req 10
 * @see implementation-plan 2A.1
 */
"use client";
import type { Role } from "@ttt/shared";
import { Avatar, BrandSeal, cx } from "@ttt/ui";
import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOutAction } from "@/lib/auth-actions";
import { isActive, navFor } from "@/lib/navigation";

/**
 * [VI] Thanh bên trái của khung. / [EN] The left sidebar of the shell.
 * @req 10
 */
export function SideNav({
  roles,
  displayName,
  roleLabel,
  photoSrc = null,
}: {
  roles: readonly Role[];
  displayName: string;
  roleLabel: string;
  /** [VI] Ảnh đại diện đã duyệt (G2-09). / [EN] Approved avatar (G2-09). */
  photoSrc?: string | null;
}) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col bg-nav text-nav-fg lg:flex">
      <Link href="/" className="flex items-center gap-3 px-5 py-5">
        <BrandSeal size={36} />
        <span className="font-heading text-xl leading-tight font-black">
          <span className="text-accent">Himi</span> Chinese
        </span>
      </Link>
      <nav aria-label="Menu chính" className="flex-1 overflow-y-auto px-3">
        <ul className="space-y-0.5">
          {navFor(roles).map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "relative flex min-h-11 items-center gap-3 rounded-ctl px-3 text-[15px] font-medium transition-colors duration-150",
                    active
                      ? "bg-nav-active text-nav-fg"
                      : "text-nav-muted hover:bg-nav-hover hover:text-nav-fg",
                  )}
                >
                  {active ? (
                    <span
                      className="scarf absolute top-2 bottom-2 left-0 w-1 rounded-full"
                      aria-hidden
                    />
                  ) : null}
                  <Icon className="size-5 shrink-0" aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="m-3 flex items-center gap-3 rounded-card bg-nav-hover p-3">
        <Avatar name={displayName} src={photoSrc} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{displayName}</p>
          <p className="truncate text-xs text-nav-muted">{roleLabel}</p>
        </div>
        <form action={signOutAction}>
          <button
            type="submit"
            aria-label="Đăng xuất"
            title="Đăng xuất"
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-ctl text-nav-muted transition-colors duration-150 hover:bg-nav-active hover:text-nav-fg"
          >
            <LogOut className="size-5" aria-hidden />
          </button>
        </form>
      </div>
    </aside>
  );
}
