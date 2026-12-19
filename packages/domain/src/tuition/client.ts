/**
 * [VI] Phần của module tuition chạy được trên trình duyệt (G2-07): loại giảm giá, giới hạn nhập, số biên nhận, đọc số
 *      tiền bằng chữ, để form giảm giá và biên nhận hiện ngay khi gõ. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the tuition module that runs in the browser (G2-07): discount kinds, input limits, receipt numbers
 *      and amounts in words, so the discount form and receipts react as you type. The server re-checks via `index.ts`.
 * @req I.1, I.2, I.3
 */
export {
  DISCOUNT_KINDS,
  TUITION_LIMITS,
  isDiscountKind,
  receiptCode,
  refundCode,
  refundSuggestion,
  vndInWords,
  withinStaffLimit,
  type BalanceEntryKindId,
  type ChargeDiscountKindId,
  type ChargeState,
  type DiscountKindId,
  type InstallmentState,
} from "./rules";
export {
  BANKS,
  SETTINGS_NUMBER_FIELDS,
  SETTINGS_RANGES,
  normalizeAccountName,
  type BankOption,
  type SettingsIssue,
  type SettingsNumberField,
} from "./settings-rules";
