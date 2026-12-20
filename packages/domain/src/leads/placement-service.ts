/**
 * [VI] Test xếp lớp (mục Q, G2B-03), chỉ Chủ TT và Giáo vụ (`lead.manage`):
 *      - Ghi kết quả: điểm từng kỹ năng, trình độ đề xuất (gợi ý theo điểm, người test chốt), ghi chú. Lead chưa test
 *        chuyển sang "Đã test/học thử"; ghi kết quả tính là một lần liên hệ.
 *      - Xem các lần test (mới nhất trước) và gợi ý lớp: lớp đang tuyển/đang học, đúng trình độ của lần test mới nhất,
 *        còn chỗ, chưa kết thúc.
 *      Audit `lead.placementTested` chỉ ghi trình độ, không ghi điểm chi tiết hay ghi chú.
 * [EN] Placement tests (section Q, G2B-03), owners and staff only (`lead.manage`):
 *      - Record a result: per-skill scores, the recommended level (suggested from scores, settled by the tester), a
 *        note. An untested lead moves to "tested/tried"; recording counts as a contact.
 *      - See the tests (newest first) and class suggestions: recruiting/active classes at the latest test's level,
 *        with seats, not yet over.
 *      The `lead.placementTested` audit holds only the level, never detailed scores or notes.
 * @req Q, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import { classesForLevel, type LevelClassSuggestion } from "../classes";
import { vnToday } from "../kernel/vn";
import {
  averageScore,
  parsePlacementInput,
  PLACEMENT_LIMITS,
  statusAfterTest,
  type PlacementFieldIssue,
  type PlacementInput,
  type PlacementLevelId,
  type PlacementScores,
} from "./placement-rules";
import * as repo from "./repo";
import type { LeadStatusId } from "./rules";
import type { LeadsDeps } from "./service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "lead.manage").allowed;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

/** [VI] Một lần test để hiển thị. / [EN] One test for display. */
export interface PlacementView {
  id: string;
  scores: PlacementScores;
  average: number | null;
  level: PlacementLevelId;
  note: string | null;
  testedAt: Date;
  testerName: string | null;
}

/** [VI] Khối test xếp lớp của một lead. / [EN] A lead's placement block. */
export interface PlacementOverview {
  tests: PlacementView[];
  /** [VI] Lớp gợi ý theo lần test mới nhất. / [EN] Classes suggested from the latest test. */
  classes: LevelClassSuggestion[];
}

/**
 * [VI] Các lần test (mới nhất trước, tối đa 10) và lớp gợi ý theo lần mới nhất. Không có quyền hoặc id sai thì null.
 * [EN] The tests (newest first, at most 10) and classes suggested from the latest. Null without permission or for a
 *      bad id.
 * @req Q, 7
 */
export async function placementOverview(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
): Promise<PlacementOverview | null> {
  const now = deps.now();
  if (!mayManage(session, now) || !UUID_RE.test(leadId)) return null;
  const rows = await repo.placementsOfLead(deps.db, leadId, PLACEMENT_LIMITS.history);
  const names = await userDisplayNames(
    deps.db,
    rows.map((row) => row.testerId),
  );
  const tests = rows.map((row) => {
    const scores: PlacementScores = {
      listening: row.listening,
      speaking: row.speaking,
      reading: row.reading,
      writing: row.writing,
    };
    return {
      id: row.id,
      scores,
      average: averageScore(scores),
      level: row.recommendedLevel,
      note: row.note,
      testedAt: row.testedAt,
      testerName: names.get(row.testerId) ?? null,
    };
  });
  const latest = tests[0];
  const classes = latest ? await classesForLevel(deps.db, latest.level, vnToday(now)) : [];
  return { tests, classes };
}

/** [VI] Kết quả ghi test. / [EN] Recording outcome. */
export type RecordPlacementResult =
  | { ok: true; testId: string; movedTo: LeadStatusId | null }
  | { ok: false; reason: "forbidden" | "not_found" | "locked" }
  | {
      ok: false;
      reason: "invalid";
      errors: Partial<Record<keyof PlacementInput, PlacementFieldIssue>>;
    };

/**
 * [VI] Ghi kết quả test xếp lớp. Lead đã đăng ký thì khóa. Lead "Mới"/"Đã liên hệ"/"Hẹn test/học thử" chuyển sang "Đã
 *      test/học thử", lead khác chỉ ghi lần liên hệ. Audit `lead.placementTested` (trình độ) và `lead.statusChanged`.
 * [EN] Records a placement result. Enrolled leads are locked. "New"/"contacted"/"scheduled" leads move to
 *      "tested/tried"; others just record a contact. Audits `lead.placementTested` (level) and `lead.statusChanged`.
 * @req Q, 8.1
 */
export async function recordPlacementTest(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
  input: PlacementInput,
): Promise<RecordPlacementResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const lead = UUID_RE.test(leadId) ? await repo.findLead(deps.db, leadId) : null;
  if (!lead) return { ok: false, reason: "not_found" };
  if (lead.status === "ENROLLED") return { ok: false, reason: "locked" };
  const parsed = parsePlacementInput(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const { scores, level, note } = parsed.value;
  const movedTo = statusAfterTest(lead.status);
  const saved = await deps.transact(async (tx) => {
    const created = await repo.insertPlacement(tx, {
      leadId: lead.id,
      ...scores,
      recommendedLevel: level,
      note,
      testedAt: now,
      testerId: session.user.id,
    });
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.placementTested",
      resource: { type: "Lead", id: lead.id },
      metadata: { level, testId: created.id },
    });
    const moved =
      movedTo !== null &&
      (await repo.setLeadStatus(tx, lead.id, {
        from: lead.status,
        to: movedTo,
        lostReason: null,
        at: now,
      })) === 1;
    if (moved) {
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "lead.statusChanged",
        resource: { type: "Lead", id: lead.id },
        metadata: { from: lead.status, to: movedTo },
      });
    } else {
      await repo.touchLead(tx, lead.id, now);
    }
    return { id: created.id, moved };
  });
  return { ok: true, testId: saved.id, movedTo: saved.moved ? movedTo : null };
}
