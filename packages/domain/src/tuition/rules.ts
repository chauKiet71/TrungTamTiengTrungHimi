/**
 * [VI] Luật thuần của học phí (I.1–I.3, G2-07): cài đặt mặc định, chia đợt, trạng thái đợt và khoản thu, giảm giá trong
 *      mức Giáo vụ, trải giảm giá vào các đợt chưa đóng, ghi nhận tiền mặt, gia hạn, số biên nhận, đọc số tiền bằng
 *      chữ. Không đọc DB, không biết giờ hệ thống: mọi ngày là Date 00:00 UTC của một ngày lịch Việt Nam.
 * [EN] Pure tuition rules (I.1–I.3, G2-07): default settings, installment splitting, installment and charge states,
 *      the staff discount limit, spreading a discount over unpaid installments, cash payments, extensions, receipt
 *      numbers and amounts in Vietnamese words. No DB, no clock: every day is a 00:00 UTC Date of a Vietnam calendar day.
 * @req I.1, I.2, I.3
 */

/** [VI] Cài đặt học phí (G2-07, Chủ TT sửa ở G2-12). / [EN] Tuition settings (G2-07; the owner edits them in G2-12). */
export interface TuitionSettingsData {
  installmentCount: number;
  firstDueDays: number;
  installmentGapDays: number;
  staffDiscountMaxPercent: number;
  /** [VI] % gợi ý khi giảm giá đóng một lần / anh chị em / HV cũ; 0 = không gợi ý. / [EN] Suggested discount %. */
  payOncePercent: number;
  siblingPercent: number;
  returningPercent: number;
  /** [VI] Nhắc trước hạn bao nhiêu ngày, lúc mấy giờ (giờ VN, I.4). / [EN] Remind N days ahead, at this VN hour. */
  reminderDaysBefore: number;
  reminderHour: number;
  cashEnabled: boolean;
  onlineEnabled: boolean;
  /** [VI] Hạn rơi vào ngày nghỉ thì lùi sang ngày làm việc kế tiếp (mục S, G2-19). / [EN] Shift due dates off holidays. */
  shiftDueOnHolidays: boolean;
}

/**
 * [VI] Mặc định khi Chủ TT chưa cài: thu một đợt, hạn 7 ngày sau ngày bắt đầu tính phí, Giáo vụ tự giảm tối đa 10%,
 *      không gợi ý mức giảm, nhắc trước 3 ngày lúc 8:00, nhận tiền mặt, chưa bật chuyển khoản, hạn rơi vào ngày nghỉ thì
 *      lùi.
 * [EN] Defaults until the owner sets them: one installment due 7 days after billing starts, staff may discount up to
 *      10%, no suggested discounts, remind 3 days ahead at 8:00, cash accepted, transfers off, due dates on days off
 *      shifted.
 */
export const TUITION_DEFAULTS: TuitionSettingsData = {
  installmentCount: 1,
  firstDueDays: 7,
  installmentGapDays: 30,
  staffDiscountMaxPercent: 10,
  payOncePercent: 0,
  siblingPercent: 0,
  returningPercent: 0,
  reminderDaysBefore: 3,
  reminderHour: 8,
  cashEnabled: true,
  onlineEnabled: false,
  shiftDueOnHolidays: true,
};

