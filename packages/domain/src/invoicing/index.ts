/**
 * [VI] Cổng public của module invoicing (mục U, G2B-07): cài đặt kết nối hóa đơn điện tử, hóa đơn nháp từ khoản đóng và
 *      hoàn phí, phát hành qua adapter nhà cung cấp, hóa đơn của HV, tệp XML, số liệu cho ô tình trạng.
 *      `invoicingRuntime()` nối sẵn DB, khóa mã hóa (khóa 2FA của hệ thống, khác AAD), adapter đang có và tên bên bán
 *      (INVOICE_SELLER_NAME). Môi trường thử nội bộ chỉ chọn được ngoài production, hoặc khi INVOICE_SANDBOX=on (máy
 *      chạy thử bản build).
 * [EN] Public entry of the invoicing module (section U, G2B-07): e-invoice connection settings, drafts from payments
 *      and refunds, issuing via provider adapters, students' invoices, XML files, figures for the health tile.
 *      `invoicingRuntime()` wires the DB, the encryption key (the system 2FA key, different AAD), the available
 *      adapters and the seller name (INVOICE_SELLER_NAME). The sandbox is selectable only outside production, or with
 *      INVOICE_SANDBOX=on (machines testing a production build).
 * @req U, 9.1
 */
import { getDb, getTwoFactorKey, transactionRunner } from "../kernel/runtime";
import { defaultProviders } from "./provider";
import type { InvoicingDeps } from "./service";

export * from "./client";
export {
  buyerFor,
  failedTooLong,
  invoiceXml,
  isStuck,
  issueBlocker,
  parseBuyer,
  parseInvoiceSettings,
  paymentDescription,
  refundDescription,
  vatSplit,
  type BuyerSnapshot,
  type InvoiceSettingsData,
  type InvoiceXmlData,
} from "./rules";
export {
  defaultProviders,
  sandboxProvider,
  type InvoiceProviderAdapter,
  type IssueRequest,
  type ProviderCredentials,
  type ProviderOutcome,
  type ProviderRegistry,
} from "./provider";
export { adjustmentForRefund, draftForPayment } from "./draft-service";
export {
  invoiceDetail,
  invoiceHealth,
  invoiceList,
  invoiceSettingsView,
  invoiceXmlFile,
  issueInvoice,
  issuePendingInvoices,
  myInvoices,
  saveInvoiceBuyer,
  saveInvoiceSettings,
  saveMyInvoiceBuyer,
  type AutoIssueResult,
  type InvoiceDetailView,
  type InvoiceListRow,
  type InvoiceListView,
  type InvoiceSettingsView,
  type InvoicingDeps,
  type IssueInvoiceResult,
  type IssueOutcome,
  type MyInvoicesView,
  type SaveBuyerResult,
  type SaveInvoiceSettingsResult,
} from "./service";
export {
  adjustmentForRefundConsumer,
  draftForPaymentConsumer,
  INVOICING_CONSUMERS,
} from "./consumers";

/**
 * [VI] Phụ thuộc thật cho app và worker. / [EN] Real dependencies for apps and the worker.
 * @req U
 */
export function invoicingRuntime(): InvoicingDeps {
  const db = getDb();
  return {
    db,
    transact: transactionRunner(db),
    now: () => new Date(),
    secretKey: getTwoFactorKey(),
    allowSandbox: process.env.NODE_ENV !== "production" || process.env.INVOICE_SANDBOX === "on",
    providers: defaultProviders(),
    sellerName: process.env.INVOICE_SELLER_NAME?.trim() || "Himi Chinese",
  };
}
