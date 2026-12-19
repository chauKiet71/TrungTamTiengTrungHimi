/**
 * [VI] Luật thuần của module academic (mục R, G2-20): quy định học vụ (mặc định, kiểm dữ liệu Chủ TT nhập) và điều kiện
 *      xếp học bù (đúng bài, khác lớp, còn chỗ, chưa bắt đầu, chưa vượt số buổi bù cho phép).
 * [EN] Pure rules of the academic module (section R, G2-20): the academic policy (defaults, validating what the owner
 *      enters) and make-up booking conditions (same lesson, other class, free seat, not started, within the allowance).
 * @req R
 */
import { z } from "zod";

/** [VI] Cách xử lý khi hết hạn bảo lưu. / [EN] What happens when a reservation expires. */
export const RESERVATION_EXPIRY_OUTCOMES = ["KEEP_BALANCE", "PARTIAL_REFUND", "CANCEL"] as const;

/** [VI] Một cách xử lý hết hạn bảo lưu. / [EN] One reservation-expiry outcome. */
export type ReservationExpiryOutcomeId = (typeof RESERVATION_EXPIRY_OUTCOMES)[number];

/** [VI] Quy định học vụ. / [EN] The academic policy. */
export interface AcademicPolicyData {
  /** [VI] Số buổi học bù tối đa của một HV trong một lớp. / [EN] Max make-ups per student per class. */
  makeupMaxPerCourse: number;
  /** [VI] Vắng không phép có được học bù không. / [EN] Whether unexcused absences may be made up. */
  makeupForUnexcused: boolean;
  /** [VI] Bảo lưu tối đa bao nhiêu tháng (G2-21). / [EN] Max reservation months (G2-21). */
  reservationMaxMonths: number;
  /** [VI] Phí hủy (% trên số tiền hoàn, G2-21). / [EN] Cancellation fee (% of the refund, G2-21). */
  cancellationFeePercent: number;
  /** [VI] Hết hạn bảo lưu thì làm gì (G2-21). / [EN] Reservation expiry outcome (G2-21). */
  reservationExpiry: ReservationExpiryOutcomeId;
}

/**
 * [VI] Mặc định khi Chủ TT chưa cài (Chốt tạm G2-20): 2 buổi bù mỗi lớp, chỉ vắng có phép, bảo lưu 6 tháng, phí hủy
 *      0%, hết hạn bảo lưu thì giữ số dư.
 * [EN] Defaults until the owner sets them (provisional G2-20): 2 make-ups per class, excused absences only, 6-month
 *      reservations, 0% fee, keep the balance on expiry.
 */
export const DEFAULT_ACADEMIC_POLICY: AcademicPolicyData = {
  makeupMaxPerCourse: 2,
  makeupForUnexcused: false,
  reservationMaxMonths: 6,
  cancellationFeePercent: 0,
  reservationExpiry: "KEEP_BALANCE",
};

/** [VI] Giới hạn của module. / [EN] Module limits. */
export const ACADEMIC_LIMITS = {
  /** [VI] Số buổi bù tối đa có thể cài. / [EN] Highest settable make-up allowance. */
  makeupMax: 10,
  /** [VI] Bảo lưu dài nhất có thể cài (tháng). / [EN] Longest settable reservation (months). */
  reservationMonthsMax: 24,
  /** [VI] Buổi vắng trong bấy nhiêu ngày gần nhất mới được xếp bù. / [EN] Absences this recent can be made up. */
  makeupWindowDays: 60,
  /** [VI] Chỉ gợi ý buổi bù trong bấy nhiêu ngày tới. / [EN] Only suggest make-ups this many days ahead. */
  lookaheadDays: 60,
  /** [VI] Gợi ý tối đa bấy nhiêu buổi cho mỗi lượt vắng. / [EN] Max candidates per absence. */
  candidatesPerAbsence: 5,
} as const;

/** [VI] Lỗi từng ô của form quy định. / [EN] Per-field policy issue. */
export type PolicyFieldIssue = "required" | "range";

/** [VI] Số nguyên trong [min, max]; ô trống là thiếu (không thành 0). / [EN] Integer in range; blank is missing, not 0. */
const Int = (min: number, max: number) =>
  z.preprocess(
    (value) => (value === "" || value === null ? undefined : value),
    z.coerce.number().int().min(min).max(max),
  );

const PolicySchema = z.object({
  makeupMaxPerCourse: Int(0, ACADEMIC_LIMITS.makeupMax),
  makeupForUnexcused: z.boolean(),
  reservationMaxMonths: Int(1, ACADEMIC_LIMITS.reservationMonthsMax),
  cancellationFeePercent: Int(0, 100),
  reservationExpiry: z.enum(RESERVATION_EXPIRY_OUTCOMES),
});

