/**
 * [VI] Đọc phiên đăng nhập trong Server Component. Mỗi request tra DB một lần (React `cache`), tính là một lần
 *      người dùng hoạt động (gia hạn thời gian chờ). Trang cần đăng nhập gọi `requireSession()`: hết phiên thì
 *      chuyển về /dang-nhap kèm lý do để màn hình đăng nhập giải thích.
 * [EN] Reads the sign-in session in Server Components. One DB lookup per request (React `cache`), counted as user
 *      activity (extends the idle timer). Protected pages call `requireSession()`: an ended session redirects to
 *      /dang-nhap with the reason so the sign-in screen can explain it.
 * @req 3A
 * @see ADR-0005
 */
import "server-only";
import {
  accountsRuntime,
  resolveSession,
  type SessionLookup,
  type SessionView,
} from "@ttt/domain/accounts";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { endReasonToParam } from "./auth-messages";
import { SESSION_COOKIE } from "./session-cookie";

/**
 * [VI] Tra phiên một lần cho mỗi request và mỗi chế độ gia hạn.
 * [EN] Looks the session up once per request and per touch mode.
 */
const lookupSession = cache(async (touch: boolean): Promise<SessionLookup> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return { status: "none" };
  // [VI] Báo Next phần sau đọc đồng hồ và DB, không được đưa vào khung tĩnh. / [EN] Tells Next what follows reads the clock and DB, never the static shell.
  await io();
  return resolveSession(await accountsRuntime(), token, { touch });
});

/**
 * [VI] Phiên của request hiện tại, tính là một lần người dùng hoạt động (gia hạn). Dùng trên trang cần đăng nhập.
 * [EN] The current request's session, counted as user activity (extended). For pages that require sign-in.
 * @req 3A
 */
export function getSessionLookup(): Promise<SessionLookup> {
  return lookupSession(true);
}

/**
 * [VI] Chỉ xem phiên, không gia hạn. Dùng ở trang công khai như /dang-nhap: trình duyệt tải trước (prefetch) trang
 *      này thì không được kéo dài phiên của người đã rời máy (review bảo mật G1-07).
 * [EN] Looks at the session without extending it. For public pages such as /dang-nhap: a browser prefetch of that page
 *      must not keep alive the session of someone who has walked away (G1-07 security review).
 * @req 3A
 */
export function peekSessionLookup(): Promise<SessionLookup> {
  return lookupSession(false);
}

/**
 * [VI] Bắt buộc đã đăng nhập. Không có phiên thì chuyển sang trang đăng nhập và không chạy tiếp.
 * [EN] Requires a signed-in user. Without a session it redirects to sign-in and never returns.
 * @req 3A
 */
export async function requireSession(): Promise<SessionView> {
  const lookup = await getSessionLookup();
  if (lookup.status === "active") return lookup.session;
  redirect(
    lookup.status === "ended"
      ? `/dang-nhap?ly-do=${endReasonToParam(lookup.reason)}`
      : "/dang-nhap",
  );
}
