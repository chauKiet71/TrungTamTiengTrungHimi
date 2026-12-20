/**
 * [VI] Học thử (mục Q, G2B-04):
 *      - Chủ TT, Giáo vụ (`lead.manage`) gắn lead vào một buổi có sẵn trong lịch (chưa nghỉ, chưa bắt đầu, trong 30
 *        ngày tới; lớp đúng trình độ của lần test mới nhất đứng trước), hoặc bỏ học thử chưa có nhận xét. Gắn tính là
 *        một lần liên hệ; lead "Mới"/"Đã liên hệ" sang "Hẹn test/học thử". GV của buổi được báo trong tài khoản.
 *      - GV dạy lớp (`trialLesson.review`, cần dạy lớp) cùng Chủ TT, Giáo vụ xem người học thử của buổi: CHỈ có tên,
 *        không SĐT/email. Từ giờ vào lớp GV ghi có đến/không đến và nhận xét; "có đến" đưa lead sang "Đã test/học thử"
 *        và báo người phụ trách lead. Lối mở hồ sơ lead chỉ có với người có `lead.viewContact`.
 *      Lead không có tài khoản nên không vào chat. Audit chỉ ghi mã, không ghi tên hay nhận xét.
 * [EN] Trial lessons (section Q, G2B-04):
 *      - Owners and staff (`lead.manage`) attach a lead to an existing scheduled session (not cancelled, not started,
 *        within 30 days; classes at the latest test's level first), or remove a trial without a review. Booking counts
 *        as a contact; "new"/"contacted" leads move to "scheduled". The session's teacher is notified in-app.
 *      - The class's teachers (`trialLesson.review`, teaching the class) plus owners and staff see a session's trial
 *        guests: the name ONLY, no phone/email. From the start time the teacher records attended/absent and a
 *        comment; "attended" moves the lead to "tested/tried" and notifies its assignee. The link to the lead record
 *        is only given to `lead.viewContact` holders.
 *      Leads have no account, so they never reach chat. Audits hold ids only, never names or comments.
 * @req Q, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import { classesForLevel, classIdsOfTeacher, classNamesById } from "../classes";
import { isUniqueViolation, type DbClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { notify } from "../notifications";
import { findSession, sessionsBetween, sessionsByIds, type ScheduleSession } from "../schedule";
import { teacherBriefs, teacherIdOfUser } from "../teachers";
import * as repo from "./repo";
import { leadCode, type LeadStatusId } from "./rules";
import type { LeadsDeps } from "./service";
import {
  leadTakesTrial,
  parseTrialReview,
  sessionOpenForTrial,
  statusAfterTrialBooking,
  statusAfterTrialReview,
  TRIAL_LIMITS,
  trialReviewBlocker,
  type TrialReviewBlocker,
  type TrialReviewInput,
  type TrialReviewIssue,
  type TrialStatusId,
} from "./trial-rules";

const LEAD_PAGE = "/quan-tri/tuyen-sinh";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "lead.manage").allowed;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

/** [VI] "HH:MM" và "dd/mm" theo giờ VN. / [EN] Vietnam-time "HH:MM" and "dd/mm". */
function vnParts(at: Date): { clock: string; day: string } {
  const local = new Date(at.getTime() + VN_OFFSET_MS).toISOString();
  return { clock: local.slice(11, 16), day: `${local.slice(8, 10)}/${local.slice(5, 7)}` };
}

/** [VI] Buổi học dạng gọn để hiển thị. / [EN] A compact session for display. */
export interface TrialSessionBrief {
  sessionId: string;
  classId: string;
  className: string;
  lessonNo: number;
  startsAt: Date;
  endsAt: Date;
  online: boolean;
  room: string | null;
}

const briefOf = (row: ScheduleSession, names: Map<string, string>): TrialSessionBrief => ({
  sessionId: row.id,
  classId: row.classId,
  className: names.get(row.classId) ?? "—",
  lessonNo: row.lessonNo,
  startsAt: row.startsAt,
  endsAt: row.endsAt,
  online: row.online,
  room: row.room,
});

// ───────────── Phía Giáo vụ / Staff side ─────────────

/** [VI] Một buổi học thử trên trang lead. / [EN] One trial on the lead page. */
export interface TrialView extends TrialSessionBrief {
  id: string;
  status: TrialStatusId;
  teacherName: string | null;
  comment: string | null;
  reviewerName: string | null;
  reviewedAt: Date | null;
  sessionCancelled: boolean;
  /** [VI] Bỏ được (chưa có nhận xét). / [EN] Removable (no review yet). */
  canCancel: boolean;
}

