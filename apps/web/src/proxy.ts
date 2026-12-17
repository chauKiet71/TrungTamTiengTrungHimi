/**
 * [VI] Chặn sớm: chưa có cookie phiên thì chuyển ngay về /dang-nhap (mục 9: mọi trang phải đăng nhập), kèm `tiep`
 *      để đăng nhập xong quay lại đúng chỗ. Đây chỉ là kiểm tra lạc quan; kiểm thật (phiên còn sống, chưa hết giờ)
 *      nằm ở `requireSession()` trên từng trang. Webhook SePay (G2-16) sẽ là ngoại lệ duy nhất.
 * [EN] Early gate: without a session cookie, redirect straight to /dang-nhap (section 9: every page needs sign-in),
 *      with `tiep` so the user lands back where they were. This is only an optimistic check; the real one (session
 *      alive, not idle) is `requireSession()` on each page. The SePay webhook (G2-16) will be the only exception.
 * @req 3A, 9
 * @see ADR-0005
 */
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "./lib/session-cookie";

const PUBLIC_PATHS = new Set(["/dang-nhap"]);

/**
 * [VI] Chuyển người chưa đăng nhập sang trang đăng nhập. / [EN] Sends signed-out visitors to the sign-in page.
 * @req 3A, 9
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.has(pathname) || request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.next();
  }
  const target = new URL("/dang-nhap", request.url);
  if (pathname !== "/") target.searchParams.set("tiep", `${pathname}${search}`);
  return NextResponse.redirect(target);
}

export const config = {
  // [VI] Bỏ qua file tĩnh và ảnh để CSS, JS, font vẫn tải được ở trang đăng nhập.
  // [EN] Skip static files and images so CSS, JS and fonts still load on the sign-in page.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2?)$).*)",
  ],
};