/**
 * [VI] Kiểm quy định Chủ TT nhập: số nguyên trong khoảng cho phép, cách xử lý hết hạn thuộc danh sách.
 * [EN] Validates the owner's policy input: integers within range, a known expiry outcome.
 * @req R
 */
export function parseAcademicPolicy(
  input: Record<string, unknown>,
):
  | { ok: true; data: AcademicPolicyData }
  | { ok: false; errors: Partial<Record<keyof AcademicPolicyData, PolicyFieldIssue>> } {
  const blank = (key: string) =>
    input[key] === undefined || input[key] === null || input[key] === "";
  const parsed = PolicySchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const errors: Partial<Record<keyof AcademicPolicyData, PolicyFieldIssue>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] as keyof AcademicPolicyData | undefined;
    if (key && !errors[key]) errors[key] = blank(key) ? "required" : "range";
  }
  return { ok: false, errors };
}

/** [VI] Dữ kiện để xét một lượt xếp bù. / [EN] Facts for one make-up booking. */
export interface MakeupFacts {
  now: Date;
  absent: { classId: string; courseId: string; lessonNo: number };
  target: {
    classId: string;
    courseId: string;
    lessonNo: number;
    status: "SCHEDULED" | "CANCELLED";
    startsAt: Date;
    seatsLeft: number;
  };
  /** [VI] Lớp HV đang học (không bù vào lớp mình). / [EN] The student's own classes. */
  ownClassIds: readonly string[];
  /** [VI] Số lượt bù còn hiệu lực của HV trong lớp vắng. / [EN] Live make-ups in the absent class. */
  used: number;
  limit: number;
}

/** [VI] Lý do không xếp được bù. / [EN] Why a make-up cannot be booked. */
export type MakeupBlocker = "same_class" | "different_lesson" | "started" | "full" | "limit";

/**
 * [VI] Xét một lượt xếp bù: buổi đích phải cùng khóa, cùng bài, ở lớp khác lớp HV đang học, chưa nghỉ, chưa bắt đầu,
 *      còn chỗ, và HV chưa dùng hết số buổi bù. Trả null khi được.
 * [EN] Checks one booking: the target must be the same course and lesson, in a class the student is not in, not
 *      cancelled, not started, with a free seat, and the student must have allowance left. Null when allowed.
 * @req R
 */
export function makeupBlocker(facts: MakeupFacts): MakeupBlocker | null {
  const { absent, target } = facts;
  if (target.classId === absent.classId || facts.ownClassIds.includes(target.classId)) {
    return "same_class";
  }
  if (target.courseId !== absent.courseId || target.lessonNo !== absent.lessonNo) {
    return "different_lesson";
  }
  if (target.status !== "SCHEDULED" || target.startsAt.getTime() <= facts.now.getTime()) {
    return "started";
  }
  if (facts.used >= facts.limit) return "limit";
  if (target.seatsLeft <= 0) return "full";
  return null;
}

/**
 * [VI] Số chỗ còn trống của buổi: sĩ số tối đa trừ HV đang học và HV đã xếp bù vào (không âm).
 * [EN] Free seats in a session: capacity minus enrolled students and make-up guests (never negative).
 * @req R
 */
export function seatsLeft(input: {
  maxStudents: number;
  enrolled: number;
  guests: number;
}): number {
  return Math.max(0, input.maxStudents - input.enrolled - input.guests);
}

// ───────────── Chuyển lớp, bảo lưu (R, G2-21) / Transfers and reservations ─────────────

/** [VI] Báo Giáo vụ trước khi hết hạn bảo lưu bao nhiêu ngày. / [EN] Days before expiry to remind staff. */
export const RESERVATION_REMIND_DAYS = 14;

/** [VI] Dữ kiện để báo giá chuyển lớp. / [EN] Facts to quote a transfer. */
export interface TransferFacts {
  /** [VI] Tiền chưa dùng ở lớp cũ (đã đóng dư). / [EN] Unused money from the old class (paid beyond use). */
  creditVnd: number;
  newTuitionVnd: number;
  /** [VI] Tổng số buổi của lớp mới. / [EN] All sessions of the new class. */
  newPlannedSessions: number;
  /** [VI] Số buổi lớp mới còn lại từ hôm nay. / [EN] The new class's sessions from today on. */
  newRemainingSessions: number;
}

