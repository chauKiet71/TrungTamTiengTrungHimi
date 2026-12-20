/**
 * [VI] Báo cáo tuyển sinh (mục Q, G2B-06): lead theo nguồn, tỷ lệ chuyển đổi theo nguồn và người phụ trách, lý do không
 *      đăng ký. Quyền `enrollmentReport.view`: Chủ TT xem toàn trung tâm; Giáo vụ chỉ được xem khi số liệu là của lead
 *      mình phụ trách, nên truy vấn của Giáo vụ luôn lọc theo chính họ (không có cách nào xem số của người khác). GV,
 *      HV nhận null (trang trả 404). Chỉ đọc, không ghi nhật ký.
 * [EN] Enrolment report (section Q, G2B-06): leads by source, conversion by source and assignee, lost reasons. Policy
 *      `enrollmentReport.view`: owners see the whole centre; staff may only see figures of leads assigned to them, so
 *      a staff query is always filtered to themselves (there is no way to read someone else's numbers). Teachers and
 *      students get null (the page 404s). Read-only, nothing is audited.
 * @req Q, 7
 */
import { can } from "@ttt/policy";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import * as repo from "./repo";
import {
  buildEnrolmentReport,
  reportSince,
  type EnrolmentReport,
  type ReportPeriod,
} from "./report-rules";
import type { LeadsDeps } from "./service";

/** [VI] Báo cáo kèm phạm vi và tên người phụ trách. / [EN] The report with its scope and assignee names. */
export interface EnrolmentReportView extends EnrolmentReport {
  period: ReportPeriod;
  /** [VI] "all" = toàn trung tâm, "mine" = chỉ lead của người xem. / [EN] Whole centre or the viewer's own leads. */
  scope: "all" | "mine";
  /** [VI] Tên hiển thị theo mã người phụ trách. / [EN] Display names by assignee id. */
  names: Record<string, string>;
}

/**
 * [VI] Đọc báo cáo tuyển sinh theo khoảng thời gian; null khi không có quyền.
 * [EN] Reads the enrolment report for a period; null without permission.
 * @req Q, 7
 */
export async function enrolmentReport(
  deps: LeadsDeps,
  session: SessionView,
  period: ReportPeriod,
): Promise<EnrolmentReportView | null> {
  const now = deps.now();
  const actor = toActor(session, now);
  let scope: "all" | "mine";
  if (can(actor, "enrollmentReport.view", { assignedToActor: false }).allowed) scope = "all";
  else if (can(actor, "enrollmentReport.view", { assignedToActor: true }).allowed) scope = "mine";
  else return null;

  const rows = await repo.reportCounts(
    deps.db,
    reportSince(period, now),
    scope === "mine" ? session.user.id : undefined,
  );
  const report = buildEnrolmentReport(rows);
  const names = await userDisplayNames(
    deps.db,
    report.byAssignee.map((item) => item.assigneeId),
  );
  return { ...report, period, scope, names: Object.fromEntries(names) };
}
