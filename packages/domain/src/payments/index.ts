/**
 * [VI] API công khai của module payments (ADR-0002, G2-15): mã chuyển khoản theo đợt, VietQR, trạng thái đợt cho trang
 *      thanh toán của HV. G2-16: adapter SePay (đọc webhook, kiểm khóa) và `ingestTransfer` đối chiếu giao dịch.
 *      G2-17: client API SePay và `reconcileSepay` đối soát 15 phút/lần, cảnh báo webhook im lặng 3 ngày.
 *      G2-18: Giáo vụ gán tay giao dịch chưa khớp, xử lý tiền thừa, bảng giao dịch theo ngày.
 *      G4-08: consumer `payments.signalPaymentPage` báo trang chuyển khoản qua Redis (`PAYMENT_CHANNEL`).
 *      `paymentsRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the payments module (ADR-0002, G2-15): per-installment transfer codes, VietQR, installment status
 *      for the student payment page. G2-16: the SePay adapter (webhook parsing, key check) and `ingestTransfer`
 *      matching. G2-17: the SePay API client and `reconcileSepay` every 15 minutes, alerting on 3 silent days.
 *      G2-18: staff assign unmatched transactions, handle excess, and see transactions per day.
 *      G4-08: the `payments.signalPaymentPage` consumer nudges transfer pages over Redis (`PAYMENT_CHANNEL`).
 *      `paymentsRuntime()` wires the DB for apps.
 * @req I.5
 * @see ADR-0002
 */
import { createRedisRateLimiter, type RateLimiter } from "../kernel/rate-limit";
import { getDb, getRedis, transactionRunner } from "../kernel/runtime";
import { parseIpList } from "./sepay";
import type { PaymentsDeps } from "./service";

export {
  codesOf,
  ingestTransfer,
  lastWebhookAt,
  type IngestResult,
  type TransferSource,
} from "./ingest-service";

export { reconcileSepay, type ReconcileReport } from "./reconcile-service";
export { PAYMENTS_CONSUMERS, signalPaymentPageConsumer } from "./consumers";
export {
  PAYMENT_CHANNEL,
  parsePaymentSignal,
  setPaymentPublisher,
  signalPaymentPage,
  type PaymentPublisher,
  type PaymentSignal,
} from "./signal";
export {
  applyBankExcess,
  assignBankTransaction,
  BANK_REVIEW_LIMITS,
  bankReviewCounts,
  bankTransactionDetail,
  bankTransactionList,
  bankTransactionsByDay,
  decideBankRefund,
  dismissBankTransaction,
  proposeBankRefund,
  type ApplyResult,
  type AssignResult,
  type BankDayView,
  type BankListRow,
  type BankReviewCounts,
  type BankReviewFailure,
  type BankTransactionDetail,
  type BankTransactionView,
} from "./review-service";
export {
  createSepayApi,
  SEPAY_API_URL,
  SepayApiError,
  sepayApiFromEnv,
  type SepayApi,
} from "./sepay-api";

export {
  CODE_ALPHABET,
  CODE_RE,
  crc16,
  findPaymentCodes,
  generatePaymentCode,
  isPaymentCode,
  vietQrPayload,
} from "./rules";
export {
  formatVnStamp,
  ipAllowed,
  parseIpList,
  RECONCILE_LOOKBACK_DAYS,
  WEBHOOK_SILENCE_DAYS,
  webhookSilent,
  parseSepayApiTransaction,
  parseSepayWebhook,
  parseVnStamp,
  sepayKeyMatches,
  type IncomingTransfer,
} from "./sepay";
export {
  codeForInstallment,
  installmentOfCode,
  transferInstructions,
  transferStatus,
  type PaymentsDeps,
  type TransferFailureReason,
  type TransferResult,
  type TransferStatus,
  type TransferView,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req I.5
 */
export function paymentsRuntime(): PaymentsDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}

/** [VI] Cấu hình webhook SePay. / [EN] SePay webhook configuration. */
export interface SepayWebhookConfig {
  /** [VI] Khóa API (rỗng = chưa cấu hình, mọi request bị từ chối). / [EN] API key (empty = not set, all rejected). */
  key: string;
  /** [VI] IP được gửi webhook (rỗng = không lọc theo IP). / [EN] Allowed sender IPs (empty = no IP filter). */
  allowedIps: string[];
}

/**
 * [VI] Đọc cấu hình webhook từ biến môi trường `SEPAY_WEBHOOK_KEY`, `SEPAY_ALLOWED_IPS` (không bao giờ từ DB).
 * [EN] Reads the webhook configuration from `SEPAY_WEBHOOK_KEY` and `SEPAY_ALLOWED_IPS` (never from the DB).
 * @req I.5, 9
 */
export function sepayWebhookConfig(): SepayWebhookConfig {
  return {
    key: (process.env.SEPAY_WEBHOOK_KEY ?? "").trim(),
    allowedIps: parseIpList(process.env.SEPAY_ALLOWED_IPS),
  };
}

/** [VI] Số request tối đa mỗi phút cho một IP gửi webhook. / [EN] Max webhook requests per minute per IP. */
export const SEPAY_WEBHOOK_PER_MINUTE = 120;

/**
 * [VI] Bộ giới hạn request của webhook (Redis, 120 lần/phút mỗi IP).
 * [EN] The webhook rate limiter (Redis, 120 hits per minute per IP).
 * @req I.5, 9
 */
export async function sepayWebhookLimiter(): Promise<RateLimiter> {
  return createRedisRateLimiter(await getRedis(), {
    prefix: "sepay",
    limit: SEPAY_WEBHOOK_PER_MINUTE,
    windowSeconds: 60,
  });
}
