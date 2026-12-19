/**
 * [VI] Use case thời khóa biểu (3E, G2-05). Hai nhóm hàm:
 *      1. Cho module classes gọi trong transaction của nó (không tự kiểm quyền, classes đã kiểm): sinh và sửa buổi khi
 *         lưu lớp, đổi GV cho các buổi sắp tới, bỏ buổi khi lớp kết thúc/hủy, xem trước chỗ trùng.
 *      2. Cho admin (Chủ TT, Giáo vụ, quyền `schedule.manage`): báo nghỉ, dời buổi, xếp dạy bù. Có trùng GV/phòng thì trả
 *         danh sách chỗ trùng; người dùng xem rồi bấm "Vẫn lưu" (acceptClashes) mới lưu. Mỗi thao tác ghi audit; báo
 *         nghỉ và dời buổi phát `session.cancelled` / `session.rescheduled` (ADR-0003).
 *      Đọc lịch theo vai trò (ai thấy buổi nào) do classes ghép, vì cần biết lớp của GV/HV.
 * [EN] Timetable use cases (3E, G2-05). Two groups:
 *      1. For the classes module inside its own transaction (no permission check; classes did it): create and adjust
 *         sessions when a class is saved, set the teacher of upcoming sessions, drop sessions when a class ends or is
 *         cancelled, preview clashes.
 *      2. For admins (owners, staff, permission `schedule.manage`): cancel, move, schedule a make-up. Teacher/room clashes
 *         come back as a list; the user reviews it and presses "Save anyway" (acceptClashes) to save. Every action is
 *         audited; cancelling and moving emit `session.cancelled` / `session.rescheduled` (ADR-0003).
 *      Role-scoped reading (who sees which session) is composed by classes, which knows teachers' and students' classes.
 * @req 3E, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { toActor, type SessionView } from "../accounts";
import { emitEvent } from "../kernel/events";
import { isUniqueViolation, type DbClient, type Transact } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { daysOffBetween, shiftIsoDay } from "../holidays";
import * as repo from "./repo";
import {
  findClashes,
  isoDate,
  parseReason,
  parseSessionTime,
  planSessions,
  proposeMakeup,
  roomKeyOf,
  vnInstant,
  type Booking,
  type Clash,
  type ScheduleFieldIssue,
  type SessionTimeInput,
  type WeeklySlot,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface ScheduleDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/** [VI] Một buổi học như module trả ra. / [EN] One session as the module returns it. */
export type ScheduleSession = repo.SessionRow;

const Uuid = z.uuid();
const MAX_LESSONS = 300;
/** [VI] Xem trước ngày nghỉ bao xa khi đề xuất giờ. / [EN] How far ahead days off are read for suggestions. */
export const HOLIDAY_LOOKAHEAD_DAYS = 120;

// ───────────── 1. Cho classes / For classes ─────────────

/** [VI] Lịch của một lớp để sinh buổi. / [EN] A class's schedule, for planning sessions. */
export interface ClassPlan {
  /** [VI] Lớp chưa lưu thì để null (chỉ dùng để xem trước chỗ trùng). / [EN] Null for an unsaved class (preview only). */
  classId: string | null;
  slots: readonly WeeklySlot[];
  startsOn: Date;
  endsOn: Date;
  sessionCount: number;
  teacherId: string | null;
  online: boolean;
  room: string | null;
}

/** [VI] Kết quả sinh/sửa buổi. / [EN] Session sync outcome. */
export interface SyncResult {
  created: number;
  updated: number;
  removed: number;
  /** [VI] Số bài chưa xếp được vì hết ngày. / [EN] Lessons that did not fit before the end date. */
  unplaced: number;
}

/**
 * [VI] Tính việc cần làm để lịch buổi khớp với lịch lớp. Chỉ buổi thường, còn diễn ra, chưa dời tay và bắt đầu từ
 *      `notBefore` là được sửa; buổi khác (đã qua, đã nghỉ, dạy bù, đã dời) giữ nguyên và giữ luôn bài số của nó.
 * [EN] Works out what to change so the sessions match the class schedule. Only regular, live, never-moved sessions from
 *      `notBefore` on are adjusted; others (past, cancelled, make-ups, moved) stay, keeping their lesson numbers.
 */
