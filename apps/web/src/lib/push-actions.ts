/**
 * [VI] Server action của thông báo đẩy (G4-06): lưu đăng ký push của trình duyệt đang dùng, gỡ đăng ký khi tắt. Dữ liệu
 *      trình duyệt gửi được kiểm lại trong module notifications; chỉ gỡ được đăng ký của chính mình.
 * [EN] Push server actions (G4-06): save the current browser's subscription, remove it when turned off. The browser's
 *      data is re-validated in the notifications module; one can only remove one's own subscription.
 * @req 4O, 9
 */
"use server";
import {
  notificationsRuntime,
  removePushSubscription,
  savePushSubscription,
} from "@ttt/domain/notifications";
import { requireSession } from "./session";

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(`[web] push ${label} failed`, error instanceof Error ? error.message : "unknown");
}

/**
 * [VI] Lưu đăng ký push (kết quả `PushSubscription.toJSON()`). / [EN] Saves a push subscription
 *      (`PushSubscription.toJSON()`).
 * @req 4O
 */
export async function savePushAction(subscription: unknown): Promise<{ ok: boolean }> {
  const session = await requireSession();
  try {
    const result = await savePushSubscription(notificationsRuntime(), session, subscription);
    return { ok: result.ok };
  } catch (error) {
    logFailure("save", error);
    return { ok: false };
  }
}

/**
 * [VI] Gỡ đăng ký push của trình duyệt này. / [EN] Removes this browser's push subscription.
 * @req 4O
 */
export async function removePushAction(endpoint: unknown): Promise<{ ok: boolean }> {
  const session = await requireSession();
  if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > 1000)
    return { ok: false };
  try {
    await removePushSubscription(notificationsRuntime(), session, endpoint);
    return { ok: true };
  } catch (error) {
    logFailure("remove", error);
    return { ok: false };
  }
}
