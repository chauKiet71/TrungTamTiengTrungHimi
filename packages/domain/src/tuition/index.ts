/**
 * [VI] API công khai của module tuition (ADR-0002, G2-07): tự tạo khoản thu khi HV vào lớp đang học hoặc lớp mở, công
 *      nợ, tiền mặt + biên nhận, gia hạn, giảm giá trong mức, đề xuất → Chủ TT duyệt (giảm vượt mức, hủy khoản thu). Phát
 *      `tuitionPayment.recorded` (ADR-0003). Cài đặt học phí, tài khoản nhận tiền (G2-12); nhắc học phí: G2-14; sổ số dư, hoàn phí: G2-21.
 *      `tuitionRuntime()` nối sẵn DB cho app.
 * [EN] Public API of the tuition module (ADR-0002, G2-07): automatic charges when a student joins a running class or a
 *      class opens, debts, cash + receipts, extensions, discounts within the limit, propose → owner approves
 *      (over-limit discounts, voids). Emits `tuitionPayment.recorded` (ADR-0003). Settings and the receiving account (G2-12); reminders: G2-14; bank transfers recorded via `recordBankPayment` (G2-16);
 *      balance ledger and refunds: G2-21. `tuitionRuntime()` wires the DB for apps.
 * @req I.1, I.2, I.3
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { TuitionDeps } from "./service";

export {
  reminderAt,
  reminderDecision,
  reminderKey,
  reminderText,
  reminderWindow,
  type ReminderDecision,
  type ReminderSettings,
} from "./reminder-rules";
export {
  reminderHistory,
  runTuitionReminders,
  type ReminderHistoryRow,
  type ReminderRunResult,
} from "./reminder-service";
export {
  BankPaymentConflict,
  paymentReceivedText,
  recordBankPayment,
  type BankPaymentOutcome,
  openInstallmentChoices,
  type InstallmentChoice,
} from "./bank-payment-service";
export {
  DISCOUNT_KINDS,
  TUITION_DEFAULTS,
  TUITION_LIMITS,
  addDays,
  billingStart,
  chargeState,
  extensionIssue,
  installmentPlan,
  installmentState,
  isDiscountKind,
  paymentIssue,
  receiptCode,
  refundCode,
  refundSuggestion,
  sessionCounts,
  settlementOf,
  splitAmount,
  spreadDiscount,
  vndInWords,
  withinStaffLimit,
  type BalanceEntryKindId,
  type ChargeDiscountKindId,
  type ChargeState,
  type DiscountKindId,
  type ExtensionIssue,
  type RefundSuggestion,
  type Settlement,
  type SettlementFacts,
  type InstallmentState,
  type PaymentIssue,
  type TuitionSettingsData,
} from "./rules";
export {
  DEBT_TABS,
  applyDiscount,
  approvalQueue,
  billEnrollment,
  billOpenedClass,
  dropUnpaidCharge,
  insertOpeningDebt,
  chargeDetail,
  debtList,
  decideApproval,
  extendInstallment,
  myTuition,
  receiptView,
  recordCashPayment,
  requestVoid,
  studentCharges,
  tuitionCounts,
  cashFlowBetween,
  type CashFlow,
  type ApprovalQueueResult,
  type ApprovalView,
  type BillOutcome,
  type ChargeDetailResult,
  type ChargeDetailView,
  type ChargeView,
  type DebtList,
  type DebtListResult,
  type DebtRow,
  type DebtTab,
  type DecideResult,
  type DiscountResult,
  type DiscountView,
  type ExtendResult,
  type InstallmentView,
  type MyTuitionResult,
  type MyTuitionView,
  type PaymentMethodId,
  type PaymentView,
  type ReceiptResult,
  type ReceiptView,
  type RecordPaymentResult,
  type StudentChargesResult,
  type TuitionCounts,
  type TuitionDeps,
  type TuitionFailure,
  hasOpenCharges,
  installmentBrief,
  type InstallmentBrief,
  type TuitionFailureReason,
  type VoidResult,
} from "./service";
export {
  BANKS,
  SETTINGS_NUMBER_FIELDS,
  SETTINGS_RANGES,
  accountTail,
  bankByBin,
  normalizeAccountName,
  parseBankAccount,
  parseSettings,
  type BankAccountData,
  type BankIssue,
  type BankOption,
  type SettingsInput,
  type SettingsIssue,
  type SettingsNumberField,
} from "./settings-rules";
export {
  paymentOptions,
  tuitionSettingsPage,
  updateBankAccount,
  updateTuitionSettings,
  type BankAccountView,
  type PaymentOptions,
  type SaveBankResult,
  type SaveSettingsResult,
  type TuitionSettingsPage,
} from "./settings-service";
export {
  TUITION_CONSUMERS,
  billOpenedClassConsumer,
  createChargeConsumer,
  shiftDueDatesConsumer,
} from "./consumers";
export { shiftDueDatesForHoliday, shiftPlanOffHolidays } from "./holiday-service";
export {
  LEDGER_TAKE,
  SettlementConflict,
  balanceLedger,
  balancesFor,
  billFromBalance,
  settleEnrollment,
  settlementPreview,
  studentBalance,
  writeBalanceEntry,
  type BalanceBill,
  type BalanceLedgerView,
  type EnrollmentSettlement,
  type LedgerEntryView,
  type MoneyActor,
  type SettleKind,
} from "./balance-service";
export {
  REFUND_BOARD_TAKE,
  REFUND_DESK_HREF,
  decideRefund,
  payRefund,
  proposeRefund,
  refundBoard,
  refundSlip,
  refundTaskCounts,
  studentRefunds,
  type RefundBoard,
  type RefundFailure,
  type RefundSlipView,
  type RefundStatusId,
  type RefundView,
} from "./refund-service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req I.2
 */
export function tuitionRuntime(): TuitionDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