function diffPlan(existing: readonly repo.SessionRow[], plan: ClassPlan, notBefore: Date) {
  const adjustable = existing.filter(
    (row) =>
      row.kind === "REGULAR" &&
      row.status === "SCHEDULED" &&
      row.movedFrom === null &&
      row.startsAt >= notBefore,
  );
  const adjustableIds = new Set(adjustable.map((row) => row.id));
  const held = new Set(
    existing
      .filter((row) => !adjustableIds.has(row.id) && row.kind === "REGULAR")
      .map((row) => row.lessonNo),
  );
  const count = Math.min(Math.max(plan.sessionCount, 0), MAX_LESSONS);
  const lessonNos = Array.from({ length: count }, (_, i) => i + 1).filter((no) => !held.has(no));
  const { planned, unplaced } = planSessions({
    slots: plan.slots,
    startsOn: plan.startsOn,
    endsOn: plan.endsOn,
    lessonNos,
    notBefore,
  });
  const room = plan.online ? null : plan.room;
  const fields = {
    teacherId: plan.teacherId,
    online: plan.online,
    room,
    roomKey: roomKeyOf(room),
  };
  const byLesson = new Map(adjustable.map((row) => [row.lessonNo, row]));
  const create: (typeof planned)[number][] = [];
  const update: { id: string; startsAt: Date; endsAt: Date }[] = [];
  for (const session of planned) {
    const match = byLesson.get(session.lessonNo);
    if (!match) {
      create.push(session);
      continue;
    }
    byLesson.delete(session.lessonNo);
    const same =
      match.startsAt.getTime() === session.startsAt.getTime() &&
      match.endsAt.getTime() === session.endsAt.getTime() &&
      match.teacherId === fields.teacherId &&
      match.online === fields.online &&
      match.room === fields.room;
    if (!same) update.push({ id: match.id, startsAt: session.startsAt, endsAt: session.endsAt });
  }
  return {
    planned,
    create,
    update,
    remove: [...byLesson.values()].map((row) => row.id),
    unplaced: unplaced.length,
    fields,
  };
}

/** [VI] Mốc "từ đâu" khi sinh buổi. / [EN] The planning start point. */
const planStart = (plan: ClassPlan, now: Date, fresh: boolean) =>
  fresh ? vnInstant(plan.startsOn, 0) : now;

/**
 * [VI] Sinh hoặc sửa các buổi của lớp cho khớp lịch lớp (gọi trong transaction của classes). Lớp mới (`fresh`) thì xếp từ
 *      ngày bắt đầu, kể cả ngày đã qua (để nhập lớp đang chạy); sửa lớp thì chỉ đụng các buổi từ lúc này. Buổi giữ nguyên
 *      mã khi chỉ đổi giờ (ghép theo bài số).
 * [EN] Creates or adjusts the class's sessions to match its schedule (inside the classes transaction). A new class
 *      (`fresh`) is planned from its start date, past days included (to record running classes); an edit only touches
 *      sessions from now on. Sessions keep their ids when only the time changes (matched by lesson number).
 * @req 3E
 */
export async function syncClassSessions(
  tx: repo.ScheduleDb,
  plan: ClassPlan & { classId: string },
  options: { now: Date; actorUserId: string; fresh?: boolean },
): Promise<SyncResult> {
  const existing = options.fresh ? [] : await repo.sessionsOfClass(tx, plan.classId);
  const diff = diffPlan(existing, plan, planStart(plan, options.now, options.fresh ?? false));
  await repo.deleteSessions(tx, diff.remove);
  for (const change of diff.update) {
    await repo.updatePlannedSession(tx, change.id, {
      startsAt: change.startsAt,
      endsAt: change.endsAt,
      ...diff.fields,
    });
  }
  // [VI] Buổi không đổi giờ nhưng đổi GV/phòng/hình thức cũng phải theo lớp. / [EN] Same time, new teacher/room/mode.
  await repo.insertSessions(
    tx,
    diff.create.map((session) => ({
      classId: plan.classId,
      lessonNo: session.lessonNo,
      kind: "REGULAR" as const,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      ...diff.fields,
      createdById: options.actorUserId,
    })),
  );
  return {
    created: diff.create.length,
    updated: diff.update.length,
    removed: diff.remove.length,
    unplaced: diff.unplaced,
  };
}

