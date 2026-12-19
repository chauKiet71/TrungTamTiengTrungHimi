/**
 * [VI] Phần của module materials chạy được trên trình duyệt (G2-08): giới hạn dung lượng và độ dài, chuỗi `accept`,
 *      nhóm file, để form tải lên báo lỗi ngay khi chọn file. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the materials module that runs in the browser (G2-08): size and length limits, the `accept`
 *      string and file groups, so the upload form reports problems as soon as a file is picked. The server re-checks
 *      via `index.ts`.
 * @req 3H
 */
export {
  MATERIAL_ACCEPT,
  MATERIAL_LIMITS,
  extensionOf,
  type MaterialAccess,
  type MaterialKind,
} from "./rules";
