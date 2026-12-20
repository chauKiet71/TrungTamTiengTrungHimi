/**
 * [VI] Test chữ của điểm số (G6-01): đường dẫn, viết điểm kiểu Việt, phần trăm, lỗi ô điểm, lời báo đủ mọi lý do.
 * [EN] Grade copy tests (G6-01): links, Vietnamese score formatting, percentages, cell errors, a notice for every reason.
 * @req 3G
 */
import { describe, expect, it } from "vitest";
import {
  formatScore,
  gradebookHref,
  noticeForGradeFailure,
  percentText,
  scoreIssueText,
  scoreLine,
  type GradeFailureReason,
} from "./grade-messages";

describe("grade messages", () => {
  it("builds gradebook links", () => {
    expect(gradebookHref("abc")).toBe("/diem/abc");
    expect(gradebookHref("abc", "t1")).toBe("/diem/abc?bai=t1");
  });

  it("writes scores the Vietnamese way", () => {
    expect(formatScore(8.5)).toBe("8,5");
    expect(formatScore(1000)).toBe("1000");
    expect(scoreLine(7.25, 10)).toBe("7,25/10");
    expect(scoreLine(null, 10)).toBe("—");
    expect(percentText(85)).toBe("85%");
    expect(percentText(null)).toBe("Chưa có điểm");
    expect(scoreIssueText("above_max", 300)).toBe("Điểm tối đa là 300.");
  });

  it("has a notice for every failure", () => {
    const reasons: GradeFailureReason[] = [
      "forbidden",
      "not_found",
      "closed",
      "invalid",
      "bad_entries",
      "unavailable",
    ];
    for (const reason of reasons)
      expect(noticeForGradeFailure(reason).title.length).toBeGreaterThan(5);
  });
});
