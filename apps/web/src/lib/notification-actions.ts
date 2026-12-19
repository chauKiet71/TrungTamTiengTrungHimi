/**
 * [VI] Server action của thông báo (G2-13): mở một thông báo (đánh dấu đã đọc rồi chuyển tới trang liên quan) và đánh
 *      dấu đọc tất cả. Quyền thật nằm trong module notifications: chỉ thông báo của chính mình.
 * [EN] Notification server actions (G2-13): open one (mark it read, then go to the related page) and mark everything
 *      read. The real check lives in the notifications module: only one's own notifications.
 * @req 3K, 9
 */
"use server";
import {
  markAllNotificationsRead,
  notificationsRuntime,
  openNotification,
} from "@ttt/domain/notifications";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { NOTIFICATIONS_PAGE } from "./notification-messages";
import { requireSession } from "./session";

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] notification ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/**
 * [VI] Mở một thông báo: đánh dấu đã đọc, chuyển tới trang liên quan (không có thì ở lại danh sách).
 * [EN] Opens a notification: marks it read and goes to the related page (or stays on the list).
 * @req 3K
 */
export async function openNotificationAction(form: FormData): Promise<void> {
  const session = await requireSession();
  const raw = form.get("id");
  let target = NOTIFICATIONS_PAGE;
  try {
    const result = await openNotification(
      notificationsRuntime(),
      session,
      typeof raw === "string" ? raw : "",
    );
    if (result.ok && result.href) target = result.href;
  } catch (error) {
    logFailure("open", error);
    target = `${NOTIFICATIONS_PAGE}?loi=1`;
  }
  revalidatePath("/", "layout");
  redirect(target);
}

/**
 * [VI] Đánh dấu đọc tất cả thông báo của mình. / [EN] Marks all of one's notifications read.
 * @req 3K
 */
export async function markAllReadAction(): Promise<void> {
  const session = await requireSession();
  let target = `${NOTIFICATIONS_PAGE}?xong=da-doc`;
  try {
    await markAllNotificationsRead(notificationsRuntime(), session);
  } catch (error) {
    logFailure("mark-all", error);
    target = `${NOTIFICATIONS_PAGE}?loi=1`;
  }
  revalidatePath("/", "layout");
  redirect(target);
}
