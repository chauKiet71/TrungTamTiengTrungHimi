/**
 * [VI] API công khai của module notifications (ADR-0002, G2-13): thông báo trong tài khoản (chuông, danh sách, đã
 *      đọc, dòng nhắc trang chủ), `notify()` để module khác gửi, thông báo đẩy Web Push (G4-06). `notificationsRuntime()`
 *      nối sẵn DB cho app, `pushRuntime()` nối khóa VAPID cho worker.
 * [EN] Public API of the notifications module (ADR-0002, G2-13): in-app notifications (bell, list, read state, home
 *      reminder line), `notify()` for other modules, and Web Push (G4-06). `notificationsRuntime()` wires the DB for
 *      apps, `pushRuntime()` wires the VAPID keys for the worker.
 * @req I.4, 3K
 * @see ADR-0002
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { BroadcastDeps } from "./broadcast-service";
import { createWebPushSender } from "./push";
import type { PushDeps } from "./push-service";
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
  BROADCAST_LIMITS,
  BROADCAST_SCOPES,
  parseBroadcast,
  type BroadcastDraft,
  type BroadcastErrors,
  type BroadcastInput,
  type BroadcastScopeId,
} from "./broadcast-rules";
export {
  broadcastOptions,
  searchBroadcastPeople,
  sendBroadcast,
  sentBroadcasts,
  type BroadcastDeps,
  type BroadcastFailureReason,
  type BroadcastHistory,
  type BroadcastOptions,
  type BroadcastResult,
  type BroadcastView,
} from "./broadcast-service";
export {
  createMemoryPushSender,
  createWebPushSender,
  type MemoryPushSender,
  type PushOutcome,
  type PushSender,
  type VapidConfig,
} from "./push";
export {
  PUSH_LIMITS,
  PUSH_LINE,
  parsePushSubscription,
  pushPayload,
  type PushKeys,
  type PushPayload,
} from "./push-rules";
export {
  pushChannel,
  queueChatPush,
  removePushSubscription,
  savePushSubscription,
  sendPendingPushes,
  type ChatPushInput,
  type PushDeps,
  type PushRunResult,
  type PushSubscribeDeps,
} from "./push-service";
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

/**
 * [VI] Phụ thuộc thật cho trang admin gửi thông báo. / [EN] Real dependencies for the admin broadcast page.
 * @req 3K
 */
export function broadcastRuntime(): BroadcastDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}

/**
 * [VI] Khóa VAPID công khai cho trình duyệt đăng ký push; chưa cấu hình thì null (trang ẩn nút bật push).
 * [EN] The public VAPID key browsers subscribe with; null when not configured (the page hides the push switch).
 * @req 4O
 */
export function pushPublicKey(): string | null {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT ? VAPID_PUBLIC_KEY : null;
}

let pushDeps: PushDeps | null | undefined;

/**
 * [VI] Phụ thuộc thật của tác vụ gửi push; thiếu VAPID_* thì null (worker bỏ qua, không lỗi).
 * [EN] Real dependencies of the push job; null without VAPID_* (the worker skips, no error).
 * @req 4O
 */
export function pushRuntime(): PushDeps | null {
  if (pushDeps !== undefined) return pushDeps;
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  pushDeps =
    VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
      ? {
          db: getDb(),
          now: () => new Date(),
          sender: createWebPushSender({
            publicKey: VAPID_PUBLIC_KEY,
            privateKey: VAPID_PRIVATE_KEY,
            subject: VAPID_SUBJECT,
          }),
        }
      : null;
  return pushDeps;
}
