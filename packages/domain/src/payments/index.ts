/**
 * [VI] API công khai của module payments (ADR-0002, G2-15): mã chuyển khoản theo đợt, VietQR, trạng thái đợt cho trang
 *      thanh toán của HV. Webhook và đối soát SePay thêm ở G2-16, G2-17. `paymentsRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the payments module (ADR-0002, G2-15): per-installment transfer codes, VietQR, installment status
 *      for the student payment page. The SePay webhook and reconciliation arrive in G2-16 and G2-17.
 *      `paymentsRuntime()` wires the DB for apps.
 * @req I.5
 * @see ADR-0002
 */
import { getDb } from "../kernel/runtime";
import type { PaymentsDeps } from "./service";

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
  return { db: getDb(), now: () => new Date() };
}