/** [VI] Giới hạn nhập liệu và trang. / [EN] Input and paging limits. */
export const TUITION_LIMITS = {
  pageSize: 30,
  noteMax: 200,
  reasonMin: 5,
  reasonMax: 300,
  /** [VI] Gia hạn xa nhất tính từ hôm nay. / [EN] The furthest extension from today. */
  maxExtendDays: 180,
  /** [VI] Danh sách công nợ đọc tối đa bấy nhiêu khoản để sắp xếp. / [EN] Debt list rows read for sorting. */
  maxOpenScan: 2000,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;
/** [VI] Đợt chia tròn nghìn đồng. / [EN] Installments are rounded to thousands of dong. */
const ROUND_TO = 1000;

/**
 * [VI] Cộng số ngày vào một ngày lịch. / [EN] Adds days to a calendar day.
 * @req I.1
 */
export function addDays(day: Date, days: number): Date {
  return new Date(day.getTime() + days * DAY_MS);
}

/**
 * [VI] Chia tổng tiền thành `count` đợt tròn nghìn, phần lẻ vào đợt 1. Tổng quá nhỏ để chia thì một đợt.
 * [EN] Splits a total into `count` installments rounded to thousands, the remainder going to the first. Too small to
 *      split gives one installment.
 * @req I.1
 */
export function splitAmount(totalVnd: number, count: number): number[] {
  const parts = Math.max(1, Math.floor(count));
  const base = Math.floor(totalVnd / parts / ROUND_TO) * ROUND_TO;
  if (parts === 1 || base === 0) return [totalVnd];
  return [totalVnd - base * (parts - 1), ...Array.from({ length: parts - 1 }, () => base)];
}

/**
 * [VI] Ngày bắt đầu tính phí: ngày mở lớp, hoặc ngày vào lớp nếu HV vào sau.
 * [EN] The billing start: the class's opening day, or the join day for later joiners.
 * @req I.2, Q
 */
export function billingStart(openedOn: Date | null, joinedOn: Date): Date {
  if (!openedOn) return joinedOn;
  return joinedOn.getTime() > openedOn.getTime() ? joinedOn : openedOn;
}

/** [VI] Một đợt dự kiến. / [EN] One planned installment. */
export interface PlannedInstallment {
  seq: number;
  amountVnd: number;
  dueOn: Date;
}

/**
 * [VI] Các đợt của một khoản thu theo cài đặt: đợt 1 hạn = ngày bắt đầu + `firstDueDays`, các đợt sau cách nhau
 *      `installmentGapDays`.
 * [EN] A charge's installments from settings: the first is due `firstDueDays` after billing starts, the rest every
 *      `installmentGapDays`.
 * @req I.1, I.2
 */
export function installmentPlan(
  totalVnd: number,
  start: Date,
  settings: Pick<TuitionSettingsData, "installmentCount" | "firstDueDays" | "installmentGapDays">,
): PlannedInstallment[] {
  return splitAmount(totalVnd, settings.installmentCount).map((amountVnd, index) => ({
    seq: index + 1,
    amountVnd,
    dueOn: addDays(start, settings.firstDueDays + index * settings.installmentGapDays),
  }));
}

/** [VI] Trạng thái một đợt. / [EN] An installment state. */
export type InstallmentState = "paid" | "partial" | "due" | "overdue";

/**
 * [VI] Trạng thái đợt vào ngày `today`: đã đóng đủ, quá hạn (hạn trước hôm nay mà còn thiếu), đóng một phần, chờ đóng.
 * [EN] An installment's state on `today`: paid, overdue (due before today and short), partial, or due.
 * @req I.3, I.4
 */
export function installmentState(
  row: { amountVnd: number; paidVnd: number; dueOn: Date },
  today: Date,
): InstallmentState {
  if (row.paidVnd >= row.amountVnd) return "paid";
  if (row.dueOn.getTime() < today.getTime()) return "overdue";
  return row.paidVnd > 0 ? "partial" : "due";
}

/** [VI] Trạng thái khoản thu để hiện. / [EN] A charge state for display. */
export type ChargeState = "open" | "overdue" | "paid" | "void";

/**
 * [VI] Trạng thái khoản thu: đã hủy, đã đóng đủ, quá hạn (có đợt quá hạn), còn nợ.
 * [EN] A charge's state: void, paid, overdue (some installment overdue), or open.
 * @req I.2, I.4
 */
export function chargeState(
  charge: { status: "OPEN" | "PAID" | "VOID" },
  installments: readonly { amountVnd: number; paidVnd: number; dueOn: Date }[],
  today: Date,
): ChargeState {
  if (charge.status === "VOID") return "void";
  if (charge.status === "PAID") return "paid";
  return installments.some((row) => installmentState(row, today) === "overdue")
    ? "overdue"
    : "open";
}

/** [VI] Loại giảm giá (I.1). / [EN] Discount kinds (I.1). */
export const DISCOUNT_KINDS = ["PAY_ONCE", "SIBLING", "RETURNING", "PROMO", "OTHER"] as const;
/** [VI] Một loại giảm giá. / [EN] A discount kind. */
export type DiscountKindId = (typeof DISCOUNT_KINDS)[number];
/**
 * [VI] Loại giảm có thể thấy trên khoản thu: thêm "Tất toán khi rời lớp" do hệ thống ghi (G2-21), không chọn tay.
 * [EN] Discount kinds seen on a charge: adds the system-written settlement (G2-21), never picked by hand.
 */
export type ChargeDiscountKindId = DiscountKindId | "SETTLEMENT";

/**
 * [VI] Kiểm chuỗi có phải loại giảm giá không. / [EN] Whether a string is a discount kind.
 * @req I.1
 */
export function isDiscountKind(value: string): value is DiscountKindId {
  return (DISCOUNT_KINDS as readonly string[]).includes(value);
}

/**
 * [VI] Giáo vụ tự áp được không: tổng giảm (cũ + mới) không vượt `maxPercent`% giá gốc.
 * [EN] Whether staff may apply it alone: total discount (old + new) stays within `maxPercent`% of the list price.
 * @req I.1, I.2
 */
export function withinStaffLimit(input: {
  listPriceVnd: number;
  discountVnd: number;
  addVnd: number;
  maxPercent: number;
}): boolean {
  return (input.discountVnd + input.addVnd) * 100 <= input.listPriceVnd * input.maxPercent;
}

/** [VI] Đợt cần để trải giảm giá. / [EN] An installment as needed to spread a discount. */
export interface SpreadRow {
  id: string;
  seq: number;
  amountVnd: number;
  paidVnd: number;
}

/**
 * [VI] Trải giảm giá vào phần chưa đóng, từ đợt cuối ngược lên (đợt gần hạn giữ nguyên lâu nhất). Trả số tiền mới của
 *      các đợt bị đổi; vượt phần chưa đóng thì null.
 * [EN] Spreads a discount over the unpaid parts, from the last installment backwards (the nearest due date changes
 *      last). Returns the new amounts of changed installments; null when it exceeds what is unpaid.
 * @req I.2
 */
export function spreadDiscount(
  rows: readonly SpreadRow[],
  discountVnd: number,
): Map<string, number> | null {
  const unpaid = rows.reduce((sum, row) => sum + Math.max(0, row.amountVnd - row.paidVnd), 0);
  if (discountVnd <= 0 || discountVnd > unpaid) return null;
  const changed = new Map<string, number>();
  let left = discountVnd;
  for (const row of [...rows].sort((a, b) => b.seq - a.seq)) {
    if (left === 0) break;
    const take = Math.min(left, Math.max(0, row.amountVnd - row.paidVnd));
    if (take === 0) continue;
    changed.set(row.id, row.amountVnd - take);
    left -= take;
  }
  return changed;
}

/** [VI] Lỗi khi ghi nhận tiền. / [EN] Payment input issues. */
export type PaymentIssue = "amount_invalid" | "too_much" | "already_paid";

/**
 * [VI] Kiểm số tiền đóng vào một đợt: số nguyên dương, không vượt phần còn thiếu.
 * [EN] Checks an amount paid into one installment: a positive integer, at most what is still owed.
 * @req I.2
 */
export function paymentIssue(
  row: { amountVnd: number; paidVnd: number },
  amountVnd: number | null,
): PaymentIssue | null {
  const remaining = row.amountVnd - row.paidVnd;
  if (remaining <= 0) return "already_paid";
  if (amountVnd === null || !Number.isSafeInteger(amountVnd) || amountVnd <= 0) {
    return "amount_invalid";
  }
  return amountVnd > remaining ? "too_much" : null;
}

/** [VI] Lỗi khi gia hạn. / [EN] Extension issues. */
export type ExtensionIssue = "date_invalid" | "not_later" | "past" | "too_far" | "already_paid";

/**
 * [VI] Kiểm hạn mới khi gia hạn: phải sau hạn cũ, không trước hôm nay, không quá 180 ngày tới; đợt đã đóng đủ thì thôi.
 * [EN] Checks a new due date: after the old one, not before today, within 180 days; a paid installment cannot move.
 * @req I.2, I.4
 */
export function extensionIssue(
  row: { amountVnd: number; paidVnd: number; dueOn: Date },
  next: Date | null,
  today: Date,
): ExtensionIssue | null {
  if (row.paidVnd >= row.amountVnd) return "already_paid";
  if (!next) return "date_invalid";
  if (next.getTime() <= row.dueOn.getTime()) return "not_later";
  if (next.getTime() < today.getTime()) return "past";
  if (next.getTime() > addDays(today, TUITION_LIMITS.maxExtendDays).getTime()) return "too_far";
  return null;
}

/**
 * [VI] Số biên nhận in ra: 12 → "BN-000012". / [EN] The printed receipt number: 12 → "BN-000012".
 * @req I.2, I.3
 */
export function receiptCode(number: number): string {
  return `BN-${String(number).padStart(6, "0")}`;
}

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"] as const;
/** [VI] Đơn vị theo nhóm 3 chữ số; học phí không bao giờ tới nghìn tỷ. / [EN] Group scales, up to billions. */
const SCALES = ["", "nghìn", "triệu", "tỷ"] as const;

function digit(n: number): string {
  return DIGITS[n] ?? "";
}

/**
 * [VI] Đọc một nhóm 3 chữ số; `full` = không phải nhóm đầu nên đọc cả "không trăm", "linh".
 * [EN] Reads one 3-digit group; `full` = not the leading group, so "không trăm" and "linh" are spoken.
 */
function readGroup(value: number, full: boolean): string[] {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const units = value % 10;
  const words: string[] = [];
  if (hundreds > 0 || full) words.push(digit(hundreds), "trăm");
  if (tens === 0) {
    if (units > 0 && words.length > 0) words.push("linh");
  } else if (tens === 1) {
    words.push("mười");
  } else {
    words.push(digit(tens), "mươi");
  }
  if (units === 1 && tens >= 2) words.push("mốt");
  else if (units === 5 && tens >= 1) words.push("lăm");
  else if (units > 0) words.push(digit(units));
  return words;
}

/**
 * [VI] Đọc số tiền bằng chữ cho biên nhận: 2400000 → "Hai triệu bốn trăm nghìn đồng". Hỗ trợ tới dưới nghìn tỷ.
 * [EN] Reads an amount in Vietnamese words for receipts: 2400000 → "Hai triệu bốn trăm nghìn đồng". Up to below a
 *      thousand billion.
 * @req I.2, I.3
 */
export function vndInWords(amountVnd: number): string {
  const value = Math.max(0, Math.floor(amountVnd));
  if (value === 0) return "Không đồng";
  const groups: number[] = [];
  for (let rest = value; rest > 0; rest = Math.floor(rest / 1000)) groups.push(rest % 1000);
  const words: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index] ?? 0;
    if (group === 0) continue;
    words.push(...readGroup(group, index < groups.length - 1), SCALES[index] ?? "");
  }
  const text = [...words.filter(Boolean), "đồng"].join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ───────────── Tất toán khi rời lớp, hoàn phí (R, G2-21) / Settlement and refunds ─────────────