/** [VI] Một buổi có thể chọn để học thử. / [EN] One session that can take the trial. */
export interface TrialOption extends TrialSessionBrief {
  /** [VI] Lớp đúng trình độ của lần test mới nhất. / [EN] The class matches the latest test's level. */
  levelMatch: boolean;
}

/** [VI] Khối học thử của một lead. / [EN] A lead's trial block. */
export interface TrialOverview {
  trials: TrialView[];
  options: TrialOption[];
  /** [VI] Gắn thêm được không (lead chưa chốt, chưa đủ 3 buổi đang hẹn). / [EN] Whether another trial fits. */
  canBook: boolean;
}

/**
 * [VI] Các buổi học thử của lead và các buổi có thể chọn. Không có quyền hoặc id sai thì null.
 * [EN] A lead's trials and the sessions to pick from. Null without permission or for a bad id.
 * @req Q, 7
 */
export async function trialOverview(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
): Promise<TrialOverview | null> {
  const now = deps.now();
  if (!mayManage(session, now) || !UUID_RE.test(leadId)) return null;
  const lead = await repo.findLead(deps.db, leadId);
  if (!lead) return null;
  const [rows, latest] = await Promise.all([
    repo.trialsOfLead(deps.db, leadId, 20),
    repo.placementsOfLead(deps.db, leadId, 1),
  ]);
  const booked = rows.filter((row) => row.status === "BOOKED").length;
  const canBook = leadTakesTrial(lead.status) && booked < TRIAL_LIMITS.bookedPerLead;
  const [sessions, upcoming, levelClasses] = await Promise.all([
    sessionsByIds(
      deps.db,
      rows.map((row) => row.sessionId),
    ),
    canBook
      ? sessionsBetween(deps.db, {
          from: now,
          to: new Date(now.getTime() + TRIAL_LIMITS.daysAhead * DAY_MS),
        })
      : Promise.resolve([]),
    canBook && latest[0]
      ? classesForLevel(deps.db, latest[0].recommendedLevel, vnToday(now))
      : Promise.resolve([]),
  ]);
  const taken = new Set(rows.map((row) => row.sessionId));
  const matching = new Set(levelClasses.map((c) => c.classId));
  const open = upcoming
    .filter((row) => sessionOpenForTrial(row, now) && !taken.has(row.id))
    .sort(
      (a, b) =>
        Number(matching.has(b.classId)) - Number(matching.has(a.classId)) ||
        a.startsAt.getTime() - b.startsAt.getTime(),
    )
    .slice(0, TRIAL_LIMITS.options);
  const byId = new Map(sessions.map((row) => [row.id, row]));
  const [names, teachers, reviewers] = await Promise.all([
    classNamesById(
      deps.db,
      [...sessions, ...open].map((row) => row.classId),
    ),
    teacherBriefs(
      deps.db,
      sessions.flatMap((row) => (row.teacherId ? [row.teacherId] : [])),
    ),
    userDisplayNames(
      deps.db,
      rows.map((row) => row.reviewedById),
    ),
  ]);
  const trials = rows.flatMap((row): TrialView[] => {
    const sessionRow = byId.get(row.sessionId);
    if (!sessionRow) return [];
    return [
      {
        ...briefOf(sessionRow, names),
        id: row.id,
        status: row.status,
        teacherName: sessionRow.teacherId
          ? (teachers.get(sessionRow.teacherId)?.fullName ?? null)
          : null,
        comment: row.comment,
        reviewerName: row.reviewedById ? (reviewers.get(row.reviewedById) ?? null) : null,
        reviewedAt: row.reviewedAt,
        sessionCancelled: sessionRow.status === "CANCELLED",
        canCancel: row.status === "BOOKED",
      },
    ];
  });
  const options = open.map((row) => ({
    ...briefOf(row, names),
    levelMatch: matching.has(row.classId),
  }));
  return { trials, options, canBook };
}

/** [VI] Kết quả gắn học thử. / [EN] Booking outcome. */
export type BookTrialResult =
  | { ok: true; trialId: string; movedTo: LeadStatusId | null }
  | {
      ok: false;
      reason: "forbidden" | "not_found" | "locked" | "session_closed" | "duplicate" | "limit";
    };

/**
 * [VI] Gắn lead vào một buổi học thử. Lead đã chốt thì khóa; buổi phải chưa nghỉ, chưa bắt đầu, trong 30 ngày; mỗi
 *      lead tối đa 3 buổi đang hẹn. Audit `lead.trialBooked` (mã buổi, mã học thử); báo GV của buổi.
 * [EN] Attaches a lead to a trial session. Settled leads are locked; the session must be open, not started and within
 *      30 days; at most 3 booked trials per lead. Audits `lead.trialBooked` (session and trial ids); notifies the
 *      session's teacher.
 * @req Q, 8.1
 */
