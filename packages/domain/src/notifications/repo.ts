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