/** [VI] Loại bút toán số dư. / [EN] A balance entry kind. */
export type BalanceEntryKindId =
  | "TRANSFER_CREDIT"
  | "TRANSFER_USE"
  | "RESERVATION_HOLD"
  | "RESUME_USE"
  | "WITHDRAWAL_CREDIT"
  | "REFUND_PAID"
  | "CANCELLATION_FEE"
  | "EXPIRY_KEEP"
  | "EXPIRY_CANCEL";

/** [VI] Dữ kiện để tất toán một khoản thu. / [EN] Facts to settle one charge. */
export interface SettlementFacts {
  /** [VI] Số phải đóng hiện tại (sau giảm giá). / [EN] Current amount due (after discounts). */
  amountVnd: number;
  paidVnd: number;
  /** [VI] Số buổi của lượt học tính từ ngày bắt đầu tính phí. / [EN] Sessions billed since the billing start. */
  plannedSessions: number;
  /** [VI] Số buổi đã qua (đã học hoặc đã diễn ra). / [EN] Sessions already held. */
  usedSessions: number;
}

/** [VI] Kết quả tất toán. / [EN] A settlement. */
export interface Settlement {
  /** [VI] Đơn giá một buổi = số phải đóng / số buổi, làm tròn đồng. / [EN] Per-session price, rounded to the dong. */
  sessionPriceVnd: number;
  /** [VI] Phần đã dùng = đơn giá × buổi đã qua, không vượt số phải đóng. / [EN] Used part, capped at the amount. */
  consumedVnd: number;
  /** [VI] Tiền đã đóng dư so với phần đã dùng → vào số dư. / [EN] Paid beyond the used part → to the balance. */
  creditVnd: number;
  /** [VI] Còn nợ phần đã dùng mà chưa đóng. / [EN] Still owed for the used part. */
  owedVnd: number;
  /** [VI] Số cần giảm để khoản thu chỉ còn max(đã đóng, đã dùng). / [EN] Reduction so the charge keeps max(paid, used). */
  reduceVnd: number;
  /** [VI] Số buổi còn lại chưa học. / [EN] Sessions not yet held. */
  sessionsRemaining: number;
}

