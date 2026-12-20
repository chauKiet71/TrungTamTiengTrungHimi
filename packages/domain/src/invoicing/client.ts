/**
 * [VI] Phần của module invoicing chạy được trên trình duyệt: danh mục, nhãn tiếng Việt, giới hạn, mã hóa đơn, kiểm mã
 *      số thuế. Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the invoicing module that runs in the browser: lists, Vietnamese labels, limits, invoice codes,
 *      tax code checks. The server re-checks everything via `index.ts`.
 * @req U
 */
export {
  BUYER_KIND_LABEL,
  BUYER_KINDS,
  INVOICE_ERROR_LABEL,
  INVOICE_ERRORS,
  INVOICE_KIND_LABEL,
  INVOICE_KINDS,
  INVOICE_LIMITS,
  INVOICE_PROVIDERS,
  INVOICE_STATUS_LABEL,
  INVOICE_STATUSES,
  INVOICE_VAT_RATES,
  invoiceCode,
  isTaxCode,
  PROVIDER_LABEL,
  READY_PROVIDERS,
  VAT_RATE_LABEL,
  type BuyerField,
  type BuyerKindId,
  type BuyerProfile,
  type InvoiceErrorId,
  type InvoiceFieldIssue,
  type InvoiceKindId,
  type InvoiceProviderId,
  type InvoiceSettingsField,
  type InvoiceStatusId,
  type InvoiceVatRateId,
  type IssueBlocker,
} from "./rules";
