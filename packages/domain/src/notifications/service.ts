/**
 * [VI] Thông báo trong tài khoản, bản tối thiểu (I.4, 3K, G2-13):
 *      - `notify(tx, …)`: module khác (tuition nhắc học phí G2-14, consumer sự kiện) gửi thông báo trong transaction
 *        của mình. Kênh là adapter: kênh trong app (lưu dòng `Notification`) và kênh push (G4-06, xếp hàng gửi cho
 *        người đã bật push). Kênh chỉ ghi trong transaction, không gọi dịch vụ ngoài.
 *      - Người dùng chỉ đọc và đánh dấu thông báo của chính mình; mã của người khác coi như không có.
 * [EN] Minimal in-app notifications (I.4, 3K, G2-13):
 *      - `notify(tx, …)`: other modules (tuition reminders in G2-14, event consumers) notify inside their own
 *        transaction. Channels are adapters: the in-app channel (a `Notification` row) and push (G4-06, queues a
 *        delivery for people who turned push on). Channels only write inside the transaction, never call out.
 *      - Users only read and mark their own notifications; anyone else's id looks missing.
 * @req I.4, 3K, 9
 * @see ADR-0002
 */
import type { SessionView } from "../accounts";
import type { DbClient, TxClient } from "../kernel/runtime";
import { pushChannel } from "./push-service";
import * as repo from "./repo";
import {
  cursorOf,
  NOTIFICATION_LIMITS,
  parseCursor,
  prepareNotifications,
  type NotificationInput,
  type NotificationKindId,
  type PreparedNotification,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface NotificationsDeps {
  db: DbClient;
  now: () => Date;
}

/**
 * [VI] Một kênh gửi thông báo. Ghi trong transaction của nơi gọi, trả số dòng đã ghi. Kênh push (G4-06) ghi hàng đợi
 *      gửi để worker đẩy sau khi commit, không gọi ra ngoài ở đây.
 * [EN] One delivery channel. Writes inside the caller's transaction and returns the rows written. The push channel
 *      (G4-06) queues deliveries for the worker to send after commit, never calling out from here.
 */
export interface NotificationChannel {
  readonly name: string;
  record(db: DbClient | TxClient, rows: readonly PreparedNotification[]): Promise<number>;
}

/** [VI] Kênh trong app: lưu dòng thông báo. / [EN] The in-app channel: stores notification rows. */
export const inAppChannel: NotificationChannel = {
  name: "inApp",
  record: (db, rows) => repo.insertNotifications(db, rows),
};

/** [VI] Các kênh đang bật; kênh đầu luôn là trong app. / [EN] Live channels; the first is always in-app. */
export const NOTIFICATION_CHANNELS: readonly NotificationChannel[] = [inAppChannel, pushChannel];

/**
 * [VI] Gửi thông báo tới một hoặc nhiều người qua mọi kênh đang bật. Trả số thông báo trong app thực sự được tạo (trùng
 *      khóa chống trùng thì 0), để nơi gọi biết đã nhắc hay chưa.
 * [EN] Notifies one or more people on every live channel. Returns how many in-app notifications were actually created
 *      (0 on a duplicate key), so callers know whether they reminded anyone.
 * @req I.4, 3K
 */
export async function notify(db: DbClient | TxClient, input: NotificationInput): Promise<number> {
  const rows = prepareNotifications(input);
  if (rows.length === 0) return 0;
  let created = 0;
  for (const [index, channel] of NOTIFICATION_CHANNELS.entries()) {
    const written = await channel.record(db, rows);
    if (index === 0) created = written;
  }
  return created;
}

/** [VI] Một thông báo để hiển thị. / [EN] One notification for display. */
export interface NotificationView {
  id: string;
  kind: NotificationKindId;
  title: string;
  body: string;
  href: string | null;
  createdAt: Date;
  read: boolean;
}

const toView = (row: repo.NotificationRow): NotificationView => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  body: row.body,
  href: row.href,
  createdAt: row.createdAt,
  read: row.readAt !== null,
});

/** [VI] Một trang thông báo của tôi. / [EN] One page of my notifications. */
export interface MyNotificationsView {
  items: NotificationView[];
  unread: number;
  /** [VI] Con trỏ trang cũ hơn; null khi hết. / [EN] Cursor for older items; null at the end. */
  older: string | null;
}

/**
 * [VI] Thông báo của người đang đăng nhập, mới trước, 30 dòng/trang. / [EN] The signed-in user's notifications, newest
 *      first, 30 per page.
 * @req 3K, I.4
 */