/**
 * [VI] Tất toán một khoản thu khi HV rời lớp giữa khóa (chuyển lớp, bảo lưu, nghỉ học). Ví dụ học phí 2.400.000đ cho
 *      24 buổi, đã đóng 1.200.000đ, đã học 8 buổi → đơn giá 100.000đ, đã dùng 800.000đ, dư 400.000đ vào số dư, khoản
 *      thu giảm 1.200.000đ để chỉ còn 1.200.000đ (đúng số đã đóng).
 * [EN] Settles a charge when a student leaves mid-course (transfer, reservation, withdrawal). Example: 2,400,000đ for
 *      24 sessions, 1,200,000đ paid, 8 sessions held → 100,000đ a session, 800,000đ used, 400,000đ to the balance,
 *      the charge shrinks by 1,200,000đ to exactly what was paid.
 * @req R
 */
export function settlementOf(facts: SettlementFacts): Settlement {
  const planned = Math.max(0, facts.plannedSessions);
  const used = Math.min(planned, Math.max(0, facts.usedSessions));
  const sessionPriceVnd = planned === 0 ? 0 : Math.round(facts.amountVnd / planned);
  const consumedVnd = planned === 0 ? 0 : Math.min(facts.amountVnd, sessionPriceVnd * used);
  const keep = Math.max(facts.paidVnd, consumedVnd);
  return {
    sessionPriceVnd,
    consumedVnd,
    creditVnd: Math.max(0, facts.paidVnd - consumedVnd),
    owedVnd: Math.max(0, consumedVnd - facts.paidVnd),
    reduceVnd: Math.max(0, facts.amountVnd - keep),
    sessionsRemaining: planned - used,
  };
}