/** [VI] Báo giá chuyển lớp. / [EN] A transfer quote. */
export interface TransferQuote {
  newSessionPriceVnd: number;
  /** [VI] Phí phần còn lại của lớp mới. / [EN] The cost of what is left of the new class. */
  newCostVnd: number;
  /** [VI] Lấy từ tiền chưa dùng để trả lớp mới. / [EN] Taken from the unused money for the new class. */
  useVnd: number;
  /** [VI] Lớp mới đắt hơn: khoản phải đóng thêm. / [EN] New class costs more: the top-up to pay. */
  topUpVnd: number;
  /** [VI] Lớp mới rẻ hơn: phần dư vào số dư. / [EN] New class costs less: what stays in the balance. */
  toBalanceVnd: number;
}

/**
 * [VI] Báo giá chuyển lớp (R): giá lớp mới = đơn giá buổi lớp mới × số buổi còn lại; lấy tiền chưa dùng của lớp cũ trả
 *      trước, thiếu thì đóng thêm, dư thì vào số dư. Ví dụ dư 400.000đ, lớp mới 3.000.000đ/30 buổi còn 6 buổi → giá
 *      600.000đ, đóng thêm 200.000đ.
 * [EN] Transfer quote (R): new cost = the new class's per-session price × sessions left; the old class's unused money
 *      pays first, any shortfall is a top-up, any surplus stays in the balance. Example: 400,000đ unused, new class
 *      3,000,000đ/30 sessions with 6 left → 600,000đ, 200,000đ top-up.
 * @req R
 */
export function transferQuote(facts: TransferFacts): TransferQuote {
  const planned = Math.max(0, facts.newPlannedSessions);
  const remaining = Math.min(planned, Math.max(0, facts.newRemainingSessions));
  const newSessionPriceVnd = planned === 0 ? 0 : Math.round(facts.newTuitionVnd / planned);
  const newCostVnd =
    planned === 0
      ? facts.newTuitionVnd
      : Math.min(facts.newTuitionVnd, newSessionPriceVnd * remaining);
  const credit = Math.max(0, facts.creditVnd);
  const useVnd = Math.min(credit, newCostVnd);
  return {
    newSessionPriceVnd,
    newCostVnd,
    useVnd,
    topUpVnd: newCostVnd - useVnd,
    toBalanceVnd: credit - useVnd,
  };
}

/**
 * [VI] Ngày hết hạn bảo lưu: cộng `months` tháng; ngày không có trong tháng đích thì lấy ngày cuối tháng (31/8 + 6 tháng
 *      → 28/2 hoặc 29/2).
 * [EN] Reservation expiry: adds `months` months; a day missing in the target month becomes its last day (31 Aug + 6
 *      months → 28/29 Feb).
 * @req R
 */
export function reservationExpiresOn(startsOn: Date, months: number): Date {
  const year = startsOn.getUTCFullYear();
  const month = startsOn.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(startsOn.getUTCDate(), lastDay)));
}

/** [VI] Lỗi khi nhập số tháng bảo lưu. / [EN] Reservation length issues. */
export type ReserveIssue = "months_invalid" | "too_long";

/**
 * [VI] Kiểm số tháng bảo lưu (số nguyên ≥ 1, không quá mức của quy định học vụ).
 * [EN] Checks the reservation length (a whole number ≥ 1, within the academic policy).
 * @req R
 */
export function reserveIssue(raw: string, maxMonths: number): ReserveIssue | null {
  const text = raw.trim();
  if (!/^\d{1,3}$/.test(text)) return "months_invalid";
  const months = Number(text);
  if (months < 1) return "months_invalid";
  return months > maxMonths ? "too_long" : null;
}

/**
 * [VI] Có cần nhắc Giáo vụ không: còn ≤ 14 ngày, chưa nhắc. / [EN] Whether to remind staff: ≤ 14 days left, not yet.
 * @req R
 */
export function needsExpiryReminder(input: {
  expiresOn: Date;
  today: Date;
  remindedAt: Date | null;
}): boolean {
  if (input.remindedAt) return false;
  const days = Math.round((input.expiresOn.getTime() - input.today.getTime()) / 86_400_000);
  return days >= 0 && days <= RESERVATION_REMIND_DAYS;
}

/** [VI] Cách xử lý hết hạn → giá trị trong sự kiện. / [EN] Expiry outcome → event value. */
export const EXPIRY_EVENT_OUTCOME = {
  KEEP_BALANCE: "keepBalance",
  PARTIAL_REFUND: "partialRefund",
  CANCEL: "cancel",
} as const satisfies Record<ReservationExpiryOutcomeId, string>;
