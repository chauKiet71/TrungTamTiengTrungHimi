/**
 * [VI] Phần của module teachers chạy được trên trình duyệt: danh sách loại, giới hạn ô và luật kiểm form (G2-02), để
 *      form báo lỗi trước khi gửi. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the teachers module that runs in the browser: kind lists, field limits and form rules (G2-02), so
 *      forms warn before submitting. The server re-checks everything via `index.ts`.
 * @req 3C
 */
export { MAX_SCAN_BYTES } from "../kernel/documents";
export {
  CONTRACT_KINDS,
  PAY_LIMITS,
  PAY_UNITS,
  QUALIFICATION_KINDS,
  TEACHER_LIMITS,
  parseVndAmount,
  type ContractKindId,
  type PayUnitId,
  type QualificationKindId,
} from "./rules";
