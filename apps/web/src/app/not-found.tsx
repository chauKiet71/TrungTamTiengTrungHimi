/**
 * [VI] Trang 404 tiếng Việt, thay trang tiếng Anh mặc định của Next. Hiện khi đường dẫn không có, hoặc khi người dùng
 *      mở trang mình không có quyền (trang quản trị trả 404 để không lộ là trang có tồn tại).
 * [EN] Vietnamese 404 page replacing Next's default English one. Shown for unknown paths, and when a user opens a page
 *      they may not access (admin pages answer 404 so they do not reveal that the page exists).
 * @req 10, 7
 */
import { BrandSeal } from "@ttt/ui";
import { Home } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Không tìm thấy trang" };

/**
 * [VI] Nội dung trang 404. / [EN] The 404 page content.
 * @req 10
 */
export default function NotFound() {
  return (
    <main className="rise mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <BrandSeal size={56} />
      <h1 className="mt-6 font-heading text-3xl leading-tight">Không tìm thấy trang</h1>
      <p className="mt-2 text-muted">
        Trang này không có, hoặc tài khoản của bạn không được xem trang này.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-ctl bg-primary px-5 font-semibold text-primary-fg hover:opacity-90"
      >
        <Home className="size-4" aria-hidden />
        Về trang chủ
      </Link>
    </main>
  );
}
