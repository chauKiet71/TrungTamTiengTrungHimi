/**
 * [VI] Thanh bên trái trên màn hình rộng (từ 1024px): logo, menu theo vai trò (mục đang mở được tô và đọc là "trang
 *      hiện tại"), cuối thanh là tên người dùng và nút đăng xuất. Màn hình hẹp dùng thanh dưới đáy thay.
 * [EN] Left sidebar on wide screens (1024px and up): logo, role menu (the current item is highlighted and announced as
 *      "current page"), with the user's name and a sign-out button at the bottom. Narrow screens use the bottom bar.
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
}: {
  roles: readonly Role[];
  displayName: string;
  roleLabel: string;
}) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
      <Link href="/" className="flex items-center gap-3 px-5 py-5">
        <BrandSeal size={36} />
        <span className="font-heading text-lg leading-tight">Trung tâm tiếng Trung</span>
      </Link>
      <nav aria-label="Menu chính" className="flex-1 overflow-y-auto px-3">
        <ul className="space-y-1">
          {navFor(roles).map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex min-h-11 items-center gap-3 rounded-ctl px-3 font-medium transition-colors duration-150",
                    active
                      ? "bg-brand-soft text-brand"
                      : "text-muted hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <Icon className="size-5 shrink-0" aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex items-center gap-3 border-t border-line p-4">
        <Avatar name={displayName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{displayName}</p>
          <p className="truncate text-xs text-muted">{roleLabel}</p>
        </div>
        <form action={signOutAction}>
          <button
            type="submit"
            aria-label="Đăng xuất"
            title="Đăng xuất"
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-ctl text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
          >
            <LogOut className="size-5" aria-hidden />
          </button>
        </form>
      </div>
    </aside>
  );
}