/** [VI] Buổi khác có thể trùng, trừ các buổi của lớp `exceptClassId`. / [EN] Possible clashes, minus one class. */
async function othersFor(
  db: repo.ScheduleDb,
  candidates: readonly Booking[],
  exceptClassId: string | null,
) {
  if (candidates.length === 0) return [];
  const from = new Date(Math.min(...candidates.map((c) => c.startsAt.getTime())));
  const to = new Date(Math.max(...candidates.map((c) => c.endsAt.getTime())));
  const rows = await repo.liveSessionsFor(db, {
    from,
    to,
    teacherIds: [...new Set(candidates.flatMap((c) => (c.teacherId ? [c.teacherId] : [])))],
    roomKeys: [...new Set(candidates.flatMap((c) => (c.roomKey ? [c.roomKey] : [])))],
  });
  return rows.filter((row) => row.classId !== exceptClassId);
}

/**
 * [VI] Chỗ trùng GV/phòng của một buổi dự kiến với mọi buổi còn diễn ra khác (G2-19: lọc giờ đề xuất).
 * [EN] Teacher/room clashes of one candidate with every other live session (G2-19: filters suggestions).
 * @req 3E, S
 */
export async function clashesOf(db: repo.ScheduleDb, candidate: Booking): Promise<Clash[]> {
  return findClashes([candidate], await othersFor(db, [candidate], null));
}

/**
 * [VI] Xem trước chỗ trùng nếu lưu lịch lớp này: các buổi sẽ xếp từ lúc này trở đi so với buổi của lớp khác (cùng GV
 *      hoặc cùng phòng). Buổi đã qua không cảnh báo.
 * [EN] Previews clashes if this class schedule were saved: sessions to be planned from now on, compared with other
 *      classes' sessions (same teacher or room). Past sessions raise no warning.
 * @req 3E
 */
export async function previewClassClashes(
  db: repo.ScheduleDb,
  plan: ClassPlan,
  now: Date,
): Promise<Clash[]> {
  const existing = plan.classId ? await repo.sessionsOfClass(db, plan.classId) : [];
  const diff = diffPlan(existing, plan, planStart(plan, now, plan.classId === null));
  const classId = plan.classId ?? "new";
  const candidates: Booking[] = diff.planned
    .filter((session) => session.endsAt > now)
    .map((session) => ({
      classId,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      teacherId: diff.fields.teacherId,
      roomKey: diff.fields.roomKey,
    }));
  return findClashes(candidates, await othersFor(db, candidates, plan.classId));
}

/**
 * [VI] Xem trước chỗ trùng nếu giao các buổi còn diễn ra của lớp (từ lúc này) cho GV `teacherId`.
 * [EN] Previews clashes if the class's live sessions (from now on) went to teacher `teacherId`.
 * @req 3E
 */
export async function previewTeacherClashes(
  db: repo.ScheduleDb,
  input: { classId: string; teacherId: string; now: Date },
): Promise<Clash[]> {
  const candidates: Booking[] = (await repo.sessionsOfClass(db, input.classId))
    .filter((row) => row.status === "SCHEDULED" && row.startsAt >= input.now)
    .map((row) => ({ ...row, teacherId: input.teacherId, roomKey: null }));
  return findClashes(candidates, await othersFor(db, candidates, input.classId));
}

/**
 * [VI] Giao các buổi còn diễn ra của lớp từ `from` cho GV mới (null = chưa có GV). Gọi trong transaction của classes.
 * [EN] Hands the class's live sessions from `from` on to the new teacher (null = none). Inside the classes transaction.
 * @req 3E
 */
export async function setClassTeacher(
  tx: repo.ScheduleDb,
  input: { classId: string; teacherId: string | null; from: Date },
): Promise<number> {
  return (await repo.setTeacherFrom(tx, input.classId, input.teacherId, input.from)).count;
}

/**
 * [VI] Bỏ các buổi của lớp từ `from` (lớp kết thúc sớm), hoặc mọi buổi khi không truyền `from` (lớp bị hủy).
 * [EN] Drops the class's sessions from `from` on (class ended early), or all of them without `from` (class cancelled).
 * @req 3E
 */
export async function dropClassSessions(
  tx: repo.ScheduleDb,
  input: { classId: string; from?: Date },
): Promise<number> {
  return (await repo.deleteClassSessions(tx, input.classId, input.from)).count;
}

