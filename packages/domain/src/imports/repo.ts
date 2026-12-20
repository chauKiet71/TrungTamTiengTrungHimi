/**
 * [VI] Truy cập DB của module imports qua `ModuleDb<"imports">`: bảng ImportBatch và ImportItem. Chỉ file service gọi.
 *      Đổi trạng thái lô luôn có điều kiện (PREVIEW → COMMITTED, COMMITTED → UNDONE) nên bấm hai lần chỉ một lần ăn.
 * [EN] DB access for the imports module via `ModuleDb<"imports">`: ImportBatch and ImportItem. Only service files call
 *      it. Status changes are conditional (PREVIEW → COMMITTED, COMMITTED → UNDONE), so a double click wins once.
 * @req I.2
 */
import { Prisma, type ModuleDb } from "@ttt/db";
import type { DuplicateModeId, ImportKindId } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type ImportsDb = ModuleDb<"imports">;

const BATCH_SELECT = {
  id: true,
  number: true,
  kind: true,
  status: true,
  duplicateMode: true,
  fileName: true,
  fileKey: true,
  rowCount: true,
  createdCount: true,
  updatedCount: true,
  skippedCount: true,
  createdById: true,
  createdAt: true,
  committedAt: true,
  undoneAt: true,
  undoneById: true,
} as const;

/** [VI] Một lô nhập. / [EN] One import batch. */
export type BatchRow = NonNullable<Awaited<ReturnType<typeof findBatch>>>;

/**
 * [VI] Tạo lô ở trạng thái xem trước. / [EN] Creates a batch in preview state.
 * @req I.2
 */
export function insertBatch(
  db: ImportsDb,
  input: {
    kind: ImportKindId;
    duplicateMode: DuplicateModeId;
    fileName: string;
    fileKey: string;
    rowCount: number;
    createdById: string;
  },
) {
  return db.importBatch.create({ data: input, select: { id: true, number: true } });
}

/**
 * [VI] Một lô theo id. / [EN] One batch by id.
 * @req I.2
 */
export function findBatch(db: ImportsDb, batchId: string) {
  return db.importBatch.findUnique({ where: { id: batchId }, select: BATCH_SELECT });
}

/**
 * [VI] Các lô gần nhất, mới trước. / [EN] The most recent batches, newest first.
 * @req I.2
 */
export function recentBatches(db: ImportsDb, limit: number) {
  return db.importBatch.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: BATCH_SELECT,
  });
}

/**
 * [VI] Chốt lô đã nhập (chỉ khi còn xem trước). Trả số dòng đổi (0 = đã có người nhập trước).
 * [EN] Marks a batch committed (only while in preview). Returns rows changed (0 = someone committed it first).
 * @req I.2
 */
export async function commitBatch(
  db: ImportsDb,
  batchId: string,
  input: { createdCount: number; updatedCount: number; skippedCount: number; at: Date },
): Promise<number> {
  const result = await db.importBatch.updateMany({
    where: { id: batchId, status: "PREVIEW" },
    data: {
      status: "COMMITTED",
      createdCount: input.createdCount,
      updatedCount: input.updatedCount,
      skippedCount: input.skippedCount,
      committedAt: input.at,
    },
  });
  return result.count;
}

/** [VI] Một bản ghi lô đã tạo/cập nhật. / [EN] One record a batch created or updated. */
export interface ItemInput {
  rowNo: number;
  action: "CREATED" | "UPDATED";
  entityType: string;
  entityId: string;
  before: Record<string, string | number | null> | null;
}

/**
 * [VI] Ghi các bản ghi của lô. / [EN] Stores the batch's records.
 * @req I.2
 */
export async function insertItems(
  db: ImportsDb,
  batchId: string,
  items: readonly ItemInput[],
): Promise<void> {
  if (items.length === 0) return;
  await db.importItem.createMany({
    data: items.map((item) => ({
      batchId,
      rowNo: item.rowNo,
      action: item.action,
      entityType: item.entityType,
      entityId: item.entityId,
      before: item.before ?? Prisma.DbNull,
    })),
  });
}

/**
 * [VI] Bản ghi của lô theo thứ tự ngược (để hủy từ dòng cuối lên). / [EN] A batch's records in reverse order (undo goes bottom-up).
 * @req I.2
 */
export function itemsForUndo(db: ImportsDb, batchId: string) {
  return db.importItem.findMany({
    where: { batchId },
    orderBy: [{ rowNo: "desc" }, { id: "desc" }],
    select: { rowNo: true, action: true, entityType: true, entityId: true, before: true },
  });
}

/**
 * [VI] Bản ghi của lô theo thứ tự dòng (trang chi tiết). / [EN] A batch's records in row order (detail page).
 * @req I.2
 */
export function itemsOf(db: ImportsDb, batchId: string) {
  return db.importItem.findMany({
    where: { batchId },
    orderBy: [{ rowNo: "asc" }, { id: "asc" }],
    select: { rowNo: true, action: true, entityType: true, entityId: true },
  });
}

/**
 * [VI] Đánh dấu lô đã hủy (chỉ khi đang ở trạng thái đã nhập). / [EN] Marks a batch undone (only while committed).
 * @req I.2
 */
export async function markUndone(
  db: ImportsDb,
  batchId: string,
  by: string,
  at: Date,
): Promise<number> {
  const result = await db.importBatch.updateMany({
    where: { id: batchId, status: "COMMITTED" },
    data: { status: "UNDONE", undoneAt: at, undoneById: by },
  });
  return result.count;
}

/**
 * [VI] Lô chỉ xem trước tạo trước mốc (để dọn). / [EN] Preview-only batches created before a cutoff (to clean up).
 * @req I.2
 */
export function stalePreviews(db: ImportsDb, before: Date) {
  return db.importBatch.findMany({
    where: { status: "PREVIEW", createdAt: { lt: before } },
    select: { id: true, fileKey: true },
    take: 500,
  });
}

/**
 * [VI] Xóa các lô theo id (bản ghi lô xóa theo). / [EN] Deletes batches by id (their items cascade).
 * @req I.2
 */
export async function deleteBatches(db: ImportsDb, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.importBatch.deleteMany({ where: { id: { in: [...ids] }, status: "PREVIEW" } });
}

/**
 * [VI] Lô đã nhập/hủy còn giữ file gốc, tạo trước mốc. / [EN] Committed/undone batches still holding a file, older than a cutoff.
 * @req I.2
 */
export function oldFiles(db: ImportsDb, before: Date) {
  return db.importBatch.findMany({
    where: { status: { not: "PREVIEW" }, fileKey: { not: null }, createdAt: { lt: before } },
    select: { id: true, fileKey: true },
    take: 500,
  });
}

/**
 * [VI] Bỏ đường dẫn file gốc sau khi đã xóa file. / [EN] Clears the file key once the file is gone.
 * @req I.2
 */
export async function clearFileKeys(db: ImportsDb, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.importBatch.updateMany({ where: { id: { in: [...ids] } }, data: { fileKey: null } });
}

/**
 * [VI] Xóa giá trị cũ của bản ghi tạo trước mốc (hết hạn hủy lô). Trả số dòng.
 * [EN] Clears the old values of records created before a cutoff (undo window over). Returns the count.
 * @req I.2
 */
export async function clearBefore(db: ImportsDb, before: Date): Promise<number> {
  const result = await db.importItem.updateMany({
    where: { createdAt: { lt: before }, NOT: { before: { equals: Prisma.DbNull } } },
    data: { before: Prisma.DbNull },
  });
  return result.count;
}
