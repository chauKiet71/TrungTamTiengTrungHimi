/**
 * [VI] Truy vấn của moderation (G3-12): chỉ chạm bảng ChatViolation và ChatSuspension.
 * [EN] Moderation queries (G3-12): touch only ChatViolation and ChatSuspension.
 * @req 6.5
 */
import type { ModuleDb } from "../kernel/runtime";

/** [VI] DB thu hẹp cho moderation. / [EN] DB narrowed to moderation. */
export type ModerationDb = ModuleDb<"moderation">;

/** [VI] Ghi một vi phạm; đã có (cùng tin) thì bỏ qua. Trả số dòng thêm. / [EN] Records a violation once per message. */
export async function insertViolation(
  db: ModerationDb,
  data: { userId: string; messageId: string; occurredAt: Date },
): Promise<number> {
  const result = await db.chatViolation.createMany({ data: [data], skipDuplicates: true });
  return result.count;
}

/** [VI] Số vi phạm của một người từ mốc `since`. / [EN] A person's violations since `since`. */
export function countViolationsSince(db: ModerationDb, userId: string, since: Date) {
  return db.chatViolation.count({ where: { userId, occurredAt: { gte: since } } });
}

/** [VI] Đã báo Chủ TT cho người này từ mốc `since` chưa. / [EN] Whether an alert was sent since `since`. */
export async function alertedSince(
  db: ModerationDb,
  userId: string,
  since: Date,
): Promise<boolean> {
  const row = await db.chatViolation.findFirst({
    where: { userId, alertedAt: { gte: since } },
    select: { id: true },
  });
  return row !== null;
}

/** [VI] Đánh dấu vi phạm đã kích hoạt cảnh báo. / [EN] Marks the violation that triggered the alert. */
export function markAlerted(db: ModerationDb, messageId: string, at: Date) {
  return db.chatViolation.updateMany({ where: { messageId }, data: { alertedAt: at } });
}

/** [VI] Số vi phạm từ mốc `since` của nhiều người. / [EN] Violations since `since` for several people. */
export async function violationCounts(
  db: ModerationDb,
  userIds: readonly string[],
  since: Date,
): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await db.chatViolation.groupBy({
    by: ["userId"],
    where: { userId: { in: [...userIds] }, occurredAt: { gte: since } },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.userId, row._count._all]));
}

const SUSPENSION_SELECT = {
  id: true,
  userId: true,
  startsAt: true,
  endsAt: true,
  reason: true,
  createdById: true,
  liftedAt: true,
} as const;

/** [VI] Lần khóa chưa mở của một người. / [EN] A person's unlifted suspension. */
export function findOpenSuspension(db: ModerationDb, userId: string) {
  return db.chatSuspension.findFirst({
    where: { userId, liftedAt: null },
    select: SUSPENSION_SELECT,
  });
}

/** [VI] Các lần khóa chưa mở của nhiều người. / [EN] Unlifted suspensions of several people. */
export function openSuspensions(db: ModerationDb, userIds: readonly string[]) {
  if (userIds.length === 0) return Promise.resolve([]);
  return db.chatSuspension.findMany({
    where: { userId: { in: [...userIds] }, liftedAt: null },
    select: SUSPENSION_SELECT,
  });
}

/** [VI] Tạo một lần khóa. / [EN] Creates a suspension. */
export function insertSuspension(
  db: ModerationDb,
  data: {
    userId: string;
    startsAt: Date;
    endsAt: Date | null;
    reason: string;
    createdById: string;
  },
) {
  return db.chatSuspension.create({ data, select: { id: true } });
}

/** [VI] Mở một lần khóa chưa mở; trả số dòng đổi. / [EN] Lifts an unlifted suspension; rows changed. */
export async function liftSuspension(
  db: ModerationDb,
  id: string,
  data: { at: Date; byId: string },
): Promise<number> {
  const result = await db.chatSuspension.updateMany({
    where: { id, liftedAt: null },
    data: { liftedAt: data.at, liftedById: data.byId },
  });
  return result.count;
}