/**
 * [VI] Mọi buổi của một lớp, theo giờ. / [EN] Every session of a class, by time.
 * @req 3E
 */
export function classSessions(db: repo.ScheduleDb, classId: string): Promise<ScheduleSession[]> {
  return repo.sessionsOfClass(db, classId);
}

/**
 * [VI] Các buổi trong một khoảng giờ theo bộ lọc (classes dùng để ghép lịch theo vai trò).
 * [EN] Sessions within a time range by filter (classes uses it to build role-scoped timetables).
 * @req 3E
 */
export function sessionsBetween(
  db: repo.ScheduleDb,
  filter: repo.RangeFilter,
): Promise<ScheduleSession[]> {
  if (filter.classIds?.length === 0) return Promise.resolve([]);
  return repo.sessionsInRange(db, filter);
}

/**
 * [VI] Một buổi theo mã (mã sai dạng thì null). / [EN] One session by id (null for malformed ids).
 * @req 3E
 */
export async function findSession(
  db: repo.ScheduleDb,
  id: string,
): Promise<ScheduleSession | null> {
  return Uuid.safeParse(id).success ? repo.findSession(db, id) : null;
}

/**
 * [VI] Nhiều buổi theo mã, sắp theo giờ (G2-06: danh sách buổi đã xác nhận). Mã sai dạng bị bỏ qua.
 * [EN] Several sessions by id, by start time (G2-06: confirmed sessions). Malformed ids are skipped.
 * @req 3E, 3F
 */
export async function sessionsByIds(
  db: repo.ScheduleDb,
  ids: readonly string[],
): Promise<ScheduleSession[]> {
  const valid = [...new Set(ids)].filter((id) => Uuid.safeParse(id).success);
  return valid.length === 0 ? [] : repo.sessionsByIds(db, valid);
}

// ───────────── 2. Cho admin / For admins ─────────────

/** [VI] Kết quả thao tác trên một buổi. / [EN] Outcome of an action on a session. */
export type SessionActionResult =
  | { ok: true; sessionId: string }
  | {
      ok: false;
      reason:
        | "forbidden"
        | "not_found"
        | "conflict"
        | "finished"
        | "not_cancelled"
        | "has_makeup"
        | "no_suggestion";
    }
  | { ok: false; reason: "invalid"; errors: Record<string, ScheduleFieldIssue> }
  | { ok: false; reason: "clashes"; clashes: Clash[] };

function primaryRole(session: SessionView): Role {
  const role = session.user.roles[0];
  if (!role) throw new Error("[schedule] phiên không có vai trò / session without a role");
  return role;
}

const auditActor = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: primaryRole(session),
});

/**
 * [VI] Người này có được xếp lịch, báo nghỉ, dạy bù không (ma trận mục 7: Chủ TT, Giáo vụ).
 * [EN] Whether this person may schedule, cancel and make up sessions (section 7 matrix: owners, staff).
 * @req 3E, 7
 */
export function mayManageSchedule(deps: Pick<ScheduleDeps, "now">, session: SessionView): boolean {
  return can(toActor(session, deps.now()), "schedule.manage").allowed;
}

/**
 * [VI] Báo nghỉ một buổi chưa kết thúc. Lý do chỉ lưu ở buổi và không đi theo sự kiện. Phát `session.cancelled` (cause
 *      `manual`): sau này notifications báo lớp, academic trả quyền học bù.
 * [EN] Cancels a session that has not ended. The reason stays on the session, never in the event. Emits
 *      `session.cancelled` (cause `manual`): notifications will tell the class, academic returns make-up rights.
 * @req 3E, R
 */
