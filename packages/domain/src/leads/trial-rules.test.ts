/**
 * [VI] Test luật học thử (G2B-04): buổi gắn được, khi nào GV ghi nhận xét, kiểm form nhận xét, trạng thái lead tự chuyển.
 * [EN] Trial rule tests (G2B-04): which sessions take a trial, when teachers may review, review validation and the
 *      automatic lead status.
 * @req Q
 */
import { describe, expect, it } from "vitest";
import {
  leadTakesTrial,
  parseTrialReview,
  sessionOpenForTrial,
  statusAfterTrialBooking,
  statusAfterTrialReview,
  TRIAL_LIMITS,
  trialReviewBlocker,
} from "./trial-rules";

const NOW = new Date("2026-12-20T03:00:00Z");
const HOUR = 60 * 60 * 1000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

describe("sessionOpenForTrial", () => {
  it("takes scheduled future sessions within 30 days", () => {
    expect(sessionOpenForTrial({ status: "SCHEDULED", startsAt: at(2) }, NOW)).toBe(true);
    expect(sessionOpenForTrial({ status: "SCHEDULED", startsAt: at(30 * 24) }, NOW)).toBe(true);
  });

  it("refuses cancelled, started and far sessions", () => {
    expect(sessionOpenForTrial({ status: "CANCELLED", startsAt: at(2) }, NOW)).toBe(false);
    expect(sessionOpenForTrial({ status: "SCHEDULED", startsAt: NOW }, NOW)).toBe(false);
    expect(sessionOpenForTrial({ status: "SCHEDULED", startsAt: at(30 * 24 + 1) }, NOW)).toBe(
      false,
    );
  });
});

describe("trialReviewBlocker", () => {
  it("opens at the start time", () => {
    expect(trialReviewBlocker({ status: "SCHEDULED", startsAt: at(1) }, NOW)).toBe("not_started");
    expect(trialReviewBlocker({ status: "SCHEDULED", startsAt: NOW }, NOW)).toBeNull();
    expect(trialReviewBlocker({ status: "SCHEDULED", startsAt: at(-48) }, NOW)).toBeNull();
  });

  it("refuses cancelled sessions", () => {
    expect(trialReviewBlocker({ status: "CANCELLED", startsAt: at(-1) }, NOW)).toBe("cancelled");
  });
});

describe("parseTrialReview", () => {
  it("needs an outcome", () => {
    expect(parseTrialReview({ outcome: "", comment: "Tốt" })).toEqual({
      ok: false,
      errors: { outcome: "required" },
    });
  });

  it("needs a comment when the lead attended", () => {
    expect(parseTrialReview({ outcome: "ATTENDED", comment: "  " })).toEqual({
      ok: false,
      errors: { comment: "required" },
    });
  });

  it("allows an absent review without comment", () => {
    expect(parseTrialReview({ outcome: "ABSENT", comment: "" })).toEqual({
      ok: true,
      value: { status: "ABSENT", comment: null },
    });
  });

  it("trims comments and caps their length", () => {
    expect(
      parseTrialReview({ outcome: "ATTENDED", comment: "  Phát âm tốt\r\nCần luyện chữ " }),
    ).toEqual({
      ok: true,
      value: { status: "ATTENDED", comment: "Phát âm tốt\nCần luyện chữ" },
    });
    expect(
      parseTrialReview({ outcome: "ATTENDED", comment: "a".repeat(TRIAL_LIMITS.commentMax + 1) }),
    ).toEqual({ ok: false, errors: { comment: "too_long" } });
  });
});

describe("lead status moves", () => {
  it("booking moves new/contacted leads to scheduled", () => {
    expect(statusAfterTrialBooking("NEW")).toBe("SCHEDULED");
    expect(statusAfterTrialBooking("CONTACTED")).toBe("SCHEDULED");
    expect(statusAfterTrialBooking("SCHEDULED")).toBeNull();
    expect(statusAfterTrialBooking("TRIED")).toBeNull();
  });

  it("an attended review moves untried leads to tried, absence changes nothing", () => {
    expect(statusAfterTrialReview("SCHEDULED", "ATTENDED")).toBe("TRIED");
    expect(statusAfterTrialReview("NEW", "ATTENDED")).toBe("TRIED");
    expect(statusAfterTrialReview("TRIED", "ATTENDED")).toBeNull();
    expect(statusAfterTrialReview("SCHEDULED", "ABSENT")).toBeNull();
  });

  it("settled leads take no trial", () => {
    expect(leadTakesTrial("ENROLLED")).toBe(false);
    expect(leadTakesTrial("LOST")).toBe(false);
    expect(leadTakesTrial("TRIED")).toBe(true);
  });
});
