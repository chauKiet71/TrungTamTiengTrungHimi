/**
 * [VI] Trang "Tôi" (mục cuối của menu, mọi vai trò): ảnh đại diện chữ cái, tên, tên đăng nhập, vai trò; chọn giao
 *      diện Sáng / Tối / Theo máy; lối vào Bảo mật tài khoản và Điều khoản sử dụng; nút đăng xuất to, dễ thấy trên điện
 *      thoại (thanh dưới đáy không có chỗ cho nút đăng xuất). Task sau thêm "Thông báo" và "Hồ sơ" vào đây.
 * [EN] The "Me" page (last menu item, every role): letter avatar, name, username, roles; Light / Dark / System theme
 *      choice; links to Account security and Terms of use; a large sign-out button that is easy to find on phones (the
 *      bottom bar has no room for one). Later tasks add "Notifications" and "Profile" here.
 * @req 3A, 10
 */
import { ROLE_LABEL_VI } from "@ttt/shared";
import { Avatar, Badge, Button } from "@ttt/ui";
import { ChevronRight, FileText, LogOut, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ThemeChooser } from "@/components/shell/theme-toggle";
import { signOutAction } from "@/lib/auth-actions";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tài khoản của tôi" };

/**
 * [VI] Trang "Tôi". / [EN] The "Me" page.
 * @req 3A, 10
 */
export default function MePage() {
  return (
    <Suspense fallback={<MeSkeleton />}>
      <MeScreen />
    </Suspense>
  );
}

/**
 * [VI] Nội dung theo người dùng. / [EN] Per-user content.
 * @req 3A, 10
 */
async function MeScreen() {
  const { user } = await requireSession();
  return (
    <div className="rise mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="sr-only">Tài khoản của tôi</h1>
      <section className="flex items-center gap-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
        <Avatar name={user.displayName} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-2xl leading-tight">{user.displayName}</p>
          <p className="truncate font-mono text-sm text-muted">{user.username}</p>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Vai trò">
            {user.roles.map((role) => (
              <li key={role}>
                <Badge tone="brand">{ROLE_LABEL_VI[role]}</Badge>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section
        aria-labelledby="appearance-title"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        <h2 id="appearance-title" className="font-semibold">
          Giao diện
        </h2>
        <p className="mt-1 text-sm text-muted">
          &quot;Theo máy&quot; tự chuyển tối khi điện thoại hoặc máy tính của bạn bật chế độ tối.
        </p>
        <div className="mt-4">
          <ThemeChooser />
        </div>
      </section>

      <nav aria-label="Cài đặt khác" className="mt-6">
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <MenuRow href="/tai-khoan/bao-mat" icon={<ShieldCheck className="size-5" aria-hidden />}>
            Bảo mật tài khoản
          </MenuRow>
          <MenuRow href="/dieu-khoan" icon={<FileText className="size-5" aria-hidden />}>
            Điều khoản sử dụng
          </MenuRow>
        </ul>
      </nav>

      <form action={signOutAction} className="mt-6">
        <Button type="submit" variant="danger-soft" size="lg" block icon={LogOut}>
          Đăng xuất
        </Button>
      </form>
    </div>
  );
}

/**
 * [VI] Một dòng trong danh sách cài đặt. / [EN] One row of the settings list.
 */
function MenuRow({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-14 items-center gap-3 px-5 font-medium transition-colors duration-150 hover:bg-surface-2"
      >
        <span className="text-muted">{icon}</span>
        <span className="flex-1">{children}</span>
        <ChevronRight className="size-5 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function MeSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-10" aria-hidden>
      <div className="skeleton h-28 rounded-card" />
      <div className="skeleton h-36 rounded-card" />
      <div className="skeleton h-28 rounded-card" />
    </div>
  );
}