export async function cancelSession(
  deps: ScheduleDeps,
  session: SessionView,
  input: { sessionId: string; reason: string },
): Promise<SessionActionResult> {
  if (!mayManageSchedule(deps, session)) return { ok: false, reason: "forbidden" };
  const row = await findSession(deps.db, input.sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  const now = deps.now();
  if (row.status !== "SCHEDULED") return { ok: false, reason: "conflict" };
  if (row.endsAt <= now) return { ok: false, reason: "finished" };
  const reason = parseReason(input.reason);
  if (!reason.ok) return { ok: false, reason: "invalid", errors: reason.errors };
  return deps.transact(async (tx) => {
    const done = await repo.cancelSession(tx, row.id, {
      reason: reason.value,
      at: now,
      byId: session.user.id,
    });
    if (!done) return { ok: false as const, reason: "conflict" as const };
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "session.cancelled",
      resource: { type: "ClassSession", id: row.id },
      metadata: {
        classId: row.classId,
        lessonNo: row.lessonNo,
        startsAt: row.startsAt.toISOString(),
      },
    });
    await emitEvent(tx, {
      type: "session.cancelled",
      aggregateId: row.classId,
      payload: {
        sessionId: row.id,
        classId: row.classId,
        startsAt: row.startsAt.toISOString(),
        cause: "manual",
      },
      actor: { kind: "user", id: session.user.id },
      occurredAt: now,
    });
    return { ok: true as const, sessionId: row.id };
  });
}

/**
 * [VI] Dời một buổi chưa bắt đầu sang giờ (và phòng) khác. Trùng GV/phòng thì trả danh sách, chỉ lưu khi
 *      `acceptClashes`. Giữ giờ gốc để sửa lịch lớp không kéo buổi về chỗ cũ. Phát `session.rescheduled`.
 * [EN] Moves a session that has not started to another time (and room). Teacher/room clashes come back as a list and
 *      only save with `acceptClashes`. Keeps the original time so class edits leave it alone. Emits
 *      `session.rescheduled`.
 * @req 3E, S
 */
export async function moveSession(
  deps: ScheduleDeps,
  session: SessionView,
  input: { sessionId: string; time: SessionTimeInput; acceptClashes: boolean },
): Promise<SessionActionResult> {
  if (!mayManageSchedule(deps, session)) return { ok: false, reason: "forbidden" };
  const row = await findSession(deps.db, input.sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  return applyMove(deps, session, row, {
    time: input.time,
    acceptClashes: input.acceptClashes,
    cause: { kind: "manual" },
  });
}

/** [VI] Lý do dời buổi. / [EN] Why a session is moved. */
export type MoveCause = { kind: "manual" } | { kind: "holiday"; holidayId: string };

/**
 * [VI] Phần chung của dời buổi (tay hoặc vì ngày nghỉ): kiểm buổi còn chưa bắt đầu, giờ mới hợp lệ, chỗ trùng; rồi lưu,
 *      audit `session.rescheduled` và phát sự kiện cùng nguyên nhân. Người gọi đã kiểm quyền.
 * [EN] Shared move logic (manual or for a holiday): checks the session has not started, the new time and clashes; then
 *      saves, audits `session.rescheduled` and emits the event with its cause. The caller checked permission.
 * @req 3E, S
 */
export async function applyMove(
  deps: ScheduleDeps,
  session: SessionView,
  row: ScheduleSession,
  input: { time: SessionTimeInput; acceptClashes: boolean; cause: MoveCause },
): Promise<SessionActionResult> {
  const now = deps.now();
  if (row.status !== "SCHEDULED") return { ok: false, reason: "conflict" };
  if (row.startsAt <= now) return { ok: false, reason: "finished" };
  const parsed = parseSessionTime(input.time, { online: row.online, today: vnToday(now) });
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const time = parsed.value;
  if (time.startsAt <= now) return { ok: false, reason: "invalid", errors: { start: "past" } };
  const candidate: Booking = { ...row, ...time };
  const clashes = findClashes([candidate], await othersFor(deps.db, [candidate], null));
  if (clashes.length > 0 && !input.acceptClashes) return { ok: false, reason: "clashes", clashes };
  const holidayId = input.cause.kind === "holiday" ? input.cause.holidayId : undefined;
  return deps.transact(async (tx) => {
    const done = await repo.moveSession(tx, row.id, {
      ...time,
      movedFrom: row.movedFrom ?? row.startsAt,
    });
    if (!done) return { ok: false as const, reason: "conflict" as const };
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "session.rescheduled",
      resource: { type: "ClassSession", id: row.id },
      metadata: {
        classId: row.classId,
        fromStartsAt: row.startsAt.toISOString(),
        toStartsAt: time.startsAt.toISOString(),
        clashesAccepted: clashes.length,
        cause: input.cause.kind,
        ...(holidayId ? { holidayId } : {}),
      },
    });
    await emitEvent(tx, {
      type: "session.rescheduled",
      aggregateId: row.classId,
      payload: {
        sessionId: row.id,
        classId: row.classId,
        fromStartsAt: row.startsAt.toISOString(),
        toStartsAt: time.startsAt.toISOString(),
        toEndsAt: time.endsAt.toISOString(),
        cause: input.cause.kind,
        ...(holidayId ? { holidayId } : {}),
      },
      actor: { kind: "user", id: session.user.id },
      occurredAt: now,
    });
    return { ok: true as const, sessionId: row.id };
  });
}

