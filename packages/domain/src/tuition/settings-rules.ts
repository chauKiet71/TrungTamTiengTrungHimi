/**
 * [VI] Luật thuần của trang Cài đặt học phí (I.1, G2-12): kiểm form cài đặt (chia đợt, giảm giá, nhắc, phương thức),
 *      danh sách ngân hàng có mã BIN cho VietQR, kiểm tài khoản nhận tiền (số 6–19 chữ số, tên viết hoa không dấu).
 *      Không đọc DB; chạy được trên trình duyệt để form báo lỗi ngay.
 * [EN] Pure rules of the Tuition settings page (I.1, G2-12): validates the settings form (installments, discounts,
 *      reminders, methods), the bank list with VietQR BIN codes, and the receiving account (6–19 digits, upper-case
 *      accent-free holder name). No DB; runs in the browser so the form reports errors at once.
 * @req I.1, I.4, I.5
 */
import { stripAccents } from "@ttt/shared";
import type { TuitionSettingsData } from "./rules";

/** [VI] Khoảng hợp lệ của từng ô (khớp CHECK trong DB). / [EN] Valid range per field (matches the DB CHECKs). */
export const SETTINGS_RANGES = {
  installmentCount: { min: 1, max: 12 },
  firstDueDays: { min: 0, max: 90 },
  installmentGapDays: { min: 7, max: 120 },
  staffDiscountMaxPercent: { min: 0, max: 100 },
  payOncePercent: { min: 0, max: 100 },
  siblingPercent: { min: 0, max: 100 },
  returningPercent: { min: 0, max: 100 },
  reminderDaysBefore: { min: 0, max: 30 },
  reminderHour: { min: 0, max: 23 },
} as const satisfies Partial<Record<keyof TuitionSettingsData, { min: number; max: number }>>;

/** [VI] Ô số của form cài đặt. / [EN] Numeric fields of the settings form. */
export type SettingsNumberField = keyof typeof SETTINGS_RANGES;
/** [VI] Ô bật/tắt của form cài đặt. / [EN] Toggle fields of the settings form. */
export type SettingsToggleField = "cashEnabled" | "onlineEnabled" | "shiftDueOnHolidays";

/** [VI] Danh sách ô số theo thứ tự trên form. / [EN] Numeric fields in form order. */
export const SETTINGS_NUMBER_FIELDS = Object.keys(SETTINGS_RANGES) as SettingsNumberField[];

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type SettingsIssue = "required" | "invalid" | "out_of_range" | "no_method";

/** [VI] Form cài đặt dạng thô. / [EN] The raw settings form. */
export type SettingsInput = Partial<Record<SettingsNumberField, string>> &
  Partial<Record<SettingsToggleField, boolean>>;

/** [VI] Kết quả kiểm. / [EN] Check result. */
export type SettingsParsed =
  | { ok: true; value: TuitionSettingsData }
  | { ok: false; errors: Partial<Record<SettingsNumberField | "methods", SettingsIssue>> };

/**
 * [VI] Kiểm form cài đặt, gom mọi lỗi. Phải bật ít nhất một phương thức thanh toán.
 * [EN] Validates the settings form, collecting every issue. At least one payment method must stay on.
 * @req I.1, I.4
 */
export function parseSettings(input: SettingsInput): SettingsParsed {
  const errors: Partial<Record<SettingsNumberField | "methods", SettingsIssue>> = {};
  const numbers = {} as Record<SettingsNumberField, number>;
  for (const key of SETTINGS_NUMBER_FIELDS) {
    const raw = (input[key] ?? "").trim();
    const range = SETTINGS_RANGES[key];
    if (raw === "") {
      errors[key] = "required";
      continue;
    }
    if (!/^\d{1,3}$/.test(raw)) {
      errors[key] = "invalid";
      continue;
    }
    const value = Number(raw);
    if (value < range.min || value > range.max) errors[key] = "out_of_range";
    numbers[key] = value;
  }
  const cashEnabled = input.cashEnabled === true;
  const onlineEnabled = input.onlineEnabled === true;
  if (!cashEnabled && !onlineEnabled) errors.methods = "no_method";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const shiftDueOnHolidays = input.shiftDueOnHolidays === true;
  return { ok: true, value: { ...numbers, cashEnabled, onlineEnabled, shiftDueOnHolidays } };
}

/**
 * [VI] Tên các ô đã đổi (ghi audit). / [EN] Names of the fields that changed (for the audit).
 * @req I.1
 */
export function changedSettings(
  before: TuitionSettingsData,
  after: TuitionSettingsData,
): (keyof TuitionSettingsData)[] {
  return (Object.keys(after) as (keyof TuitionSettingsData)[]).filter(
    (key) => before[key] !== after[key],
  );
}

// ───────────── Tài khoản ngân hàng / Bank account ─────────────

/** [VI] Một ngân hàng nhận VietQR. / [EN] One VietQR-capable bank. */
export interface BankOption {
  /** [VI] Mã BIN NAPAS 6 số. / [EN] The 6-digit NAPAS BIN. */
  bin: string;
  /** [VI] Tên viết tắt quen dùng. / [EN] The familiar short name. */
  short: string;
  name: string;
}

