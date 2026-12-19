/**
 * [VI] API công khai của module notifications (ADR-0002, G2-13): thông báo trong tài khoản (chuông, danh sách, đã
 *      đọc, dòng nhắc trang chủ) và `notify()` để module khác gửi. `notificationsRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the notifications module (ADR-0002, G2-13): in-app notifications (bell, list, read state, home
 *      reminder line) and `notify()` for other modules. `notificationsRuntime()` wires the DB for apps.
 * @req I.4, 3K
 * @see ADR-0002
 */
import { getDb } from "../kernel/runtime";
import type { NotificationsDeps } from "./service";

export {
  NOTIFICATIONS_CONSUMERS,
  holidayAddedConsumer,
  notifyClassConsumer,
  notifyOwnersConsumer,
  photoReviewedConsumer,
} from "./consumers";
export {
  NOTIFICATION_KINDS,
  NOTIFICATION_LIMITS,
  clipText,
  isInAppHref,
  type NotificationInput,
  type NotificationKindId,
} from "./rules";
export {
  NOTIFICATION_CHANNELS,
  homeNotices,
  inAppChannel,
  markAllNotificationsRead,
  myNotifications,
  notify,
  openNotification,
  sentNotifications,
  unreadNotificationCount,
  type MyNotificationsView,
  type NotificationChannel,
  type NotificationView,
  type NotificationsDeps,
  type OpenNotificationResult,
  type SentNotification,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3K
 */
export function notificationsRuntime(): NotificationsDeps {
  return { db: getDb(), now: () => new Date() };
}