/**
 * [VI] Xếp buổi dạy bù cho một buổi đã báo nghỉ: cùng lớp, cùng bài, cùng GV. Mỗi buổi nghỉ chỉ có một buổi bù. Trùng
 *      GV/phòng xử lý như dời buổi. Audit `session.makeupScheduled`.
 * [EN] Schedules a make-up for a cancelled session: same class, lesson and teacher. One make-up per cancelled session.
 *      Clashes are handled like moves. Audits `session.makeupScheduled`.
 * @req 3E
 */
export async function scheduleMakeup(
  deps: ScheduleDeps,
  session: SessionView,
  input: { sessionId: string; time: SessionTimeInput; acceptClashes: boolean },
): Promise<SessionActionResult> {
  if (!mayManageSchedule(deps, session)) return { ok: false, reason: "forbidden" };
  const row = await findSession(deps.db, input.sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  const now = deps.now();
  if (row.status !== "CANCELLED") return { ok: false, reason: "not_cancelled" };
  if (row.makeup) return { ok: false, reason: "has_makeup" };
  const parsed = parseSessionTime(input.time, { online: row.online, today: vnToday(now) });
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const time = parsed.value;
  if (time.startsAt <= now) return { ok: false, reason: "invalid", errors: { start: "past" } };
  const candidate: Booking = { classId: row.classId, teacherId: row.teacherId, ...time };
  const clashes = findClashes([candidate], await othersFor(deps.db, [candidate], null));
  if (clashes.length > 0 && !input.acceptClashes) return { ok: false, reason: "clashes", clashes };
  try {
    return await deps.transact(async (tx) => {
      const { id } = await repo.insertSession(tx, {
        classId: row.classId,
        lessonNo: row.lessonNo,
        kind: "MAKEUP",
        startsAt: time.startsAt,
        endsAt: time.endsAt,
        teacherId: row.teacherId,
        online: row.online,
        room: time.room,
        roomKey: time.roomKey,
        makeupForId: row.id,
        createdById: session.user.id,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "session.makeupScheduled",
        resource: { type: "ClassSession", id },
        metadata: {
          classId: row.classId,
          cancelledSessionId: row.id,
          startsAt: time.startsAt.toISOString(),
          clashesAccepted: clashes.length,
        },
      });
      return { ok: true as const, sessionId: id };
    });
  } catch (error) {
    // [VI] Hai người cùng xếp bù một lúc: khóa duy nhất makeupForId chặn người sau.
    // [EN] Two people scheduling at once: the unique makeupForId stops the second.
    if (isUniqueViolation(error)) return { ok: false, reason: "has_makeup" };
    throw error;
  }
}

/** [VI] Giờ đề xuất cho form. / [EN] Suggested form values. */
export interface SessionTimeSuggestion {
  date: string;
  start: number;
  duration: number;
  room: string | null;
}

/**
 * [VI] Giá trị điền sẵn cho form dạy bù: "nối cuối khóa" theo thứ và giờ học của lớp, phòng như buổi nghỉ, bỏ qua ngày
 *      nghỉ đã chốt (G2-19).
 * [EN] Prefilled make-up values: "append to the end of the course" on the class's weekday and time, same room, skipping
 *      confirmed days off (G2-19).
 * @req 3E, S
 */
export async function makeupSuggestion(
  db: DbClient,
  row: ScheduleSession,
  now: Date,
): Promise<SessionTimeSuggestion | null> {
  const today = isoDate(vnToday(now));
  const daysOff = await daysOffBetween(db, today, shiftIsoDay(today, HOLIDAY_LOOKAHEAD_DAYS));
  const proposal = proposeMakeup(
    await repo.sessionsOfClass(db, row.classId),
    now,
    new Set(daysOff.map((off) => off.day)),
  );
  return proposal ? { ...proposal, room: row.room } : null;
}