export async function myNotifications(
  deps: NotificationsDeps,
  session: SessionView,
  options: { older?: string | null } = {},
): Promise<MyNotificationsView> {
  const userId = session.user.id;
  const take = NOTIFICATION_LIMITS.page;
  const [rows, unread] = await Promise.all([
    repo.listNotifications(deps.db, userId, take + 1, parseCursor(options.older)),
    repo.countUnread(deps.db, userId),
  ]);
  const page = rows.slice(0, take);
  const last = page.at(-1);
  return {
    items: page.map(toView),
    unread,
    older: rows.length > take && last ? cursorOf(last) : null,
  };
}

/** [VI] Một thông báo đã gửi, nhìn từ phía quản trị. / [EN] One sent notification, seen by admins. */
export interface SentNotification {
  id: string;
  userId: string;
  kind: NotificationKindId;
  title: string;
  dedupeKey: string | null;
  createdAt: Date;
  read: boolean;
}

/**
 * [VI] Thông báo đã gửi theo loại (cho lịch sử nhắc học phí G2-18), 30 dòng/trang. Hàm nhận db: bên gọi tự kiểm
 *      quyền.
 * [EN] Sent notifications by kind (for the G2-18 reminder history), 30 per page. Takes the db: the caller checks
 *      permissions.
 * @req I.2, I.4
 */
export async function sentNotifications(
  db: DbClient | TxClient,
  input: { kinds: readonly NotificationKindId[]; older?: string | null },
): Promise<{ items: SentNotification[]; older: string | null }> {
  const take = NOTIFICATION_LIMITS.page;
  const rows = await repo.listByKinds(db, input.kinds, take + 1, parseCursor(input.older));
  const page = rows.slice(0, take);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      userId: row.userId,
      kind: row.kind,
      title: row.title,
      dedupeKey: row.dedupeKey,
      createdAt: row.createdAt,
      read: row.readAt !== null,
    })),
    older: rows.length > take && last ? cursorOf(last) : null,
  };
}

/**
 * [VI] Số thông báo chưa đọc (chuông trên thanh trên). / [EN] Unread count (the top-bar bell).
 * @req 3K
 */
export function unreadNotificationCount(
  deps: NotificationsDeps,
  session: SessionView,
): Promise<number> {
  return repo.countUnread(deps.db, session.user.id);
}

/**
 * [VI] Dòng nhắc trên trang chủ: số chưa đọc và tối đa 3 thông báo chưa đọc mới nhất.
 * [EN] The home-page reminder line: unread count and up to 3 newest unread notifications.
 * @req I.4, 3K
 */
export async function homeNotices(
  deps: NotificationsDeps,
  session: SessionView,
): Promise<{ unread: number; latest: NotificationView[] }> {
  const userId = session.user.id;
  const [unread, rows] = await Promise.all([
    repo.countUnread(deps.db, userId),
    repo.latestUnread(deps.db, userId, NOTIFICATION_LIMITS.home),
  ]);
  return { unread, latest: rows.map(toView) };
}

/** [VI] Kết quả mở một thông báo. / [EN] Outcome of opening a notification. */
export type OpenNotificationResult =
  { ok: true; href: string | null } | { ok: false; reason: "not_found" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [VI] Mở một thông báo của mình: đánh dấu đã đọc, trả đường dẫn để chuyển tới. Thông báo của người khác hoặc mã sai
 *      thì "not_found" (không lộ là có tồn tại).
 * [EN] Opens one of my notifications: marks it read and returns the link to follow. Someone else's notification or a
 *      bad id gives "not_found" (never revealing that it exists).
 * @req 3K, 9
 */
export async function openNotification(
  deps: NotificationsDeps,
  session: SessionView,
  id: string,
): Promise<OpenNotificationResult> {
  if (!UUID_RE.test(id)) return { ok: false, reason: "not_found" };
  const row = await repo.findOwnNotification(deps.db, session.user.id, id);
  if (!row) return { ok: false, reason: "not_found" };
  await repo.markRead(deps.db, session.user.id, id, deps.now());
  return { ok: true, href: row.href };
}

/**
 * [VI] Đánh dấu đã đọc mọi thông báo của mình; trả số dòng đã đổi.
 * [EN] Marks all my notifications read; returns how many changed.
 * @req 3K
 */
export function markAllNotificationsRead(
  deps: NotificationsDeps,
  session: SessionView,
): Promise<number> {
  return repo.markAllRead(deps.db, session.user.id, deps.now());
}
