/**
 * [VI] Test chữ của điểm danh (G2-06): đường dẫn, tab, "trễ 3 giờ", màu và chữ tỷ lệ, dòng đếm, lời báo.
 * [EN] Attendance copy tests (G2-06): links, tabs, late wording, rate tone and text, count lines, notices.
 * @req 3F
 */
import { describe, expect, it } from "vitest";
import {
  attendanceHref,
  breakdownLine,
  confirmedText,
  countParam,
  lateLabel,
  MARK_LOOK,
  noticeForAttendanceFailure,
  presentLine,
  queueHref,
  queueTabOf,
  rateText,
  rateTone,
} from "./attendance-messages";

const counts = (over: Partial<Record<"present" | "late" | "excused" | "absent", number>>) => {
  const base = { present: 0, late: 0, excused: 0, absent: 0, ...over };
  return { ...base, total: base.present + base.late + base.excused + base.absent };
};

describe("attendance links and tabs", () => {
  it("builds the attendance and confirmation links", () => {
    expect(attendanceHref("abc")).toBe("/lich-hoc/abc/diem-danh");
    expect(queueHref("pending")).toBe("/quan-tri/xac-nhan-buoi");
    expect(queueHref("confirmed")).toBe("/quan-tri/xac-nhan-buoi?tab=da-xac-nhan");
    expect(queueTabOf("da-xac-nhan")).toBe("confirmed");
    expect(queueTabOf(undefined)).toBe("pending");
    expect(queueTabOf("bất kỳ")).toBe("pending");
  });
});

describe("attendance wording", () => {
  it("says how late attendance was taken", () => {
    expect(lateLabel(180)).toBe("trễ 3 giờ");
    expect(lateLabel(150)).toBe("trễ 2 giờ 30 phút");
    expect(lateLabel(3 * 24 * 60 + 5)).toBe("trễ 3 ngày");
  });

  it("colours attendance rates", () => {
    expect([rateTone(95), rateTone(90), rateTone(80), rateTone(60), rateTone(null)]).toEqual([
      "success",
      "success",
      "warning",
      "danger",
      "neutral",
    ]);
    expect(rateText(92)).toBe("92%");
    expect(rateText(null)).toBe("Chưa có buổi");
  });

  it("counts late students as present and lists absences", () => {
    const tally = counts({ present: 10, late: 2, excused: 1, absent: 2 });
    expect(presentLine(tally, 15)).toBe("12/15 có mặt");
    expect(breakdownLine(tally)).toBe("2 muộn · 1 vắng có phép · 2 vắng");
    expect(breakdownLine(counts({ present: 3 }))).toBe("Đủ cả lớp");
  });

  it("labels the 4 marks", () => {
    expect(Object.values(MARK_LOOK).map((look) => look.label)).toEqual([
      "Có mặt",
      "Đi muộn",
      "Vắng có phép",
      "Vắng không phép",
    ]);
  });

  it("explains failures and bulk results", () => {
    expect(noticeForAttendanceFailure("confirmed").title).toBe("Giáo vụ đã xác nhận buổi này.");
    expect(noticeForAttendanceFailure("not_taken").tone).toBe("warning");
    expect(noticeForAttendanceFailure("unavailable").tone).toBe("danger");
    expect(confirmedText(3, 0)).toBe("Đã xác nhận 3 buổi.");
    expect(confirmedText(2, 1)).toMatch(/^Đã xác nhận 2 buổi\. 1 buổi chưa đủ điều kiện/);
    expect([countParam("3"), countParam("-1"), countParam("x"), countParam(undefined)]).toEqual([
      3, 0, 0, 0,
    ]);
  });
});