/** [VI] Gợi ý hoàn phí. / [EN] A refund suggestion. */
export interface RefundSuggestion {
  /** [VI] Tiền chưa dùng = đã đóng − buổi đã học × đơn giá. / [EN] Unused money = paid − held × price. */
  baseVnd: number;
  feeVnd: number;
  suggestedVnd: number;
}

/**
 * [VI] Gợi ý hoàn phí (R): đã đóng − (số buổi đã học × đơn giá buổi) − phí hủy theo %. Ví dụ dư 400.000đ, phí 10% →
 *      phí 40.000đ, gợi ý hoàn 360.000đ.
 * [EN] Refund suggestion (R): paid − (sessions held × session price) − the cancellation fee %. Example: 400,000đ unused,
 *      10% fee → 40,000đ fee, 360,000đ suggested.
 * @req R
 */
export function refundSuggestion(unusedVnd: number, feePercent: number): RefundSuggestion {
  const baseVnd = Math.max(0, Math.round(unusedVnd));
  const pct = Math.min(100, Math.max(0, feePercent));
  const feeVnd = Math.round((baseVnd * pct) / 100);
  return { baseVnd, feeVnd, suggestedVnd: baseVnd - feeVnd };
}

/**
 * [VI] Số phiếu hoàn in ra: 12 → "HT-000012". / [EN] The printed refund slip number: 12 → "HT-000012".
 * @req R
 */
export function refundCode(number: number): string {
  return `HT-${String(number).padStart(6, "0")}`;
}

/** [VI] Giờ VN lệch UTC (+7, không đổi giờ mùa hè). / [EN] Vietnam's UTC offset (+7, no daylight saving). */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * [VI] Đếm buổi của một lượt học: chỉ buổi chưa báo nghỉ, bắt đầu từ ngày `from` (ngày VN, lưu 0h UTC); "đã qua" là
 *      buổi bắt đầu trước hoặc đúng `at`.
 * [EN] Counts an enrollment's sessions: only sessions still on, starting on or after the VN day `from` (stored as UTC
 *      midnight); "used" means started at or before `at`.
 * @req R
 */
export function sessionCounts(
  rows: readonly { status: string; startsAt: Date }[],
  from: Date,
  at: Date,
): { planned: number; used: number } {
  const start = from.getTime() - VN_OFFSET_MS;
  let planned = 0;
  let used = 0;
  for (const row of rows) {
    if (row.status !== "SCHEDULED" || row.startsAt.getTime() < start) continue;
    planned += 1;
    if (row.startsAt.getTime() <= at.getTime()) used += 1;
  }
  return { planned, used };
}
