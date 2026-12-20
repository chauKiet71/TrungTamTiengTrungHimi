/**
 * [VI] Truy cập DB của module moderation qua `ModuleDb<"moderation">`: bảng ScanRequest (G5-01). Mọi cập nhật kết quả
 *      là UPDATE có điều kiện `status = PENDING`, nên job chạy trùng (đẩy lại sau khi treo) chỉ ghi kết quả một lần.
 *      Chỉ file service gọi file này.
 * [EN] DB access for the moderation module via `ModuleDb<"moderation">`: the ScanRequest table (G5-01). Every outcome
 *      write is a conditional UPDATE on `status = PENDING`, so a duplicate job (re-pushed after hanging) records its
 *      outcome only once. Only service files call it.
 * @req 6.3.6
 * @see ADR-0002
 */
import type { ScanStatus } from "@ttt/db";
import type { ModuleDb, TxClient } from "../kernel/runtime";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type ModerationDb = ModuleDb<"moderation">;

/**
 * [VI] Tạo yêu cầu quét; đối tượng đã có yêu cầu thì giữ nguyên (sự kiện giao lại không tạo trùng).
 * [EN] Creates a scan request; an existing request for the subject is kept (a redelivered event adds nothing).
 * @req 6.3.6
 */
export async function insertScan(
  db: ModerationDb | TxClient,
  data: {
    subjectType: string;
    subjectId: string;
    fileKey: string;
    contentType: string;
    fileName: string | null;
  },
) {
  const found = await db.scanRequest.findUnique({
    where: { subjectType_subjectId: { subjectType: data.subjectType, subjectId: data.subjectId } },
    select: { id: true },
  });
  if (found) return { id: found.id, created: false };
  const row = await db.scanRequest.create({ data, select: { id: true } });
  return { id: row.id, created: true };
}

/**
 * [VI] Các yêu cầu cần đẩy vào hàng đợi: chưa đẩy, hoặc đã đẩy trước `staleBefore` mà vẫn chưa có kết quả.
 * [EN] Requests to push onto the queue: never pushed, or pushed before `staleBefore` and still without an outcome.
 * @req 6.3.6
 */
export function pendingToQueue(db: ModerationDb | TxClient, staleBefore: Date, limit: number) {
  return db.scanRequest.findMany({
    where: {
      status: "PENDING",
      OR: [{ queuedAt: null }, { queuedAt: { lt: staleBefore } }],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
    select: { id: true, queuedAt: true },
  });
}

/**
 * [VI] Đánh dấu đã đẩy, chỉ khi `queuedAt` chưa đổi kể từ lúc đọc (hai worker cùng hỏi thì một người thắng).
 * [EN] Marks a request pushed, only if `queuedAt` is unchanged since it was read (two pollers: one wins).
 * @req 6.3.6
 */
export async function markQueued(
  db: ModerationDb | TxClient,
  id: string,
  seen: Date | null,
  at: Date,
): Promise<boolean> {
  const { count } = await db.scanRequest.updateMany({
    where: { id, status: "PENDING", queuedAt: seen },
    data: { queuedAt: at },
  });
  return count === 1;
}

/**
 * [VI] Một yêu cầu quét. / [EN] One scan request.
 * @req 6.3.6
 */
export function findScan(db: ModerationDb | TxClient, id: string) {
  return db.scanRequest.findUnique({
    where: { id },
    select: {
      id: true,
      subjectType: true,
      subjectId: true,
      fileKey: true,
      contentType: true,
      fileName: true,
      status: true,
      findings: true,
      attempts: true,
      createdAt: true,
      scannedAt: true,
    },
  });
}

/**
 * [VI] Ghi kết quả, chỉ khi yêu cầu còn PENDING. Trả về số dòng đổi (0 hoặc 1).
 * [EN] Records the outcome, only while the request is still PENDING. Returns the changed row count (0 or 1).
 * @req 6.3.6
 */
export async function finishScan(
  db: ModerationDb | TxClient,
  id: string,
  data: {
    status: Exclude<ScanStatus, "PENDING">;
    findings: string[];
    attempts: number;
    durationMs: number | null;
    scannedAt: Date;
  },
): Promise<number> {
  const { count } = await db.scanRequest.updateMany({ where: { id, status: "PENDING" }, data });
  return count;
}

/**
 * [VI] Số yêu cầu còn chờ quét và lần chờ lâu nhất, cho ô "Tình trạng hệ thống".
 * [EN] Requests still waiting and the oldest wait, for the system health tile.
 * @req 6.3.6, 9.1
 */
export async function pendingStats(db: ModerationDb | TxClient) {
  const [count, oldest] = await Promise.all([
    db.scanRequest.count({ where: { status: "PENDING" } }),
    db.scanRequest.findFirst({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    }),
  ]);
  return { count, oldestAt: oldest?.createdAt ?? null };
}
