/**
 * [VI] Luật thuần cho học thử (mục Q, G2B-04): trạng thái và nhãn (đã hẹn, có đến, không đến), buổi nào gắn được
 *      (buổi chưa nghỉ, chưa bắt đầu, trong 30 ngày tới), khi nào GV ghi nhận xét (từ giờ vào lớp, buổi không nghỉ), kiểm
 *      form nhận xét (có đến phải có nhận xét, ≤ 1000 ký tự) và trạng thái lead tự chuyển.
 * [EN] Pure rules for trial lessons (section Q, G2B-04): statuses and labels (booked, attended, absent), which sessions
 *      can take a trial (not cancelled, not started, within 30 days), when the teacher may review (from the start
 *      time, session not cancelled), review validation (attended needs a comment, ≤ 1000 chars) and the automatic
 *      lead status.
 * @req Q
 */
import type { LeadStatusId } from "./rules";

/** [VI] Các trạng thái học thử. / [EN] Trial statuses. */
export const TRIAL_STATUSES = ["BOOKED", "ATTENDED", "ABSENT"] as const;
export type TrialStatusId = (typeof TRIAL_STATUSES)[number];

/** [VI] Nhãn trạng thái học thử. / [EN] Trial status labels. */
export const TRIAL_STATUS_LABEL: Readonly<Record<TrialStatusId, string>> = {
  BOOKED: "Đã hẹn học thử",
  ATTENDED: "Có đến học thử",
  ABSENT: "Không đến",
};

/** [VI] Giới hạn học thử. / [EN] Trial limits. */
export const TRIAL_LIMITS = {
  commentMax: 1000,
  /** [VI] Gắn được vào buổi trong bao nhiêu ngày tới. / [EN] How many days ahead a session can be picked. */
  daysAhead: 30,
  /** [VI] Số buổi tối đa đưa ra để chọn. / [EN] Session options shown at most. */
  options: 60,
  /** [VI] Số buổi học thử đang hẹn tối đa mỗi lead. / [EN] Booked trials per lead at most. */
  bookedPerLead: 3,
} as const;

/** [VI] Phần buổi học cần để xét. / [EN] The session fields the rules need. */
export interface TrialSessionFacts {
  status: "SCHEDULED" | "CANCELLED";
  startsAt: Date;
}

/**
 * [VI] Buổi có gắn học thử được không: chưa nghỉ, chưa bắt đầu, không quá 30 ngày tới.
 * [EN] Whether a session can take a trial: not cancelled, not started, at most 30 days ahead.
 * @req Q
 */
export function sessionOpenForTrial(session: TrialSessionFacts, now: Date): boolean {
  const horizon = now.getTime() + TRIAL_LIMITS.daysAhead * 24 * 60 * 60 * 1000;
  return (
    session.status === "SCHEDULED" &&
    session.startsAt.getTime() > now.getTime() &&
    session.startsAt.getTime() <= horizon
  );
}

/** [VI] Vì sao chưa ghi nhận xét được. / [EN] Why a review is not possible yet. */
export type TrialReviewBlocker = "cancelled" | "not_started";

/**
 * [VI] GV ghi nhận xét từ giờ vào lớp; buổi đã nghỉ thì không ghi. Trả null khi ghi được.
 * [EN] Teachers review from the start time; cancelled sessions take no review. Null when a review is allowed.
 * @req Q
 */
export function trialReviewBlocker(
  session: TrialSessionFacts,
  now: Date,
): TrialReviewBlocker | null {
  if (session.status === "CANCELLED") return "cancelled";
  return now.getTime() < session.startsAt.getTime() ? "not_started" : null;
}

/** [VI] Ô form nhận xét (chuỗi thô). / [EN] Review form fields (raw strings). */
export interface TrialReviewInput {
  /** [VI] "ATTENDED" hoặc "ABSENT". / [EN] "ATTENDED" or "ABSENT". */
  outcome: string;
  comment: string;
}

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type TrialReviewIssue = "required" | "too_long";

/** [VI] Kết quả kiểm form nhận xét. / [EN] Review validation result. */
export type TrialReviewParse =
  | { ok: true; value: { status: "ATTENDED" | "ABSENT"; comment: string | null } }
  | { ok: false; errors: Partial<Record<keyof TrialReviewInput, TrialReviewIssue>> };

/**
 * [VI] Kiểm form nhận xét: phải chọn có đến/không đến; có đến thì phải có nhận xét; nhận xét ≤ 1000 ký tự.
 * [EN] Validates a review: attended/absent is required; attended needs a comment; comments ≤ 1000 chars.
 * @req Q
 */
export function parseTrialReview(input: TrialReviewInput): TrialReviewParse {
  const errors: Partial<Record<keyof TrialReviewInput, TrialReviewIssue>> = {};
  const status = input.outcome === "ATTENDED" || input.outcome === "ABSENT" ? input.outcome : null;
  const comment = input.comment.trim().replace(/\r\n/g, "\n");
  if (!status) errors.outcome = "required";
  if (comment.length > TRIAL_LIMITS.commentMax) errors.comment = "too_long";
  else if (status === "ATTENDED" && comment.length === 0) errors.comment = "required";
  if (!status || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { status, comment: comment.length > 0 ? comment : null } };
}

/**
 * [VI] Gắn học thử: lead "Mới"/"Đã liên hệ" chuyển sang "Hẹn test/học thử"; trạng thái khác giữ nguyên (null).
 * [EN] Booking a trial moves "new"/"contacted" leads to "scheduled"; other statuses stay (null).
 * @req Q
 */
export function statusAfterTrialBooking(status: LeadStatusId): LeadStatusId | null {
  return status === "NEW" || status === "CONTACTED" ? "SCHEDULED" : null;
}

/**
 * [VI] GV ghi "có đến": lead chưa học thử chuyển sang "Đã test/học thử"; "không đến" không đổi trạng thái.
 * [EN] An "attended" review moves untried leads to "tested/tried"; "absent" changes nothing.
 * @req Q
 */
export function statusAfterTrialReview(
  status: LeadStatusId,
  outcome: "ATTENDED" | "ABSENT",
): LeadStatusId | null {
  if (outcome === "ABSENT") return null;
  return status === "NEW" || status === "CONTACTED" || status === "SCHEDULED" ? "TRIED" : null;
}

/**
 * [VI] Lead đã chốt (đăng ký hoặc không đăng ký) thì không gắn học thử mới.
 * [EN] Settled leads (enrolled or lost) take no new trial.
 * @req Q
 */
export function leadTakesTrial(status: LeadStatusId): boolean {
  return status !== "ENROLLED" && status !== "LOST";
}