export async function bookTrial(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
  sessionId: string,
): Promise<BookTrialResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const lead = UUID_RE.test(leadId) ? await repo.findLead(deps.db, leadId) : null;
  if (!lead) return { ok: false, reason: "not_found" };
  if (!leadTakesTrial(lead.status)) return { ok: false, reason: "locked" };
  const row = await findSession(deps.db, sessionId);
  if (!row || !sessionOpenForTrial(row, now)) return { ok: false, reason: "session_closed" };
  if ((await repo.countBookedTrials(deps.db, lead.id)) >= TRIAL_LIMITS.bookedPerLead) {
    return { ok: false, reason: "limit" };
  }
  const movedTo = statusAfterTrialBooking(lead.status);
  const [names, teachers] = await Promise.all([
    classNamesById(deps.db, [row.classId]),
    teacherBriefs(deps.db, row.teacherId ? [row.teacherId] : []),
  ]);
  const teacherUserId = row.teacherId ? teachers.get(row.teacherId)?.userId : undefined;
  try {
    const saved = await deps.transact(async (tx) => {
      const created = await repo.insertTrial(tx, {
        leadId: lead.id,
        sessionId: row.id,
        createdById: session.user.id,
      });
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "lead.trialBooked",
        resource: { type: "Lead", id: lead.id },
        metadata: { trialId: created.id, sessionId: row.id },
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
      if (teacherUserId && teacherUserId !== session.user.id) {
        const when = vnParts(row.startsAt);
        await notify(tx, {
          userIds: [teacherUserId],
          kind: "GENERAL",
          title: "Buổi học của bạn có người học thử",
          body: `${names.get(row.classId) ?? "Lớp"} · Bài ${String(row.lessonNo)} · ${when.clock} ngày ${when.day}. Mở trang điểm danh để xem tên và ghi nhận xét.`,
          href: `/lich-hoc/${row.id}/diem-danh`,
          dedupeKey: `trial-new:${created.id}`,
        });
      }
      return { id: created.id, moved };
    });
    return { ok: true, trialId: saved.id, movedTo: saved.moved ? movedTo : null };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "duplicate" };
    throw error;
  }
}

/** [VI] Kết quả bỏ học thử. / [EN] Removal outcome. */
export type CancelTrialResult =
  { ok: true; leadId: string } | { ok: false; reason: "forbidden" | "not_found" | "reviewed" };

/**
 * [VI] Bỏ buổi học thử chưa có nhận xét (đã có nhận xét thì giữ làm lịch sử). Audit `lead.trialCancelled`.
 * [EN] Removes a trial without a review (reviewed ones stay as history). Audits `lead.trialCancelled`.
 * @req Q, 8.1
 */
export async function cancelTrial(
  deps: LeadsDeps,
  session: SessionView,
  trialId: string,
): Promise<CancelTrialResult> {
  if (!mayManage(session, deps.now())) return { ok: false, reason: "forbidden" };
  const trial = UUID_RE.test(trialId) ? await repo.findTrial(deps.db, trialId) : null;
  if (!trial) return { ok: false, reason: "not_found" };
  const removed = await deps.transact(async (tx) => {
    if ((await repo.deleteBookedTrial(tx, trial.id)) === 0) return false;
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.trialCancelled",
      resource: { type: "Lead", id: trial.leadId },
      metadata: { trialId: trial.id, sessionId: trial.sessionId },
    });
    return true;
  });
  return removed ? { ok: true, leadId: trial.leadId } : { ok: false, reason: "reviewed" };
}

// ───────────── Phía GV / Teacher side ─────────────

/** [VI] Có được xem/nhận xét học thử của buổi không. / [EN] Whether the viewer may see/review the session's trials. */
async function mayReview(db: DbClient, session: SessionView, row: ScheduleSession, now: Date) {
  const actor = toActor(session, now);
  const teacherId = session.user.roles.includes("TEACHER")
    ? await teacherIdOfUser(db, session.user.id)
    : null;
  const teachesClass =
    teacherId !== null &&
    (row.teacherId === teacherId || (await classIdsOfTeacher(db, teacherId)).includes(row.classId));
  return {
    review: can(actor, "trialLesson.review", { teachesClass }).allowed,
    contact: can(actor, "lead.viewContact").allowed,
  };
}

/** [VI] Một người học thử như GV thấy: chỉ tên. / [EN] A trial guest as the teacher sees it: the name only. */
export interface TrialGuestView {
  trialId: string;
  fullName: string;
  status: TrialStatusId;
  comment: string | null;
  reviewedAt: Date | null;
  /** [VI] Chỉ có với người được xem liên hệ lead (Chủ TT, Giáo vụ). / [EN] Only for lead-contact viewers. */
  leadId: string | null;
}