/**
 * [VI] Ngân hàng hay dùng ở Việt Nam kèm mã BIN NAPAS (dùng để tạo mã VietQR ở G2-15).
 * [EN] Banks common in Vietnam with their NAPAS BIN (used to build VietQR codes in G2-15).
 */
export const BANKS: readonly BankOption[] = [
  { bin: "970436", short: "Vietcombank", name: "Ngân hàng TMCP Ngoại thương Việt Nam" },
  { bin: "970415", short: "VietinBank", name: "Ngân hàng TMCP Công thương Việt Nam" },
  { bin: "970418", short: "BIDV", name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam" },
  { bin: "970405", short: "Agribank", name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn" },
  { bin: "970407", short: "Techcombank", name: "Ngân hàng TMCP Kỹ thương Việt Nam" },
  { bin: "970422", short: "MB Bank", name: "Ngân hàng TMCP Quân đội" },
  { bin: "970416", short: "ACB", name: "Ngân hàng TMCP Á Châu" },
  { bin: "970432", short: "VPBank", name: "Ngân hàng TMCP Việt Nam Thịnh Vượng" },
  { bin: "970423", short: "TPBank", name: "Ngân hàng TMCP Tiên Phong" },
  { bin: "970403", short: "Sacombank", name: "Ngân hàng TMCP Sài Gòn Thương Tín" },
  { bin: "970437", short: "HDBank", name: "Ngân hàng TMCP Phát triển TP.HCM" },
  { bin: "970441", short: "VIB", name: "Ngân hàng TMCP Quốc tế Việt Nam" },
  { bin: "970443", short: "SHB", name: "Ngân hàng TMCP Sài Gòn – Hà Nội" },
  { bin: "970431", short: "Eximbank", name: "Ngân hàng TMCP Xuất Nhập khẩu Việt Nam" },
  { bin: "970426", short: "MSB", name: "Ngân hàng TMCP Hàng Hải Việt Nam" },
  { bin: "970448", short: "OCB", name: "Ngân hàng TMCP Phương Đông" },
  { bin: "970440", short: "SeABank", name: "Ngân hàng TMCP Đông Nam Á" },
  { bin: "970449", short: "LPBank", name: "Ngân hàng TMCP Lộc Phát Việt Nam" },
  { bin: "970428", short: "Nam A Bank", name: "Ngân hàng TMCP Nam Á" },
  { bin: "970409", short: "Bac A Bank", name: "Ngân hàng TMCP Bắc Á" },
  { bin: "970425", short: "ABBANK", name: "Ngân hàng TMCP An Bình" },
  { bin: "970452", short: "Kienlongbank", name: "Ngân hàng TMCP Kiên Long" },
];

/**
 * [VI] Tìm ngân hàng theo BIN. / [EN] Finds a bank by BIN.
 * @req I.5
 */
export function bankByBin(bin: string): BankOption | undefined {
  return BANKS.find((bank) => bank.bin === bin);
}

/** [VI] Tài khoản ngân hàng đã kiểm. / [EN] A validated bank account. */
export interface BankAccountData {
  bankBin: string;
  accountNumber: string;
  accountName: string;
}

/** [VI] Lỗi ô của form tài khoản. / [EN] Field issues of the account form. */
export type BankIssue = "required" | "invalid";

/**
 * [VI] Chuẩn hóa tên chủ tài khoản như ngân hàng in: bỏ dấu, viết hoa, gộp khoảng trắng. "Lê Thị Hoa" → "LE THI HOA".
 * [EN] Normalises the holder name the way banks print it: no accents, upper case, single spaces.
 * @req I.5
 */
export function normalizeAccountName(text: string): string {
  return stripAccents(text).replace(/[đĐ]/g, "D").toUpperCase().replace(/\s+/g, " ").trim();
}

/**
 * [VI] Kiểm form tài khoản nhận tiền. Số tài khoản bỏ khoảng trắng và dấu chấm trước khi kiểm.
 * [EN] Validates the receiving account form. Spaces and dots are removed from the number before checking.
 * @req I.1, I.5
 */
export function parseBankAccount(input: {
  bankBin: string;
  accountNumber: string;
  accountName: string;
}):
  | { ok: true; value: BankAccountData }
  | { ok: false; errors: Partial<Record<keyof BankAccountData, BankIssue>> } {
  const errors: Partial<Record<keyof BankAccountData, BankIssue>> = {};
  const bankBin = input.bankBin.trim();
  if (bankBin === "") errors.bankBin = "required";
  else if (!bankByBin(bankBin)) errors.bankBin = "invalid";
  const accountNumber = input.accountNumber.replace(/[\s.-]/g, "");
  if (accountNumber === "") errors.accountNumber = "required";
  else if (!/^\d{6,19}$/.test(accountNumber)) errors.accountNumber = "invalid";
  const accountName = normalizeAccountName(input.accountName);
  if (accountName === "") errors.accountName = "required";
  else if (!/^[A-Z][A-Z ]{1,59}$/.test(accountName)) errors.accountName = "invalid";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { bankBin, accountNumber, accountName } };
}

/**
 * [VI] 4 số cuối của số tài khoản (hiện cho người không cần xem đủ, gửi kèm sự kiện).
 * [EN] The last 4 digits of the account number (shown where the full number is not needed; sent with the event).
 * @req I.1
 */
export function accountTail(accountNumber: string): string {
  return accountNumber.slice(-4).padStart(4, "0");
}
