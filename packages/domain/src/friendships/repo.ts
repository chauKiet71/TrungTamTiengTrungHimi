/**
 * [VI] Truy vấn của module friendships (G3-05). Chỉ service và test gọi file này.
 * [EN] Queries of the friendships module (G3-05). Only the service and tests call this file.
 * @req 4N, 5
 */
import type { ModuleDb } from "../kernel/runtime";

export type FriendshipsDb = ModuleDb<"friendships">;

/** [VI] Cài đặt (dòng 1). / [EN] Settings (row 1). */
export function findSettings(db: FriendshipsDb) {
  return db.friendshipSettings.findUnique({ where: { id: 1 } });
}

/** [VI] Lưu ngưỡng tuổi. / [EN] Saves the age threshold. */
export function saveSettings(db: FriendshipsDb, threshold: number, updatedById: string) {
  return db.friendshipSettings.upsert({
    where: { id: 1 },
    create: { id: 1, minorAgeThreshold: threshold, updatedById },
    update: { minorAgeThreshold: threshold, updatedById },
  });
}

const FRIENDSHIP_SELECT = {
  id: true,
  userLowId: true,
  userHighId: true,
  createdAt: true,
  endedAt: true,
  endReason: true,
} as const;

/** [VI] Quan hệ đang có của một cặp đã sắp thứ tự. / [EN] The live friendship of an ordered pair. */
export function findLiveFriendship(db: FriendshipsDb, low: string, high: string) {
  return db.friendship.findFirst({
    where: { userLowId: low, userHighId: high, endedAt: null },
    select: FRIENDSHIP_SELECT,
  });
}

/** [VI] Quan hệ gần nhất (kể cả đã kết thúc) của một cặp. / [EN] The latest friendship (even ended) of a pair. */
export function findLatestFriendship(db: FriendshipsDb, low: string, high: string) {
  return db.friendship.findFirst({
    where: { userLowId: low, userHighId: high },
    orderBy: { createdAt: "desc" },
    select: FRIENDSHIP_SELECT,
  });
}

/** [VI] Một quan hệ theo id. / [EN] One friendship by id. */
export function findFriendship(db: FriendshipsDb, id: string) {
  return db.friendship.findUnique({ where: { id }, select: FRIENDSHIP_SELECT });
}

/** [VI] Các quan hệ đang có của một người. / [EN] A person's live friendships. */
export function liveFriendshipsOf(db: FriendshipsDb, userId: string) {
  return db.friendship.findMany({
    where: { endedAt: null, OR: [{ userLowId: userId }, { userHighId: userId }] },
    orderBy: { createdAt: "desc" },
    select: FRIENDSHIP_SELECT,
  });
}

/** [VI] Các quan hệ đang có (trang Chủ TT), mới nhất trước. / [EN] Live friendships (owner page), newest first. */
export function listLiveFriendships(
  db: FriendshipsDb,
  filter: { userIds: readonly string[] | null; take: number; skip: number },
) {
  const where = {
    endedAt: null,
    ...(filter.userIds
      ? {
          OR: [
            { userLowId: { in: [...filter.userIds] } },
            { userHighId: { in: [...filter.userIds] } },
          ],
        }
      : {}),
  };
  return Promise.all([
    db.friendship.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: filter.take,
      skip: filter.skip,
      select: FRIENDSHIP_SELECT,
    }),
    db.friendship.count({ where }),
  ]);
}

/** [VI] Tạo quan hệ. / [EN] Creates a friendship. */
export function insertFriendship(db: FriendshipsDb, low: string, high: string, at: Date) {
  return db.friendship.create({
    data: { userLowId: low, userHighId: high, createdAt: at },
    select: { id: true },
  });
}

/** [VI] Kết thúc quan hệ nếu còn đang có; trả số dòng đổi. / [EN] Ends a live friendship; returns rows changed. */
export async function endFriendship(
  db: FriendshipsDb,
  id: string,
  end: { at: Date; byId: string; reason: "UNFRIENDED" | "BLOCKED" | "REVOKED" },
): Promise<number> {
  const result = await db.friendship.updateMany({
    where: { id, endedAt: null },
    data: { endedAt: end.at, endedById: end.byId, endReason: end.reason },
  });
  return result.count;
}

