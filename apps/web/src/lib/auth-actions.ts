/**
 * [VI] Server action cho đăng nhập, đăng xuất, tự đăng xuất khi không hoạt động và giữ phiên khi người dùng còn thao tác.
 *      Mọi kiểm tra thật nằm trong module accounts; ở đây chỉ đọc form, đặt/xóa cookie và chuyển trang.
 *      Không bao giờ ghi mật khẩu ra log.
 * [EN] Server actions for sign-in, sign-out, idle sign-out and keep-alive while the user is still active.
 *      All real checks live in the accounts module; this file only reads the form, sets/clears the cookie and redirects.
 *      Passwords are never logged.
 * @req 3A
 * @see ADR-0005
 */
"use server";
import {
  ABSOLUTE_SESSION_SECONDS,
  accountsRuntime,
  resolveSession,
  signIn,
  signOut,
} from "@ttt/domain/accounts";
import { cookies, headers } from "next/headers";
import { isIP } from "node:net";
import { redirect } from "next/navigation";
import { endReasonToParam, safeNextPath, type SignInFailure } from "./auth-messages";
import { SESSION_COOKIE, sessionCookieOptions } from "./session-cookie";

/** [VI] Trạng thái form đăng nhập giữa các lần gửi. / [EN] Sign-in form state between submissions. */
export interface SignInState {
  username: string;
  failure?: SignInFailure;
}

/**
 * [VI] IP người dùng: Caddy đặt X-Forwarded-For, lấy phần tử đầu. Dùng để ghi vào phiên và đếm lần sai theo mạng.
 *      Giá trị không phải IP hợp lệ thì bỏ, để chuỗi rác không thành khóa Redis hay dữ liệu trong DB.
 * [EN] Client IP: Caddy sets X-Forwarded-For; take the first entry. Stored on the session and used to count failures
 *      per network. Anything that is not a valid IP is dropped, so junk never becomes a Redis key or DB data.
 * @req 3A, 9
 */
function clientIp(list: Headers): string | undefined {
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || list.get("x-real-ip")?.trim();
  return ip && isIP(ip) !== 0 ? ip : undefined;
}

/**
 * [VI] Gửi form đăng nhập. Đúng thì đặt cookie và chuyển tới trang định vào; sai thì trả lỗi cho form hiện.
 * [EN] Sign-in form submission. On success set the cookie and go to the intended page; otherwise return the failure.
 * @req 3A
 */
export async function signInAction(_previous: SignInState, form: FormData): Promise<SignInState> {
  const username = String(form.get("username") ?? "").slice(0, 64);
  const password = String(form.get("password") ?? "");
  const next = safeNextPath(form.get("tiep"));
  const requestHeaders = await headers();

  let result: Awaited<ReturnType<typeof signIn>>;
  try {
    result = await signIn(await accountsRuntime(), {
      username,
      password,
      ipAddress: clientIp(requestHeaders),
      userAgent: requestHeaders.get("user-agent") ?? undefined,
    });
  } catch (error) {
    console.error("[web] sign-in unavailable", error instanceof Error ? error.message : "unknown");
    return { username, failure: { reason: "unavailable" } };
  }
  if (!result.ok) return { username, failure: result };

  // [VI] Thu hồi phiên cũ của trình duyệt này (nếu còn) để không để lại phiên mồ côi sống tới 12 giờ.
  // [EN] Revoke this browser's previous session (if any) so no orphaned session lingers for up to 12 hours.
  const jar = await cookies();
  const previous = jar.get(SESSION_COOKIE)?.value;
  if (previous) {
    await signOut(await accountsRuntime(), previous).catch((error: unknown) => {
      console.error(
        "[web] old session not revoked",
        error instanceof Error ? error.message : "unknown",
      );
    });
  }
  jar.set(SESSION_COOKIE, result.token, sessionCookieOptions(ABSOLUTE_SESSION_SECONDS));
  redirect(next);
}

/**
 * [VI] Thu hồi phiên ở máy chủ, xóa cookie rồi về trang đăng nhập với lý do tương ứng.
 * [EN] Revokes the server session, clears the cookie and returns to sign-in with the matching reason.
 */
async function endSession(reason: "SIGNED_OUT" | "IDLE"): Promise<never> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  try {
    await signOut(await accountsRuntime(), token, reason);
  } catch (error) {
    // [VI] DB lỗi vẫn xóa cookie; phiên còn lại sẽ tự hết hạn. / [EN] On DB failure still clear the cookie; the session expires on its own.
    console.error("[web] sign-out failed", error instanceof Error ? error.message : "unknown");
  }
  jar.delete(SESSION_COOKIE);
  redirect(`/dang-nhap?ly-do=${endReasonToParam(reason)}`);
}

/**
 * [VI] Người dùng bấm "Đăng xuất". / [EN] The user pressed "Sign out".
 * @req 3A
 */
export async function signOutAction(): Promise<never> {
  return endSession("SIGNED_OUT");
}

/**
 * [VI] Trình duyệt tự đăng xuất khi hết thời gian chờ (30 phút, admin 15 phút).
 * [EN] The browser signs out by itself when the idle timer runs out (30 minutes, 15 for admins).
 * @req 3A
 */
export async function idleSignOutAction(): Promise<never> {
  return endSession("IDLE");
}

/**
 * [VI] Người dùng vẫn đang thao tác trên trang (gõ, cuộn, bấm) mà chưa tải trang mới: gia hạn phiên ở máy chủ.
 *      Trả false khi phiên đã hết để trình duyệt chuyển sang trang đăng nhập.
 * [EN] The user is still active on the page (typing, scrolling, clicking) without loading a new page: extend the
 *      server session. Returns false when the session has already ended so the browser can go to sign-in.
 * @req 3A
 */
export async function keepAliveAction(): Promise<{ active: boolean; reason?: string }> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const lookup = await resolveSession(await accountsRuntime(), token, { touch: true });
  if (lookup.status === "active") return { active: true };
  return {
    active: false,
    reason: lookup.status === "ended" ? endReasonToParam(lookup.reason) : undefined,
  };
}