/** [VI] Người học thử của một buổi. / [EN] A session's trial guests. */
export interface SessionTrialsView {
  guests: TrialGuestView[];
  /** [VI] null khi ghi nhận xét được. / [EN] Null when reviewing is allowed. */
  blocker: TrialReviewBlocker | null;
}

/**
 * [VI] Người học thử của buổi cho GV dạy lớp, Chủ TT, Giáo vụ: chỉ tên, không SĐT/email. Người khác nhận null.
 * [EN] A session's trial guests for the class's teachers, owners and staff: the name only, never phone/email. Anyone
 *      else gets null.
 * @req Q, 7
 */
export async function sessionTrials(
  deps: LeadsDeps,
  session: SessionView,
  sessionId: string,
): Promise<SessionTrialsView | null> {
  const now = deps.now();
  const row = await findSession(deps.db, sessionId);
  if (!row) return null;
  const rights = await mayReview(deps.db, session, row, now);
  if (!rights.review) return null;
  const rows = await repo.trialGuestsOf(deps.db, row.id);
  return {
    guests: rows.map((trial) => ({
      trialId: trial.id,
      fullName: trial.fullName,
      status: trial.status,
      comment: trial.comment,
      reviewedAt: trial.reviewedAt,
      leadId: rights.contact ? trial.leadId : null,
    })),
    blocker: trialReviewBlocker(row, now),
  };
}

/** [VI] Kết quả ghi nhận xét. / [EN] Review outcome. */
export type ReviewTrialResult =
  | { ok: true; sessionId: string; movedTo: LeadStatusId | null }
  | { ok: false; reason: "forbidden" | "not_found" | TrialReviewBlocker }
  | {
      ok: false;
      reason: "invalid";
      errors: Partial<Record<keyof TrialReviewInput, TrialReviewIssue>>;
    };

/**
 * [VI] GV (hoặc Chủ TT, Giáo vụ) ghi có đến/không đến và nhận xét, sửa lại được. "Có đến" đưa lead chưa học thử sang
 *      "Đã test/học thử". Audit `lead.trialReviewed` (kết quả); báo người phụ trách lead lần đầu có nhận xét.
 * [EN] The teacher (or an owner/staff) records attended/absent and a comment, editable later. "Attended" moves an
 *      untried lead to "tested/tried". Audits `lead.trialReviewed` (outcome); notifies the lead's assignee on the
 *      first review.
 * @req Q, 7, 8.1
 */
export async function reviewTrial(
  deps: LeadsDeps,
  session: SessionView,
  trialId: string,
  input: TrialReviewInput,
): Promise<ReviewTrialResult> {
  const now = deps.now();
  const trial = UUID_RE.test(trialId) ? await repo.findTrial(deps.db, trialId) : null;
  const row = trial ? await findSession(deps.db, trial.sessionId) : null;
  if (!trial || !row) return { ok: false, reason: "not_found" };
  const rights = await mayReview(deps.db, session, row, now);
  if (!rights.review) return { ok: false, reason: "not_found" };
  const blocker = trialReviewBlocker(row, now);
  if (blocker) return { ok: false, reason: blocker };
  const parsed = parseTrialReview(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const lead = await repo.findLead(deps.db, trial.leadId);
  if (!lead) return { ok: false, reason: "not_found" };
  const movedTo = statusAfterTrialReview(lead.status, parsed.value.status);
  const first = trial.reviewedAt === null;
  const moved = await deps.transact(async (tx) => {
    await repo.reviewTrialRow(tx, trial.id, {
      ...parsed.value,
      reviewedById: session.user.id,
      reviewedAt: now,
    });
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.trialReviewed",
      resource: { type: "Lead", id: lead.id },
      metadata: { trialId: trial.id, outcome: parsed.value.status },
    });
    const changed =
      movedTo !== null &&
      (await repo.setLeadStatus(tx, lead.id, {
        from: lead.status,
        to: movedTo,
        lostReason: null,
        at: now,
      })) === 1;
    if (changed) {
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "lead.statusChanged",
        resource: { type: "Lead", id: lead.id },
        metadata: { from: lead.status, to: movedTo },
      });
    }
    if (first && lead.assigneeId && lead.assigneeId !== session.user.id) {
      await notify(tx, {
        userIds: [lead.assigneeId],
        kind: "GENERAL",
        title: "Có nhận xét học thử",
        body: `GV đã ghi kết quả buổi học thử của lead ${leadCode(lead.number)}.`,
        href: `${LEAD_PAGE}/${lead.id}`,
        dedupeKey: `trial-review:${trial.id}`,
      });
    }
    return changed;
  });
  return { ok: true, sessionId: row.id, movedTo: moved ? movedTo : null };
}
