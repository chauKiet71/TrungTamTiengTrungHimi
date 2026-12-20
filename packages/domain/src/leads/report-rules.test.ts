/**
 * [VI] Test luật báo cáo tuyển sinh (G2B-06): khoảng thời gian, tỷ lệ chuyển đổi, nhóm theo nguồn/người phụ trách, lý do.
 * [EN] Enrolment report rule tests (G2B-06): periods, conversion rate, source/assignee groups, lost reasons.
 * @req Q, 7
 */
import { describe, expect, it } from "vitest";
import {
  buildEnrolmentReport,
  parseReportPeriod,
  reportSince,
  type ReportCountRow,
} from "./report-rules";

const row = (over: Partial<ReportCountRow>): ReportCountRow => ({
  source: "FACEBOOK",
  status: "NEW",
  lostReason: null,
  assigneeId: "a",
  count: 1,
  ...over,
});

describe("khoảng thời gian / periods", () => {
  it("parses known periods and falls back to 90 days", () => {
    expect(parseReportPeriod("30d")).toBe("30d");
    expect(parseReportPeriod("all")).toBe("all");
    expect(parseReportPeriod("7d")).toBe("90d");
    expect(parseReportPeriod(undefined)).toBe("90d");
  });

  it("computes the start instant, none for all time", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    expect(reportSince("30d", now)?.toISOString()).toBe("2026-11-20T00:00:00.000Z");
    expect(reportSince("all", now)).toBeNull();
  });
});

describe("gom báo cáo / building the report", () => {
  it("returns empty figures and every source when there are no leads", () => {
    const report = buildEnrolmentReport([]);
    expect(report.overall).toEqual({ total: 0, enrolled: 0, lost: 0, open: 0, rate: null });
    expect(report.bySource).toHaveLength(7);
    expect(report.byAssignee).toEqual([]);
    expect(report.lostReasons).toEqual([]);
  });

  it("counts conversion per source and overall", () => {
    const report = buildEnrolmentReport([
      row({ status: "ENROLLED", count: 2 }),
      row({ status: "LOST", lostReason: "PRICE" }),
      row({ status: "TRIED" }),
      row({ source: "ZALO", status: "ENROLLED" }),
    ]);
    expect(report.overall).toEqual({ total: 5, enrolled: 3, lost: 1, open: 1, rate: 0.6 });
    const facebook = report.bySource.find((item) => item.source === "FACEBOOK");
    expect(facebook).toMatchObject({ total: 4, enrolled: 2, rate: 0.5 });
    expect(report.bySource.find((item) => item.source === "TIKTOK")?.rate).toBeNull();
  });

  it("orders assignees by volume and puts the unassigned last", () => {
    const report = buildEnrolmentReport([
      row({ assigneeId: null, count: 9 }),
      row({ assigneeId: "b", count: 1 }),
      row({ assigneeId: "c", count: 3, status: "ENROLLED" }),
    ]);
    expect(report.byAssignee.map((item) => item.assigneeId)).toEqual(["c", "b", null]);
    expect(report.byAssignee[0]?.rate).toBe(1);
  });

  it("ranks lost reasons with their share, a missing reason counts as other", () => {
    const report = buildEnrolmentReport([
      row({ status: "LOST", lostReason: "SCHEDULE", count: 3 }),
      row({ status: "LOST", lostReason: "PRICE" }),
      row({ status: "LOST", lostReason: null }),
      row({ status: "ENROLLED", count: 0 }),
    ]);
    expect(report.lostReasons).toEqual([
      { reason: "SCHEDULE", count: 3, share: 0.6 },
      { reason: "PRICE", count: 1, share: 0.2 },
      { reason: "OTHER", count: 1, share: 0.2 },
    ]);
    expect(report.overall.total).toBe(5);
  });
});
