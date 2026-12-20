/**
 * [VI] Bố cục chung của khu vực đã đăng nhập (nhóm route `(app)`, không đổi đường dẫn). Kiểm tra phiên một lần ở đây
 *      bằng `requireSession()` làm lưới an toàn: trang mới quên gọi vẫn không lộ nội dung cho người chưa đăng nhập
 *      (review G1-07). Nhưng Next không vẽ lại layout khi chuyển trang phía trình duyệt, nên MỖI TRANG VẪN PHẢI tự gọi
 *      `requireSession()` (hàm có cache theo request nên gọi hai lần không tốn thêm truy vấn). Nội dung trang nằm bên
 *      trong khung chỉ được vẽ sau khi kiểm tra xong.
 * [EN] Shared layout of the signed-in area (route group `(app)`, URLs unchanged). It checks the session once here with
 *      `requireSession()` as a safety net: a new page that forgets the check still shows nothing to signed-out users
 *      (G1-07 review). Next does not re-render layouts on client navigation, so EVERY PAGE MUST STILL call
 *      `requireSession()` itself (it is cached per request, so the second call costs no extra query). Page content sits
 *      inside the shell and renders only after the check resolves.
 * @req 3A, 10
 * @see implementation-plan 2A.1
 */
import { chatRuntime, unreadTotal } from "@ttt/domain/chat";
import { notificationsRuntime, unreadNotificationCount } from "@ttt/domain/notifications";
import { Suspense, type ReactNode } from "react";
import { AppShell, ShellSkeleton } from "@/components/shell/app-shell";
import { requireSession } from "@/lib/session";

/**
 * [VI] Khung chờ hiện ngay, khung thật vẽ khi có phiên. / [EN] Placeholder at once, the real shell once the session resolves.
 * @req 10
 */
export default function SignedInLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

/**
 * [VI] Kiểm tra phiên rồi bọc trang trong khung theo vai trò. / [EN] Checks the session, then wraps the page in the role shell.
 */
async function Shell({ children }: { children: ReactNode }) {
  const session = await requireSession();
  // [VI] G2-13: số trên chuông; lỗi DB thì chỉ ẩn số, không làm hỏng khung. / [EN] G2-13: the bell count; a DB error
  //      only hides the number, never the shell.
  // [VI] G3-14: số tin nhắn chưa đọc; chưa cấu hình khóa chat hay lỗi DB thì 0. / [EN] G3-14: unread messages; 0
  //      when the chat key is missing or the DB fails.
  const [unread, unreadMessages] = await Promise.all([
    unreadNotificationCount(notificationsRuntime(), session).catch(() => 0),
    Promise.resolve()
      .then(() => unreadTotal(chatRuntime(), session))
      .catch(() => 0),
  ]);
  return (
    <AppShell
      user={{
        displayName: session.user.displayName,
        roles: session.user.roles,
        photoId: session.user.photoId ?? null,
        unreadNotifications: unread,
        unreadMessages,
      }}
      idleTimeoutSeconds={session.idleTimeoutSeconds}
    >
      {children}
    </AppShell>
  );
}
