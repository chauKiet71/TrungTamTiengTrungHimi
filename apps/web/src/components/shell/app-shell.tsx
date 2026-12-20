/**
 * [VI] Khung chung của mọi trang sau đăng nhập (G1-12): thanh bên trên máy tính, thanh dưới đáy trên điện thoại, thanh
 *      trên có tìm nhanh `Ctrl+K` và nút sáng/tối, liên kết "Bỏ qua tới nội dung chính" cho người dùng bàn phím, vùng
 *      thông báo nổi (toast) và bộ tự đăng xuất khi không thao tác. Trang con chỉ vẽ phần nội dung.
 * [EN] Shared frame for every signed-in page (G1-12): sidebar on desktop, bottom bar on phones, a top bar with `Ctrl+K`
 *      quick search and the light/dark button, a "Skip to main content" link for keyboard users, the toast region and
 *      the idle sign-out guard. Child pages render only their content.
 * [VI] G2-13: chuông thông báo cạnh nút sáng/tối. / [EN] G2-13: the notification bell next to the theme button.
 * [VI] G3-14: nút Tin nhắn có số chưa đọc cạnh chuông. / [EN] G3-14: the Messages button with an unread badge.
 * @req 10, 3A
 * @see implementation-plan 2A.1
 */
import { isAdminRole, ROLE_LABEL_VI, type Role } from "@ttt/shared";
import { BrandSeal, ToastProvider } from "@ttt/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { IdleGuard } from "@/components/idle-guard";
import { BottomNav } from "./bottom-nav";
import { ChatButton } from "./chat-button";
import { CommandSearch } from "./command-search";
import { NotificationBell } from "./notification-bell";
import { avatarSrc } from "@/lib/photo-messages";
import { SideNav } from "./side-nav";
import { ThemeToggle } from "./theme-toggle";

/** [VI] Thông tin người dùng khung cần. / [EN] User info the shell needs. */
export interface ShellUser {
  displayName: string;
  roles: readonly Role[];
  /** [VI] Ảnh đại diện đã duyệt (G2-09). / [EN] Approved avatar (G2-09). */
  photoId?: string | null;
  /** [VI] Số thông báo chưa đọc (G2-13). / [EN] Unread notification count (G2-13). */
  unreadNotifications?: number;
  /** [VI] Số tin nhắn chưa đọc (G3-14). / [EN] Unread message count (G3-14). */
  unreadMessages?: number;
}

/**
 * [VI] Khung trang sau đăng nhập. / [EN] The signed-in page frame.
 * @req 10, 3A
 */
export function AppShell({
  user,
  idleTimeoutSeconds,
  children,
}: {
  user: ShellUser;
  idleTimeoutSeconds: number;
  children: ReactNode;
}) {
  const roleLabel = user.roles.map((role) => ROLE_LABEL_VI[role]).join(" · ");
  return (
    <ToastProvider>
      <a
        href="#main"
        className="sr-only z-(--z-toast) rounded-ctl bg-primary px-4 py-3 font-semibold text-primary-fg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Bỏ qua tới nội dung chính
      </a>
      <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <SideNav
          roles={user.roles}
          displayName={user.displayName}
          roleLabel={roleLabel}
          photoSrc={avatarSrc(user.photoId)}
        />
        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-(--z-sticky) border-b border-line bg-surface">
            <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-4 sm:px-6">
              <Link href="/" className="flex min-w-0 items-center gap-3 rounded-ctl lg:hidden">
                <BrandSeal size={32} />
                <span className="truncate font-heading text-lg font-black">
                  <span className="text-brand">Himi</span> Chinese
                </span>
              </Link>
              <div className="flex flex-1 justify-end sm:justify-start lg:justify-start">
                <CommandSearch roles={user.roles} canSearchServer={user.roles.some(isAdminRole)} />
              </div>
              <ChatButton unread={user.unreadMessages ?? 0} />
              <NotificationBell unread={user.unreadNotifications ?? 0} />
              <ThemeToggle />
            </div>
          </header>
          <main
            id="main"
            tabIndex={-1}
            className="flex-1 pb-[calc(var(--nav-height)+env(safe-area-inset-bottom))] outline-none lg:pb-0"
          >
            {children}
          </main>
        </div>
      </div>
      <BottomNav roles={user.roles} />
      <IdleGuard idleTimeoutSeconds={idleTimeoutSeconds} />
    </ToastProvider>
  );
}

/**
 * [VI] Khung chờ trong lúc kiểm tra phiên, cùng bố cục để trang không nhảy. / [EN] Placeholder while the session is
 *      checked, same layout so nothing jumps.
 * @req 10
 */
export function ShellSkeleton() {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]" aria-hidden>
      <div className="hidden bg-nav lg:block" />
      <div>
        <div className="h-16 border-b border-line bg-surface" />
        <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-32 rounded" />
          <div className="skeleton h-10 w-2/3 rounded" />
          <div className="skeleton h-40 rounded-card" />
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 h-16 bg-nav lg:hidden" />
    </div>
  );
}
