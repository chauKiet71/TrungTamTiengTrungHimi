/**
 * [VI] Truy cập DB của module materials qua `ModuleDb<"materials">`: thêm, đọc, đếm, xóa tài liệu của lớp.
 * [EN] DB access for the materials module via `ModuleDb<"materials">`: add, read, count and delete class materials.
 * @req 3H
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type MaterialsDb = ModuleDb<"materials">;

const MATERIAL_SELECT = {
  id: true,
  classId: true,
  title: true,
  description: true,
  fileName: true,
  fileKey: true,
  contentType: true,
  sizeBytes: true,
  uploadedById: true,
  createdAt: true,
} as const;

/** [VI] Thêm tài liệu. / [EN] Inserts a material. */
export function insertMaterial(
  db: MaterialsDb,
  data: {
    classId: string;
    title: string;
    description: string | null;
    fileName: string;
    fileKey: string;
    contentType: string;
    sizeBytes: number;
    uploadedById: string;
  },
) {
  return db.material.create({ data, select: { id: true } });
}

/** [VI] Một tài liệu theo mã. / [EN] One material by id. */
export function findMaterial(db: MaterialsDb, id: string) {
  return db.material.findUnique({ where: { id }, select: MATERIAL_SELECT });
}

/** [VI] Một dòng tài liệu. / [EN] One material row. */
export type MaterialRow = NonNullable<Awaited<ReturnType<typeof findMaterial>>>;

/** [VI] Tài liệu của lớp, mới trước. / [EN] A class's materials, newest first. */
export function materialsOfClass(db: MaterialsDb, classId: string) {
  return db.material.findMany({
    where: { classId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: MATERIAL_SELECT,
  });
}

/** [VI] Số tài liệu và lần thêm gần nhất theo lớp. / [EN] Material count and latest upload per class. */
export function materialStats(db: MaterialsDb, classIds: readonly string[]) {
  if (classIds.length === 0) return Promise.resolve([]);
  return db.material.groupBy({
    by: ["classId"],
    where: { classId: { in: [...classIds] } },
    _count: { _all: true },
    _max: { createdAt: true },
  });
}

/** [VI] Xóa tài liệu, trả số dòng đã xóa. / [EN] Deletes a material, returning the deleted count. */
export async function deleteMaterial(db: MaterialsDb, id: string): Promise<number> {
  return (await db.material.deleteMany({ where: { id } })).count;
}
