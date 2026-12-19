/**
 * [VI] API công khai của module materials (ADR-0002, G2-08): tài liệu học tập của lớp. GV đang phụ trách và admin
 *      tải lên, thành viên lớp tải về qua link tạm 5 phút. `materialsRuntime()` nối sẵn DB và kho file cho app.
 * [EN] Public API of the materials module (ADR-0002, G2-08): class learning materials. The current teacher and admins
 *      upload, class members download through 5-minute links. `materialsRuntime()` wires the DB and file store.
 * @req 3H, 9
 * @see ADR-0002
 */
import { getDb, getFileStore, transactionRunner } from "../kernel/runtime";
import type { MaterialsDeps } from "./service";

export {
  MATERIAL_ACCEPT,
  MATERIAL_LIMITS,
  MATERIAL_TYPES,
  checkMaterialFile,
  extensionOf,
  materialAccess,
  materialKindOf,
  parseMaterialText,
  readableUntil,
  sniffMaterial,
  tidyFileName,
  type MaterialAccess,
  type MaterialFieldIssue,
  type MaterialKind,
  type MaterialType,
} from "./rules";
export {
  classMaterials,
  deleteMaterial,
  materialLink,
  myMaterialClasses,
  uploadMaterial,
  type ClassMaterialsResult,
  type ClassMaterialsView,
  type DeleteMaterialResult,
  type MaterialClassRow,
  type MaterialFailure,
  type MaterialFailureReason,
  type MaterialLinkResult,
  type MaterialView,
  type MaterialsDeps,
  type UploadMaterialResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3H
 */
export function materialsRuntime(): MaterialsDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), files: getFileStore(), now: () => new Date() };
}
