/**
 * [VI] Phần của module imports chạy được trên trình duyệt: loại file mẫu, cột, giới hạn, mã lô. Máy chủ vẫn kiểm lại
 *      qua `index.ts`.
 * [EN] The slice of the imports module that runs in the browser: template kinds, columns, limits and batch codes. The
 *      server re-checks everything via `index.ts`.
 * @req I.2
 */
export {
  DUPLICATE_MODES,
  IMPORT_KINDS,
  IMPORT_LIMITS,
  IMPORT_SPECS,
  batchCode,
  isImportKind,
  type DuplicateModeId,
  type ImportKindId,
  type ImportKindSpec,
  type ImportStatusId,
  type RowOutcome,
} from "./rules";
