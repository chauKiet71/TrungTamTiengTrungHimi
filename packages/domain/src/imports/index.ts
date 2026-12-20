/**
 * [VI] Module imports (tầng 6, mục I.2, G2-22): nhập học viên, giáo viên, khóa học, lớp và ghi danh kèm công nợ đầu kỳ
 *      từ file Excel theo mẫu; xem trước từng dòng, nhập trong một transaction, hủy lô trong 7 ngày. Gọi xuống các
 *      module students, teachers, courses, classes, attendance, tuition qua index của chúng. `importsRuntime()` nối DB
 *      (transaction dài 2 phút) và kho file cho app.
 * [EN] The imports module (tier 6, section I.2, G2-22): loads students, teachers, courses, classes and enrollments with
 *      opening debt from template Excel files; previews each row, commits in one transaction, undoes within 7 days.
 *      Calls down into students, teachers, courses, classes, attendance and tuition through their indexes.
 *      `importsRuntime()` wires the DB (2-minute transactions) and the file store for apps.
 * @req I.2
 */
import { getDb, getFileStore, transactionRunner } from "../kernel/runtime";
import type { ImportsDeps } from "./service";

export {
  DUPLICATE_MODES,
  IMPORT_KINDS,
  IMPORT_LIMITS,
  IMPORT_SPECS,
  batchCode,
  canUndo,
  isImportKind,
  type DuplicateModeId,
  type ImportKindId,
  type ImportKindSpec,
  type ImportStatusId,
  type RowOutcome,
  type RowResult,
  type RowTally,
} from "./rules";
export {
  commitImport,
  importDetail,
  importHistory,
  importTemplateFor,
  sweepImports,
  undoImport,
  uploadImport,
  type CommitImportResult,
  type ImportBatchView,
  type ImportDetailResult,
  type ImportsDeps,
  type ImportSweepResult,
  type UndoImportResult,
  type UploadImportResult,
} from "./service";
export { importTemplate, readImportSheet } from "./xlsx";

/** [VI] Nhập 1000 dòng có thể mất hơn một phút. / [EN] 1000 rows can take over a minute. */
const IMPORT_TX_MS = 120_000;

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req I.2
 */
export function importsRuntime(): ImportsDeps {
  const db = getDb();
  return {
    db,
    transact: transactionRunner(db, { timeoutMs: IMPORT_TX_MS }),
    files: getFileStore(),
    now: () => new Date(),
  };
}
