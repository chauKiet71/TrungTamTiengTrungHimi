/**
 * [VI] Truy cập DB của module notifications qua `ModuleDb<"notifications">`: thêm (bỏ qua trùng khóa), liệt kê theo
 *      trang, đếm chưa đọc, đánh dấu đã đọc. Mọi truy vấn đọc/sửa đều lọc theo `userId` của người xem.
 * [EN] DB access for the notifications module via `ModuleDb<"notifications">`: insert (skipping duplicate keys), page
 *      through, count unread, mark read. Every read/update filters by the viewer's `userId`.
 * @req I.4, 3K
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type { PreparedNotification } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type NotificationsDb = ModuleDb<"notifications">;

const SELECT = {
  id: true,
  kind: true,
  title: true,
  body: true,
  href: true,
  createdAt: true,
  readAt: true,
} as const;

/** [VI] Thêm nhiều thông báo, bỏ qua dòng trùng (người nhận, khóa). / [EN] Inserts rows, skipping (user, key) dupes. */
export async function insertNotifications(
  db: NotificationsDb,
  rows: readonly PreparedNotification[],
): Promise<number> {
  if (rows.length === 0) return 0;
  return (await db.notification.createMany({ data: [...rows], skipDuplicates: true })).count;
}

/** [VI] Một trang thông báo của người dùng, mới trước. / [EN] One page of a user's notifications, newest first. */
export function listNotifications(
  db: NotificationsDb,
  userId: string,
  take: number,
  before: { createdAt: Date; id: string } | null,
) {
  return db.notification.findMany({
    where: {
      userId,
      ...(before
        ? {
            OR: [
              { createdAt: { lt: before.createdAt } },
              { createdAt: before.createdAt, id: { lt: before.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: SELECT,
  });
}

/** [VI] Một dòng thông báo. / [EN] One notification row. */
export type NotificationRow = Awaited<ReturnType<typeof listNotifications>>[number];

/** [VI] Thông báo chưa đọc mới nhất. / [EN] Newest unread notifications. */
export function latestUnread(db: NotificationsDb, userId: string, take: number) {
  return db.notification.findMany({
    where: { userId, readAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: SELECT,
  });
}

/** [VI] Số thông báo chưa đọc. / [EN] Unread count. */
export function countUnread(db: NotificationsDb, userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

/** [VI] Một thông báo của đúng người dùng này. / [EN] One notification owned by this user. */
export function findOwnNotification(db: NotificationsDb, userId: string, id: string) {
  return db.notification.findFirst({ where: { id, userId }, select: { id: true, href: true } });
}

/** [VI] Đánh dấu đã đọc một thông báo. / [EN] Marks one notification read. */
export async function markRead(
  db: NotificationsDb,
  userId: string,
  id: string,
  at: Date,
): Promise<number> {
  return (
    await db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: at } })
  ).count;
}

/** [VI] Đánh dấu đã đọc tất cả. / [EN] Marks everything read. */
export async function markAllRead(db: NotificationsDb, userId: string, at: Date): Promise<number> {
  return (
    await db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: at } })
  ).count;
}

/**
 * [VI] Thông báo theo loại của mọi người (lịch sử nhắc học phí G2-18), mới trước.
 * [EN] Notifications of some kinds across all users (tuition reminder history, G2-18), newest first.
 */
export function listByKinds(
  db: NotificationsDb,
  kinds: readonly PreparedNotification["kind"][],
  take: number,
  before: { createdAt: Date; id: string } | null,
) {
  return db.notification.findMany({
    where: {
      kind: { in: [...kinds] },
      ...(before
        ? {
            OR: [
              { createdAt: { lt: before.createdAt } },
              { createdAt: before.createdAt, id: { lt: before.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: {
      id: true,
      userId: true,
      kind: true,
      title: true,
      dedupeKey: true,
      createdAt: true,
      readAt: true,
    },
  });
}

// ───────────── Push (G4-06) ─────────────

/** [VI] Những người trong danh sách đã bật push ở ít nhất một trình duyệt. / [EN] Who among them has push on. */
export async function subscribedUserIds(
  db: NotificationsDb,
  userIds: readonly string[],
): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await db.pushSubscription.findMany({
    where: { userId: { in: [...userIds] } },
    select: { userId: true },
    distinct: ["userId"],
  });
  return rows.map((row) => row.userId);
}

/** [VI] Một dòng hàng đợi push. / [EN] One push queue row. */
export interface PushDeliveryData {
  userId: string;
  kind: PreparedNotification["kind"];
  href: string | null;
  dedupeKey: string | null;
  conversationId?: string | null;
  senderName?: string | null;
}

/** [VI] Thêm vào hàng đợi push, bỏ qua trùng (người nhận, khóa). / [EN] Queues pushes, skipping (user, key) dupes. */
export async function insertDeliveries(
  db: NotificationsDb,
  rows: readonly PushDeliveryData[],
): Promise<number> {
  if (rows.length === 0) return 0;
  return (await db.pushDelivery.createMany({ data: [...rows], skipDuplicates: true })).count;
}

/**
 * [VI] Lưu đăng ký push; địa chỉ đã có thì gán lại cho người đang đăng nhập (máy dùng chung đổi tài khoản).
 * [EN] Saves a subscription; a known endpoint is reassigned to the signed-in user (a shared device switching account).
 */
export function upsertSubscription(
  db: NotificationsDb,
  data: { userId: string; endpoint: string; p256dh: string; auth: string },
) {
  return db.pushSubscription.upsert({
    where: { endpoint: data.endpoint },
    create: data,
    update: { userId: data.userId, p256dh: data.p256dh, auth: data.auth, failures: 0 },
    select: { id: true },
  });
}

/** [VI] Gỡ đăng ký push của chính mình. / [EN] Removes one's own subscription. */
export async function deleteSubscription(db: NotificationsDb, userId: string, endpoint: string) {
  return (await db.pushSubscription.deleteMany({ where: { userId, endpoint } })).count;
}

/** [VI] Push chưa gửi, cũ trước. / [EN] Unsent pushes, oldest first. */
export function pendingDeliveries(db: NotificationsDb, take: number, maxAttempts: number) {
  return db.pushDelivery.findMany({
    where: { sentAt: null, attempts: { lt: maxAttempts } },
    orderBy: { createdAt: "asc" },
    take,
    select: {
      id: true,
      userId: true,
      kind: true,
      href: true,
      attempts: true,
      conversationId: true,
      senderName: true,
      createdAt: true,
    },
  });
}

/** [VI] Các trình duyệt đã bật push của một người. / [EN] A user's push-enabled browsers. */
export function subscriptionsOf(db: NotificationsDb, userId: string) {
  return db.pushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true, failures: true },
  });
}

/** [VI] Đánh dấu một push đã xong (gửi được hoặc bỏ). / [EN] Marks one push done (sent or given up). */
export function finishDelivery(db: NotificationsDb, id: string, at: Date) {
  return db.pushDelivery.update({ where: { id }, data: { sentAt: at }, select: { id: true } });
}

/** [VI] Cộng một lần thử gửi. / [EN] Counts one more try. */
export function retryDelivery(db: NotificationsDb, id: string) {
  return db.pushDelivery.update({
    where: { id },
    data: { attempts: { increment: 1 } },
    select: { attempts: true },
  });
}

/** [VI] Một trình duyệt nhận push thành công. / [EN] A browser accepted a push. */
export function subscriptionSucceeded(db: NotificationsDb, id: string, at: Date) {
  return db.pushSubscription.update({
    where: { id },
    data: { lastSuccessAt: at, failures: 0 },
    select: { id: true },
  });
}

/** [VI] Một trình duyệt gửi lỗi. / [EN] A browser failed to accept a push. */
export function subscriptionFailed(db: NotificationsDb, id: string) {
  return db.pushSubscription.update({
    where: { id },
    data: { failures: { increment: 1 } },
    select: { failures: true },
  });
}

/** [VI] Bỏ một trình duyệt (hết hạn, lỗi quá nhiều). / [EN] Drops a browser (expired, too many failures). */
export async function dropSubscription(db: NotificationsDb, id: string) {
  await db.pushSubscription.deleteMany({ where: { id } });
}

/**
 * [VI] Dọn hàng đợi đã gửi: không có khóa thì sau 7 ngày, có khóa thì sau 400 ngày.
 * [EN] Purges sent rows: unkeyed after 7 days, keyed after 400 days.
 */
export async function purgeDeliveries(db: NotificationsDb, unkeyedBefore: Date, keyedBefore: Date) {
  return (
    await db.pushDelivery.deleteMany({
      where: {
        OR: [{ sentAt: { lt: unkeyedBefore }, dedupeKey: null }, { sentAt: { lt: keyedBefore } }],
      },
    })
  ).count;
}

// ───────────── Admin gửi thông báo / admin broadcasts (G6-05) ─────────────

/** [VI] Dữ liệu một lần gửi. / [EN] One broadcast's data. */
export interface BroadcastData {
  id: string;
  scope: "CENTER" | "CLASS" | "PERSON";
  classId: string | null;
  targetUserId: string | null;
  title: string;
  body: string;
  recipients: number;
  sentById: string;
  sentAt: Date;
}

/** [VI] Lưu một lần gửi; trùng mã thì DB báo lỗi khóa. / [EN] Stores a broadcast; a repeated id is a key violation. */
export function insertBroadcast(db: NotificationsDb, data: BroadcastData) {
  return db.broadcast.create({ data, select: { id: true } });
}

/** [VI] Một lần gửi theo mã. / [EN] One broadcast by id. */
export function findBroadcast(db: NotificationsDb, id: string) {
  return db.broadcast.findUnique({
    where: { id },
    select: {
      id: true,
      sentById: true,
      recipients: true,
      scope: true,
      classId: true,
      targetUserId: true,
      title: true,
      body: true,
    },
  });
}

/** [VI] Các lần gửi, mới trước. / [EN] Broadcasts, newest first. */
export function listBroadcasts(
  db: NotificationsDb,
  take: number,
  before: { createdAt: Date; id: string } | null,
) {
  return db.broadcast.findMany({
    where: before
      ? {
          OR: [
            { sentAt: { lt: before.createdAt } },
            { sentAt: before.createdAt, id: { lt: before.id } },
          ],
        }
      : {},
    orderBy: [{ sentAt: "desc" }, { id: "desc" }],
    take,
  });
}

/** [VI] Số người đã đọc theo khóa chống trùng. / [EN] Reader counts by dedupe key. */
export async function readCountsByKey(
  db: NotificationsDb,
  keys: readonly string[],
): Promise<Map<string, number>> {
  if (keys.length === 0) return new Map();
  const rows = await db.notification.groupBy({
    by: ["dedupeKey"],
    where: { dedupeKey: { in: [...keys] }, readAt: { not: null } },
    _count: { _all: true },
  });
  return new Map(rows.flatMap((row) => (row.dedupeKey ? [[row.dedupeKey, row._count._all]] : [])));
}