const REQUEST_SELECT = {
  id: true,
  fromUserId: true,
  toUserId: true,
  status: true,
  createdAt: true,
} as const;

/** [VI] Một lời mời theo id. / [EN] One request by id. */
export function findRequest(db: FriendshipsDb, id: string) {
  return db.friendRequest.findUnique({ where: { id }, select: REQUEST_SELECT });
}

/** [VI] Lời mời đang chờ giữa hai người (chiều nào cũng được). / [EN] A pending request between two people. */
export function findPendingBetween(db: FriendshipsDb, a: string, b: string) {
  return db.friendRequest.findFirst({
    where: {
      status: "PENDING",
      OR: [
        { fromUserId: a, toUserId: b },
        { fromUserId: b, toUserId: a },
      ],
    },
    select: REQUEST_SELECT,
  });
}

/** [VI] Lời mời đang chờ gửi tới một người. / [EN] Pending requests sent to a person. */
export function incomingPending(db: FriendshipsDb, userId: string) {
  return db.friendRequest.findMany({
    where: { toUserId: userId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: REQUEST_SELECT,
  });
}

/** [VI] Lời mời đang chờ một người đã gửi. / [EN] Pending requests a person sent. */
export function outgoingPending(db: FriendshipsDb, userId: string) {
  return db.friendRequest.findMany({
    where: { fromUserId: userId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: REQUEST_SELECT,
  });
}

/** [VI] Tạo lời mời. / [EN] Creates a request. */
export function insertRequest(db: FriendshipsDb, fromUserId: string, toUserId: string, at: Date) {
  return db.friendRequest.create({
    data: { fromUserId, toUserId, createdAt: at },
    select: { id: true },
  });
}

/** [VI] Trả lời một lời mời còn chờ; trả số dòng đổi. / [EN] Answers a still-pending request; returns rows changed. */
export async function closeRequest(
  db: FriendshipsDb,
  id: string,
  status: "ACCEPTED" | "DECLINED" | "CANCELLED",
  at: Date,
): Promise<number> {
  const result = await db.friendRequest.updateMany({
    where: { id, status: "PENDING" },
    data: { status, respondedAt: at },
  });
  return result.count;
}

/** [VI] Hủy mọi lời mời đang chờ giữa hai người. / [EN] Cancels every pending request between two people. */
export async function cancelPendingBetween(
  db: FriendshipsDb,
  a: string,
  b: string,
  at: Date,
): Promise<number> {
  const result = await db.friendRequest.updateMany({
    where: {
      status: "PENDING",
      OR: [
        { fromUserId: a, toUserId: b },
        { fromUserId: b, toUserId: a },
      ],
    },
    data: { status: "CANCELLED", respondedAt: at },
  });
  return result.count;
}

/** [VI] Có chặn giữa hai người (chiều nào cũng được). / [EN] Whether a block exists either way. */
export async function blockExists(db: FriendshipsDb, a: string, b: string): Promise<boolean> {
  const row = await db.userBlock.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
    select: { id: true },
  });
  return row !== null;
}

/** [VI] Người mà một người đã chặn. / [EN] People a person blocked. */
export function blocksBy(db: FriendshipsDb, blockerId: string) {
  return db.userBlock.findMany({
    where: { blockerId },
    orderBy: { createdAt: "desc" },
    select: { blockedId: true, createdAt: true },
  });
}

/** [VI] Người đã chặn một người. / [EN] People who blocked a person. */
export function blockersOf(db: FriendshipsDb, blockedId: string) {
  return db.userBlock.findMany({ where: { blockedId }, select: { blockerId: true } });
}

/** [VI] Chặn (bỏ qua nếu đã chặn). / [EN] Blocks (no-op when already blocked). */
export function insertBlock(db: FriendshipsDb, blockerId: string, blockedId: string, at: Date) {
  return db.userBlock.upsert({
    where: { blockerId_blockedId: { blockerId, blockedId } },
    create: { blockerId, blockedId, createdAt: at },
    update: {},
    select: { id: true },
  });
}

/** [VI] Bỏ chặn; trả số dòng xóa. / [EN] Unblocks; returns rows deleted. */
export async function deleteBlock(
  db: FriendshipsDb,
  blockerId: string,
  blockedId: string,
): Promise<number> {
  const result = await db.userBlock.deleteMany({ where: { blockerId, blockedId } });
  return result.count;
}
