/**
 * [VI] Thanh trên của các trang đã đăng nhập: logo (bấm về trang chủ), tên người dùng, nút đăng xuất. Tạm dùng tới khi
 *      G1-12 có khung giao diện theo vai trò.
 * [EN] Top bar for signed-in pages: logo (links home), the user's name, a sign-out button. A stand-in until G1-12 brings
 *      the per-role shell.
 * @req 3A, 10
 */
import { LogOut } from "lucide-react";
import Link from "next/link";
import { BrandSeal, Button } from "./ui";
import { signOutAction } from "@/lib/auth-actions";

/**
 * [VI] Thanh trên dính đầu trang. / [EN] Sticky top bar.
 * @req 10
 */
export function AppHeader({ displayName }: { displayName: string }) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-3 rounded-ctl">
          <BrandSeal size={36} />
          <span className="truncate font-heading text-lg">Trung tâm tiếng Trung</span>
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted sm:inline">{displayName}</span>
          <form action={signOutAction}>
            <Button type="submit" variant="ghost" aria-label="Đăng xuất">
              <LogOut className="size-5" aria-hidden />
              <span className="hidden sm:inline">Đăng xuất</span>
            </Button>
          </form>
        </div>
      </div>
    </header>
  );
}
