/**
 * [VI] Điểm danh và xác nhận buổi dạy (3F, G2-06):
 *      - GV dạy buổi (và Chủ TT) điểm danh từ giờ bắt đầu buổi, sửa được tới khi Giáo vụ xác nhận. Danh sách là HV của
 *        lớp vào ngày học, cộng HV đã được điểm danh trước đó (đã rời lớp sau vẫn giữ).
 *      - Chủ TT, Giáo vụ xác nhận buổi đã kết thúc và đã điểm danh (từng buổi hoặc nhiều buổi một lần), bỏ xác nhận khi
 *        cần sửa. Chỉ buổi đã xác nhận mới vào lương (3J): payroll đọc `confirmedSessionsBetween`.
 *      - HV xem điểm danh và tỷ lệ chuyên cần của mình; GV dạy lớp, Chủ TT, Giáo vụ xem của cả lớp.
 *      Module không phát sự kiện (ADR-0003); mọi lần lưu, xác nhận, bỏ xác nhận đều ghi audit.
 * [EN] Attendance and session confirmation (3F, G2-06):
 *      - The session's teacher (and owners) take attendance from the start time and may edit it until staff confirm.
 *        The roster is the class's students on that day plus anyone already marked (kept even after leaving).
 *      - Owners and staff confirm sessions that ended and have attendance (one or many at once) and unconfirm to allow
 *        fixes. Only confirmed sessions count for payroll (3J): payroll reads `confirmedSessionsBetween`.
 *      - Students see their own marks and rate; class teachers, owners and staff see the whole class.
 *      The module emits no events (ADR-0003); every save, confirmation and unconfirmation is audited.
 * @req 3F, 3J, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can, type Actor } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { toActor, type SessionView } from "../accounts";
import {
  classIdsOfStudent,
  classIdsOfTeacher,
  classNamesById,
  listClasses,
  sessionRoster,
} from "../classes";
import { isUniqueViolation, type DbClient, type Transact, type TxClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import {
  classSessions,
  findSession,
  guestSessionIdsOf,
  sessionGuests,
  sessionsBetween,
  sessionsByIds,
  type ScheduleSession,
} from "../schedule";
import { studentBriefs, studentIdOfUser } from "../students";
import { teacherBriefs, teacherIdOfUser } from "../teachers";
import * as repo from "./repo";
import {
  ATTENDANCE_LIMITS,
  attendanceRate,
  confirmBlocker,
  lateMinutes,
  parseMarks,
  sheetState,
  tally,
  type AttendanceStatusId,
  type ConfirmBlocker,
  type MarksIssue,
  type SheetState,
  type Tally,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface AttendanceDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

const Uuid = z.uuid();
const DAY_MS = 24 * 60 * 60 * 1000;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

// ───────────── Người xem / Viewer ─────────────

/** [VI] Người đang thao tác, đã tra sẵn hồ sơ GV/HV. / [EN] The person acting, with teacher/student records resolved. */
interface Viewer {
  actor: Actor;
  userId: string;
  role: Role;
  teacherId: string | null;
  studentId: string | null;
}

async function viewerOf(deps: AttendanceDeps, session: SessionView): Promise<Viewer> {
  const roles = session.user.roles;
  const role = roles[0];
  if (!role) throw new Error("[attendance] phiên không có vai trò / session without a role");
  const [teacherId, studentId] = await Promise.all([
    roles.includes("TEACHER") ? teacherIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
    roles.includes("STUDENT") ? studentIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
  ]);
  return {
    actor: toActor(session, deps.now()),
    userId: session.user.id,
    role,
    teacherId,
    studentId,
  };
}

const auditActor = (viewer: Viewer) => ({
  kind: "user" as const,
  userId: viewer.userId,
  role: viewer.role,
});

/** [VI] Quyền của người xem trên một buổi. / [EN] The viewer's rights on one session. */
interface Rights {
  view: boolean;
  record: boolean;
  confirm: boolean;
}

async function rightsOn(
  deps: AttendanceDeps,
  viewer: Viewer,
  row: ScheduleSession,
): Promise<Rights> {
  const teaches = viewer.teacherId !== null && row.teacherId === viewer.teacherId;
  // [VI] GV đang phụ trách lớp xem được mọi buổi của lớp, kể cả buổi người khác dạy thay.
  // [EN] A teacher currently on the class sees all its sessions, including ones a substitute taught.
  const teachesClass =
    teaches ||
    (viewer.teacherId !== null &&
      (await classIdsOfTeacher(deps.db, viewer.teacherId)).includes(row.classId));
  return {
    view: can(viewer.actor, "attendance.view", { teachesClass }).allowed,
    record: can(viewer.actor, "attendance.record", { teachesClass: teaches }).allowed,
    confirm: can(viewer.actor, "attendance.confirm").allowed,
  };
}

/** [VI] Có phải admin (xem/xác nhận mọi buổi) không. / [EN] Whether the viewer is an admin (all sessions). */
const isAdmin = (viewer: Viewer) => can(viewer.actor, "attendance.confirm").allowed;

/** [VI] Ngày học (theo giờ VN) của một buổi. / [EN] The session's Vietnam calendar day. */
const sessionDay = (row: ScheduleSession) => vnToday(row.startsAt);

// ───────────── Phiếu điểm danh / Attendance sheet ─────────────

/** [VI] Một HV trên phiếu điểm danh. / [EN] One student on the sheet. */
export interface SheetStudent {
  studentId: string;
  code: string;
  fullName: string;
  status: AttendanceStatusId | null;
  /** [VI] Đã rời lớp sau buổi này (vẫn giữ điểm danh cũ). / [EN] Left the class after this session (mark kept). */
  left: boolean;
  /** [VI] HV lớp khác học bù buổi này (G2-20). / [EN] A student from another class making up here (G2-20). */
  guest: boolean;
}

/** [VI] Thông tin buổi trên phiếu. / [EN] The session as shown on the sheet. */
export interface SheetSession {
  id: string;
  classId: string;
  className: string;
  lessonNo: number;
  kind: "REGULAR" | "MAKEUP";
  status: "SCHEDULED" | "CANCELLED";
  startsAt: Date;
  endsAt: Date;
  online: boolean;
  room: string | null;
  teacherName: string | null;
}

/** [VI] Phiếu điểm danh của một buổi. / [EN] A session's attendance sheet. */
export interface AttendanceSheetView {
  session: SheetSession;
  state: SheetState;
  students: SheetStudent[];
  counts: Tally;
  taken: { at: Date; lateMinutes: number | null } | null;
  savedAt: Date | null;
  confirmedAt: Date | null;
  canRecord: boolean;
  canConfirm: boolean;
  canUnconfirm: boolean;
  blocker: ConfirmBlocker | null;
  /** [VI] Người xem là Chủ TT/Giáo vụ (thấy phần xác nhận). / [EN] The viewer is an admin (sees confirmation). */
  staffView: boolean;
}

/** [VI] Kết quả mở phiếu. / [EN] Sheet outcome. */
export type AttendanceSheetResult =
  { ok: true; sheet: AttendanceSheetView } | { ok: false; reason: "not_found" };

/**
 * [VI] Sắp tên kiểu Việt Nam: theo tên (chữ cuối), rồi họ tên đầy đủ. / [EN] Vietnamese name order: by given name (last
 *      word), then full name.
 */
function byGivenName(a: { fullName: string }, b: { fullName: string }): number {
  const given = (name: string) => name.trim().split(/\s+/).at(-1) ?? name;
  return (
    given(a.fullName).localeCompare(given(b.fullName), "vi") ||
    a.fullName.localeCompare(b.fullName, "vi")
  );
}

async function sheetSession(db: DbClient, row: ScheduleSession): Promise<SheetSession> {
  const [names, teachers] = await Promise.all([
    classNamesById(db, [row.classId]),
    teacherBriefs(db, row.teacherId ? [row.teacherId] : []),
  ]);
  return {
    id: row.id,
    classId: row.classId,
    className: names.get(row.classId) ?? "—",
    lessonNo: row.lessonNo,
    kind: row.kind,
    status: row.status,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    online: row.online,
    room: row.room,
    teacherName: row.teacherId ? (teachers.get(row.teacherId)?.fullName ?? null) : null,
  };
}

/**
 * [VI] HV trên phiếu: danh sách lớp ngày học + HV học bù (khách của buổi, G2-20) + HV đã có điểm danh.
 * [EN] Roster plus make-up guests (G2-20) plus anyone already marked.
 */
async function rosterOf(db: DbClient, row: ScheduleSession) {
  const [roster, guestRows, records] = await Promise.all([
    sessionRoster(db, row.classId, sessionDay(row)),
    sessionGuests(db, row.id),
    repo.recordsOf(db, row.id),
  ]);
  const onRoster = new Set(roster.map((member) => member.studentId));
  const guests = new Set(guestRows.map((g) => g.studentId).filter((id) => !onRoster.has(id)));
  const listed = new Set([...onRoster, ...guests]);
  const ids = [...listed, ...records.map((r) => r.studentId).filter((id) => !listed.has(id))];
  return { ids, onRoster, guests, records };
}

/**
 * [VI] Phiếu điểm danh của một buổi cho GV của lớp, Chủ TT, Giáo vụ. HV và người khác nhận "not_found".
 * [EN] A session's attendance sheet for the class's teachers, owners and staff. Students and others get "not_found".
 * @req 3F, 7
 */
export async function attendanceSheet(
  deps: AttendanceDeps,
  session: SessionView,
  sessionId: string,
): Promise<AttendanceSheetResult> {
  const row = await findSession(deps.db, sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  const viewer = await viewerOf(deps, session);
  const rights = await rightsOn(deps, viewer, row);
  // [VI] attendance.view của HV là "của mình": phiếu cả lớp không dành cho HV. / [EN] Students only see their own marks.
  if (!rights.view || (!isAdmin(viewer) && viewer.teacherId === null)) {
    return { ok: false, reason: "not_found" };
  }
  const now = deps.now();
  const [info, sheet, roster] = await Promise.all([
    sheetSession(deps.db, row),
    repo.findSheet(deps.db, row.id),
    rosterOf(deps.db, row),
  ]);
  const briefs = await studentBriefs(deps.db, roster.ids);
  const marks = new Map(roster.records.map((r) => [r.studentId, r.status]));
  const students = roster.ids
    .map((id) => {
      const brief = briefs.get(id);
      return {
        studentId: id,
        code: brief?.code ?? "—",
        fullName: brief?.fullName ?? "Học viên",
        status: marks.get(id) ?? null,
        left: !roster.onRoster.has(id) && !roster.guests.has(id),
        guest: roster.guests.has(id),
      };
    })
    .sort(byGivenName);
  const state = sheetState(row, sheet, now);
  const blocker = confirmBlocker(row, sheet, now);
  return {
    ok: true,
    sheet: {
      session: info,
      state,
      students,
      counts: tally(roster.records.map((r) => r.status)),
      taken: sheet
        ? { at: sheet.takenAt, lateMinutes: lateMinutes(sheet.takenAt, row.endsAt) }
        : null,
      savedAt: sheet?.savedAt ?? null,
      confirmedAt: sheet?.confirmedAt ?? null,
      canRecord: rights.record && state === "open",
      canConfirm: rights.confirm && blocker === null,
      canUnconfirm: rights.confirm && state === "confirmed",
      blocker,
      staffView: isAdmin(viewer),
    },
  };
}

/** [VI] Lý do thao tác điểm danh không thành. / [EN] Why an attendance action failed. */
export type AttendanceFailure =
  | { ok: false; reason: "forbidden" | "not_found" | "conflict" }
  | { ok: false; reason: "cancelled" | "not_started" | "confirmed" | "not_ended" | "not_taken" }
  | { ok: false; reason: "invalid"; issue: MarksIssue };

/** [VI] Kết quả lưu điểm danh. / [EN] Save outcome. */
export type SaveAttendanceResult = { ok: true; counts: Tally; first: boolean } | AttendanceFailure;

/**
 * [VI] Lưu điểm danh cả buổi (GV dạy buổi hoặc Chủ TT). Phải đủ mọi HV trên phiếu. Buổi nghỉ, chưa bắt đầu hoặc đã xác
 *      nhận thì không lưu. Lần đầu tạo phiếu; các lần sau chỉ ghi HV đổi trạng thái. Ghi audit (chỉ số đếm).
 * [EN] Saves the whole session's attendance (the session's teacher or an owner). Every student on the sheet needs a
 *      mark. Cancelled, not-yet-started or confirmed sessions refuse. The first save creates the sheet; later saves
 *      write only changed marks. Audited (counts only).
 * @req 3F, 7
 */
export async function saveAttendance(
  deps: AttendanceDeps,
  session: SessionView,
  input: { sessionId: string; marks: readonly { studentId: string; status: string }[] },
): Promise<SaveAttendanceResult> {
  const row = await findSession(deps.db, input.sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  const viewer = await viewerOf(deps, session);
  const rights = await rightsOn(deps, viewer, row);
  if (!rights.record) return { ok: false, reason: rights.view ? "forbidden" : "not_found" };
  const now = deps.now();
  const sheet = await repo.findSheet(deps.db, row.id);
  const state = sheetState(row, sheet, now);
  if (state !== "open") return { ok: false, reason: state };
  const roster = await rosterOf(deps.db, row);
  const parsed = parseMarks(input.marks, roster.ids);
  if (!parsed.ok) return { ok: false, reason: "invalid", issue: parsed.issue };
  const previous = new Map(roster.records.map((r) => [r.studentId, r.status]));

  try {
    return await deps.transact(async (tx) => {
      const touched = await repo.touchSheet(tx, row.id, { at: now, byId: viewer.userId });
      let first = false;
      if (!touched) {
        // [VI] Chưa có phiếu thì tạo; có rồi mà không sửa được là đã xác nhận. / [EN] No sheet: create; else confirmed.
        if (await repo.findSheet(tx, row.id))
          return { ok: false as const, reason: "confirmed" as const };
        await repo.insertSheet(tx, { sessionId: row.id, at: now, byId: viewer.userId });
        first = true;
      }
      const changed = await repo.writeMarks(tx, {
        sessionId: row.id,
        marks: parsed.marks,
        previous,
        at: now,
        byId: viewer.userId,
      });
      const counts = tally(parsed.marks.map((mark) => mark.status));
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: "attendance.recorded",
        resource: { type: "ClassSession", id: row.id },
        metadata: {
          classId: row.classId,
          first,
          changed,
          present: counts.present,
          late: counts.late,
          excused: counts.excused,
          absent: counts.absent,
        },
      });
      return { ok: true as const, counts, first };
    });
  } catch (error) {
    // [VI] Hai người lưu lần đầu cùng lúc: người sau thử lại. / [EN] Two first saves at once: the later one retries.
    if (isUniqueViolation(error)) return { ok: false, reason: "conflict" };
    throw error;
  }
}

// ───────────── Xác nhận buổi dạy / Session confirmation ─────────────

/** [VI] Kết quả xác nhận. / [EN] Confirmation outcome. */
export type ConfirmResult = { ok: true; confirmed: number; skipped: number } | AttendanceFailure;

/**
 * [VI] Xác nhận một hoặc nhiều buổi dạy (Chủ TT, Giáo vụ; tối đa 100 buổi một lần). Buổi chưa kết thúc, chưa điểm
 *      danh, đã nghỉ hoặc đã xác nhận thì bỏ qua; xác nhận một buổi mà không được thì trả lý do. Chép GV của buổi vào
 *      phiếu để tính lương. Mỗi buổi một dòng audit.
 * [EN] Confirms one or more sessions (owners, staff; at most 100 at once). Sessions not ended, without attendance,
 *      cancelled or already confirmed are skipped; a single blocked session returns the reason. Copies the session's
 *      teacher onto the sheet for payroll. One audit row per session.
 * @req 3F, 3J, 7
 */
export async function confirmSessions(
  deps: AttendanceDeps,
  session: SessionView,
  input: { sessionIds: readonly string[] },
): Promise<ConfirmResult> {
  const viewer = await viewerOf(deps, session);
  if (!isAdmin(viewer)) return { ok: false, reason: "forbidden" };
  const ids = [...new Set(input.sessionIds)]
    .filter((id) => Uuid.safeParse(id).success)
    .slice(0, ATTENDANCE_LIMITS.maxBulk);
  if (ids.length === 0) return { ok: false, reason: "not_found" };
  const now = deps.now();
  const [rows, sheets] = await Promise.all([
    sessionsByIds(deps.db, ids),
    repo.sheetsOf(deps.db, ids),
  ]);
  const sheetOf = new Map(sheets.map((sheet) => [sheet.sessionId, sheet]));
  const ready = rows.filter(
    (row) => confirmBlocker(row, sheetOf.get(row.id) ?? null, now) === null,
  );
  if (ids.length === 1 && ready.length === 0) {
    const only = rows[0];
    if (!only) return { ok: false, reason: "not_found" };
    const blocker = confirmBlocker(only, sheetOf.get(only.id) ?? null, now);
    return { ok: false, reason: blocker ?? "conflict" };
  }
  const confirmed = await deps.transact(async (tx) => {
    let count = 0;
    for (const row of ready) {
      const done = await repo.confirmSheet(tx, row.id, {
        at: now,
        byId: viewer.userId,
        teacherId: row.teacherId,
      });
      if (!done) continue;
      count += 1;
      await recordAudit(tx, {
        actor: auditActor(viewer),
        action: "attendance.confirmed",
        resource: { type: "ClassSession", id: row.id },
        metadata: { classId: row.classId, teacherId: row.teacherId, bulk: ids.length > 1 },
      });
    }
    return count;
  });
  if (ids.length === 1 && confirmed === 0) return { ok: false, reason: "conflict" };
  return { ok: true, confirmed, skipped: ids.length - confirmed };
}

/** [VI] Kết quả bỏ xác nhận. / [EN] Unconfirm outcome. */
export type UnconfirmResult = { ok: true } | AttendanceFailure;

/**
 * [VI] Bỏ xác nhận một buổi (Chủ TT, Giáo vụ) để GV sửa điểm danh; buổi ra khỏi lương tới khi xác nhận lại. Ghi audit.
 * [EN] Unconfirms a session (owners, staff) so the teacher can fix attendance; it leaves payroll until confirmed again.
 *      Audited.
 * @req 3F, 3J, 7
 */
export async function unconfirmSession(
  deps: AttendanceDeps,
  session: SessionView,
  input: { sessionId: string },
): Promise<UnconfirmResult> {
  const viewer = await viewerOf(deps, session);
  if (!isAdmin(viewer)) return { ok: false, reason: "forbidden" };
  const row = await findSession(deps.db, input.sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  return deps.transact(async (tx) => {
    if (!(await repo.unconfirmSheet(tx, row.id))) {
      return { ok: false as const, reason: "conflict" as const };
    }
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "attendance.unconfirmed",
      resource: { type: "ClassSession", id: row.id },
      metadata: { classId: row.classId },
    });
    return { ok: true as const };
  });
}

/** [VI] Một buổi trong hàng chờ xác nhận. / [EN] One session in the confirmation queue. */
export interface QueueRow {
  sessionId: string;
  classId: string;
  className: string;
  lessonNo: number;
  kind: "REGULAR" | "MAKEUP";
  startsAt: Date;
  endsAt: Date;
  online: boolean;
  room: string | null;
  teacherName: string | null;
  taken: boolean;
  /** [VI] Có mặt + đi muộn. / [EN] Present + late. */
  attended: number;
  total: number;
  lateMinutes: number | null;
  confirmedAt: Date | null;
}

/** [VI] Tab của trang xác nhận. / [EN] Confirmation page tab. */
export type QueueTab = "pending" | "confirmed";

/** [VI] Hàng chờ xác nhận buổi dạy. / [EN] The session confirmation queue. */
export interface ConfirmationQueue {
  tab: QueueTab;
  rows: QueueRow[];
  /** [VI] Buổi đã điểm danh, chờ xác nhận. / [EN] Sessions with attendance, awaiting confirmation. */
  ready: number;
  /** [VI] Buổi đã kết thúc mà GV chưa điểm danh. / [EN] Ended sessions with no attendance yet. */
  blocked: number;
  /** [VI] Buổi đã xác nhận trong 30 ngày. / [EN] Sessions confirmed in the last 30 days. */
  confirmed: number;
}

async function queueRows(
  db: DbClient,
  rows: readonly ScheduleSession[],
  sheets: ReadonlyMap<string, repo.SheetRow>,
): Promise<QueueRow[]> {
  const [names, teachers, records] = await Promise.all([
    classNamesById(
      db,
      rows.map((row) => row.classId),
    ),
    teacherBriefs(
      db,
      rows.flatMap((row) => (row.teacherId ? [row.teacherId] : [])),
    ),
    repo.recordsOfSessions(
      db,
      rows.map((row) => row.id),
    ),
  ]);
  const counts = new Map<string, AttendanceStatusId[]>();
  for (const record of records) {
    const list = counts.get(record.sessionId) ?? [];
    list.push(record.status);
    counts.set(record.sessionId, list);
  }
  return rows.map((row) => {
    const sheet = sheets.get(row.id) ?? null;
    const t = tally(counts.get(row.id) ?? []);
    return {
      sessionId: row.id,
      classId: row.classId,
      className: names.get(row.classId) ?? "—",
      lessonNo: row.lessonNo,
      kind: row.kind,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      online: row.online,
      room: row.room,
      teacherName: row.teacherId ? (teachers.get(row.teacherId)?.fullName ?? null) : null,
      taken: sheet !== null,
      attended: t.present + t.late,
      total: t.total,
      lateMinutes: sheet ? lateMinutes(sheet.takenAt, row.endsAt) : null,
      confirmedAt: sheet?.confirmedAt ?? null,
    };
  });
}

/** [VI] Buổi đã kết thúc trong 60 ngày, chưa nghỉ, chưa xác nhận. / [EN] Ended, live, unconfirmed (60 days). */
async function pendingSessions(db: DbClient, now: Date) {
  const rows = (
    await sessionsBetween(db, {
      from: new Date(now.getTime() - ATTENDANCE_LIMITS.pendingDays * DAY_MS),
      to: now,
    })
  ).filter((row) => row.status === "SCHEDULED" && row.endsAt <= now);
  const sheets = new Map(
    (
      await repo.sheetsOf(
        db,
        rows.map((row) => row.id),
      )
    ).map((sheet) => [sheet.sessionId, sheet]),
  );
  const pending = rows.filter((row) => !sheets.get(row.id)?.confirmedAt);
  return { pending, sheets };
}

/**
 * [VI] Trang "Xác nhận buổi dạy" của Chủ TT, Giáo vụ: tab chờ xác nhận (buổi đã kết thúc trong 60 ngày, mới nhất trước,
 *      kể cả buổi GV chưa điểm danh) hoặc tab đã xác nhận (30 ngày gần nhất). Người khác nhận null.
 * [EN] The owners'/staff "Confirm sessions" page: the pending tab (sessions ended in the last 60 days, newest first,
 *      including ones without attendance) or the confirmed tab (last 30 days). Anyone else gets null.
 * @req 3F, 7
 */
export async function confirmationQueue(
  deps: AttendanceDeps,
  session: SessionView,
  tab: QueueTab,
): Promise<ConfirmationQueue | null> {
  const viewer = await viewerOf(deps, session);
  if (!isAdmin(viewer)) return null;
  const now = deps.now();
  const since = new Date(now.getTime() - ATTENDANCE_LIMITS.confirmedDays * DAY_MS);
  const [{ pending, sheets }, confirmedSheets] = await Promise.all([
    pendingSessions(deps.db, now),
    repo.confirmedSince(deps.db, since, 500),
  ]);
  const ready = pending.filter((row) => sheets.has(row.id)).length;
  const counts = {
    ready,
    blocked: pending.length - ready,
    confirmed: confirmedSheets.length,
  };
  if (tab === "pending") {
    const newestFirst = [...pending].sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
    return { tab, rows: await queueRows(deps.db, newestFirst, sheets), ...counts };
  }
  const shown = confirmedSheets.slice(0, 200);
  const rows = await sessionsByIds(
    deps.db,
    shown.map((sheet) => sheet.sessionId),
  );
  const order = new Map(shown.map((sheet, index) => [sheet.sessionId, index]));
  rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return {
    tab,
    rows: await queueRows(deps.db, rows, new Map(shown.map((sheet) => [sheet.sessionId, sheet]))),
    ...counts,
  };
}

/**
 * [VI] Số buổi chờ xác nhận cho ô trên trang chủ admin (null với người khác).
 * [EN] Pending confirmation counts for the admin home tile (null for anyone else).
 * @req 3F
 */
export async function confirmationCounts(
  deps: AttendanceDeps,
  session: SessionView,
): Promise<{ ready: number; blocked: number } | null> {
  const viewer = await viewerOf(deps, session);
  if (!isAdmin(viewer)) return null;
  const { pending, sheets } = await pendingSessions(deps.db, deps.now());
  const ready = pending.filter((row) => sheets.has(row.id)).length;
  return { ready, blocked: pending.length - ready };
}

/** [VI] Một buổi đã xác nhận, cho lương. / [EN] One confirmed session, for payroll. */
export interface ConfirmedSession {
  sessionId: string;
  classId: string;
  teacherId: string | null;
  startsAt: Date;
  endsAt: Date;
  confirmedAt: Date;
}

/**
 * [VI] Buổi đã xác nhận bắt đầu trong [from, to) (lọc theo GV nếu có), cho payroll (3J). Buổi chưa xác nhận không có ở
 *      đây nên không vào lương. GV là người được chép lúc xác nhận.
 * [EN] Confirmed sessions starting in [from, to) (optionally for one teacher), for payroll (3J). Unconfirmed sessions
 *      are not here, so they never reach payroll. The teacher is the one copied at confirmation.
 * @req 3F, 3J
 */
export async function confirmedSessionsBetween(
  db: DbClient,
  filter: { from: Date; to: Date; teacherId?: string },
): Promise<ConfirmedSession[]> {
  const rows = (await sessionsBetween(db, { from: filter.from, to: filter.to })).filter(
    (row) => row.status === "SCHEDULED" && row.startsAt >= filter.from,
  );
  const sheets = await repo.sheetsOf(
    db,
    rows.map((row) => row.id),
  );
  const confirmed = new Map(
    sheets.flatMap((sheet) => (sheet.confirmedAt ? [[sheet.sessionId, sheet] as const] : [])),
  );
  return rows.flatMap((row) => {
    const sheet = confirmed.get(row.id);
    if (!sheet?.confirmedAt) return [];
    if (filter.teacherId && sheet.teacherId !== filter.teacherId) return [];
    return [
      {
        sessionId: row.id,
        classId: row.classId,
        teacherId: sheet.teacherId,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        confirmedAt: sheet.confirmedAt,
      },
    ];
  });
}

// ───────────── Tóm tắt cho trang buổi, trang chủ, lớp / Summaries ─────────────

/** [VI] Tóm tắt điểm danh trên trang buổi học. / [EN] Attendance summary on the session page. */
export type SessionAttendanceSummary =
  | {
      view: "sheet";
      state: SheetState;
      counts: Tally;
      rosterSize: number;
      taken: boolean;
      confirmedAt: Date | null;
      canRecord: boolean;
    }
  | { view: "own"; state: SheetState; status: AttendanceStatusId | null };

/**
 * [VI] Tóm tắt điểm danh của một buổi: GV, Chủ TT, Giáo vụ thấy số liệu cả lớp; HV chỉ thấy trạng thái của mình. Không
 *      được xem thì null.
 * [EN] A session's attendance summary: teachers, owners and staff see class counts; students see only their own mark.
 *      Null when not allowed.
 * @req 3F, 7
 */
export async function sessionAttendanceSummary(
  deps: AttendanceDeps,
  session: SessionView,
  sessionId: string,
): Promise<SessionAttendanceSummary | null> {
  const row = await findSession(deps.db, sessionId);
  if (!row) return null;
  const viewer = await viewerOf(deps, session);
  const now = deps.now();
  const sheet = await repo.findSheet(deps.db, row.id);
  const state = sheetState(row, sheet, now);
  if (isAdmin(viewer) || viewer.teacherId !== null) {
    const rights = await rightsOn(deps, viewer, row);
    if (!rights.view) return null;
    const roster = await rosterOf(deps.db, row);
    return {
      view: "sheet",
      state,
      counts: tally(roster.records.map((r) => r.status)),
      rosterSize: roster.ids.length,
      taken: sheet !== null,
      confirmedAt: sheet?.confirmedAt ?? null,
      canRecord: rights.record && state === "open",
    };
  }
  if (!viewer.studentId) return null;
  const records = await repo.recordsOfStudent(deps.db, viewer.studentId, [row.id]);
  const own = can(viewer.actor, "attendance.view", { ownerUserId: viewer.userId }).allowed;
  const [classIds, guestOf] = await Promise.all([
    classIdsOfStudent(deps.db, viewer.studentId),
    guestSessionIdsOf(deps.db, viewer.studentId),
  ]);
  const inClass = classIds.includes(row.classId) || guestOf.includes(row.id);
  if (!own || (!inClass && records.length === 0)) return null;
  return { view: "own", state, status: records[0]?.status ?? null };
}

/** [VI] Chuyên cần của HV trong một lớp. / [EN] A student's attendance in one class. */
export interface ClassAttendance {
  classId: string;
  className: string;
  counts: Tally;
  rate: number | null;
  /** [VI] 5 buổi gần nhất đã điểm danh, mới trước. / [EN] The 5 latest marked sessions, newest first. */
  recent: { sessionId: string; startsAt: Date; status: AttendanceStatusId }[];
}

/**
 * [VI] HV xem chuyên cần của mình ở từng lớp đang học (3F): số buổi theo trạng thái, tỷ lệ, 5 buổi gần nhất. Buổi đã
 *      nghỉ không tính. Không phải HV thì null.
 * [EN] A student's own attendance in each current class (3F): counts by mark, the rate, the 5 latest sessions.
 *      Cancelled sessions do not count. Null for non-students.
 * @req 3F, 7
 */
export async function myAttendance(
  deps: AttendanceDeps,
  session: SessionView,
): Promise<ClassAttendance[] | null> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.studentId) return null;
  if (!can(viewer.actor, "attendance.view", { ownerUserId: viewer.userId }).allowed) return null;
  const classIds = await classIdsOfStudent(deps.db, viewer.studentId);
  const names = await classNamesById(deps.db, classIds);
  const studentId = viewer.studentId;
  return Promise.all(
    classIds.map(async (classId) => {
      const live = (await classSessions(deps.db, classId)).filter(
        (row) => row.status === "SCHEDULED",
      );
      const startOf = new Map(live.map((row) => [row.id, row.startsAt]));
      const records = await repo.recordsOfStudent(deps.db, studentId, [...startOf.keys()]);
      const counts = tally(records.map((r) => r.status));
      const recent = records
        .map((r) => ({
          sessionId: r.sessionId,
          startsAt: startOf.get(r.sessionId) ?? new Date(0),
          status: r.status,
        }))
        .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
        .slice(0, 5);
      return {
        classId,
        className: names.get(classId) ?? "—",
        counts,
        rate: attendanceRate(counts),
        recent,
      };
    }),
  );
}

/**
 * [VI] Tỷ lệ chuyên cần của từng HV trong lớp, cho trang lớp (Chủ TT, Giáo vụ, GV đang dạy lớp). Không được xem thì null.
 * [EN] Each student's attendance rate in a class, for the class page (owners, staff, the class's teachers). Null when
 *      not allowed.
 * @req 3F, 7
 */
export async function classAttendanceRates(
  deps: AttendanceDeps,
  session: SessionView,
  classId: string,
): Promise<Map<string, { counts: Tally; rate: number | null }> | null> {
  if (!Uuid.safeParse(classId).success) return null;
  const viewer = await viewerOf(deps, session);
  const teachesClass =
    viewer.teacherId !== null &&
    (await classIdsOfTeacher(deps.db, viewer.teacherId)).includes(classId);
  if (!can(viewer.actor, "attendance.view", { teachesClass }).allowed) return null;
  if (!isAdmin(viewer) && !teachesClass) return null;
  const live = (await classSessions(deps.db, classId)).filter((row) => row.status === "SCHEDULED");
  const records = await repo.recordsOfSessions(
    deps.db,
    live.map((row) => row.id),
  );
  const byStudent = new Map<string, AttendanceStatusId[]>();
  for (const record of records) {
    const list = byStudent.get(record.studentId) ?? [];
    list.push(record.status);
    byStudent.set(record.studentId, list);
  }
  return new Map(
    [...byStudent].map(([studentId, statuses]) => {
      const counts = tally(statuses);
      return [studentId, { counts, rate: attendanceRate(counts) }];
    }),
  );
}

/** [VI] Một lớp đang học trên trang chủ Chủ TT. / [EN] One running class on the owner home. */
export interface ClassOverviewRow {
  classId: string;
  className: string;
  enrolled: number;
  maxStudents: number;
  /** [VI] Chuyên cần cả lớp (%), null khi chưa điểm danh buổi nào. / [EN] Whole-class rate (%), null before any mark. */
  rate: number | null;
  teacherName: string | null;
}

/** [VI] Số lớp tối đa hiện trên trang chủ. / [EN] Most classes shown on the home page. */
export const CLASS_OVERVIEW_LIMIT = 8;

/**
 * [VI] Sĩ số và chuyên cần các lớp đang học cho trang chủ Chủ TT, Giáo vụ (mục 2A.2): tối đa 8 lớp, lớp chuyên cần
 *      thấp nhất lên trước để thấy ngay lớp cần quan tâm. Không phải admin thì null.
 * [EN] Enrolment and attendance of running classes for the owner/staff home (section 2A.2): at most 8 classes, lowest
 *      attendance first so the class needing attention shows at once. Null for non-admins.
 * @req 3F, 3D
 */
export async function classOverview(
  deps: AttendanceDeps,
  session: SessionView,
  limit: number = CLASS_OVERVIEW_LIMIT,
): Promise<{ rows: ClassOverviewRow[]; total: number } | null> {
  const viewer = await viewerOf(deps, session);
  if (!isAdmin(viewer)) return null;
  const listed = await listClasses(deps, session, { status: "ACTIVE" });
  if (!listed.ok) return null;
  const rows = await Promise.all(
    listed.rows.map(async (row): Promise<ClassOverviewRow> => {
      const live = (await classSessions(deps.db, row.id)).filter(
        (item) => item.status === "SCHEDULED",
      );
      const records = await repo.recordsOfSessions(
        deps.db,
        live.map((item) => item.id),
      );
      return {
        classId: row.id,
        className: row.name,
        enrolled: row.enrolledCount,
        maxStudents: row.maxStudents,
        rate: attendanceRate(tally(records.map((record) => record.status))),
        teacherName: row.teacher?.fullName ?? null,
      };
    }),
  );
  // [VI] Lớp chưa có điểm danh xếp cuối. / [EN] Classes without marks go last.
  rows.sort(
    (a, b) => (a.rate ?? 101) - (b.rate ?? 101) || a.className.localeCompare(b.className, "vi"),
  );
  return { rows: rows.slice(0, limit), total: listed.countByStatus.ACTIVE };
}

/**
 * [VI] Chuyên cần chung của trung tâm trong khoảng [from, to) (các buổi không bị hủy đã điểm danh) cho báo cáo (3L,
 *      G6-03). Hàm nhận DB, không nhận phiên: module gọi tự kiểm quyền trước.
 * [EN] Centre-wide attendance within [from, to) (non-cancelled sessions with marks) for reports (3L, G6-03). Takes the
 *      DB, not a session: callers check permissions first.
 * @req 3L, 3F
 */
export async function attendanceTallyBetween(
  db: DbClient,
  range: { from: Date; to: Date },
): Promise<{ counts: Tally; rate: number | null; sessions: number }> {
  const live = (await sessionsBetween(db, range)).filter(
    (row) => row.status === "SCHEDULED" && row.startsAt >= range.from,
  );
  const records = await repo.recordsOfSessions(
    db,
    live.map((row) => row.id),
  );
  const counts = tally(records.map((record) => record.status));
  return {
    counts,
    rate: attendanceRate(counts),
    sessions: new Set(records.map((record) => record.sessionId)).size,
  };
}

/** [VI] Một buổi dạy hôm nay của GV. / [EN] One of the teacher's sessions today. */
export interface TodaySession {
  sessionId: string;
  classId: string;
  className: string;
  lessonNo: number;
  startsAt: Date;
  endsAt: Date;
  online: boolean;
  room: string | null;
  state: SheetState;
  taken: boolean;
}

/**
 * [VI] Buổi GV dạy hôm nay (giờ VN) kèm trạng thái điểm danh, cho trang chủ GV (mục 2A). Không phải GV thì null.
 * [EN] The teacher's sessions today (Vietnam time) with attendance state, for the teacher home (section 2A). Null for
 *      non-teachers.
 * @req 3F, 3E
 */
export async function teachingToday(
  deps: AttendanceDeps,
  session: SessionView,
): Promise<TodaySession[] | null> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.teacherId) return null;
  const now = deps.now();
  const from = new Date(vnToday(now).getTime() - VN_OFFSET_MS);
  const rows = await sessionsBetween(deps.db, {
    from,
    to: new Date(from.getTime() + DAY_MS),
    teacherId: viewer.teacherId,
  });
  const [names, sheets] = await Promise.all([
    classNamesById(
      deps.db,
      rows.map((row) => row.classId),
    ),
    repo.sheetsOf(
      deps.db,
      rows.map((row) => row.id),
    ),
  ]);
  const sheetOf = new Map(sheets.map((sheet) => [sheet.sessionId, sheet]));
  return rows.map((row) => {
    const sheet = sheetOf.get(row.id) ?? null;
    return {
      sessionId: row.id,
      classId: row.classId,
      className: names.get(row.classId) ?? "—",
      lessonNo: row.lessonNo,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      online: row.online,
      room: row.room,
      state: sheetState(row, sheet, now),
      taken: sheet !== null,
    };
  });
}

// ───────────── Cổng cho học bù / Make-up port ─────────────

/** [VI] Một lượt vắng của HV. / [EN] One student absence. */
export interface AbsenceRow {
  sessionId: string;
  studentId: string;
  status: AttendanceStatusId;
}

/**
 * [VI] Các lượt vắng có phép (và không phép nếu được yêu cầu) từ một mốc, cho academic xếp học bù (G2-20). Không kiểm
 *      quyền: academic đã kiểm.
 * [EN] Excused (and, when asked, unexcused) absences since a moment, for academic to book make-ups (G2-20). No
 *      permission check: academic already did.
 * @req R, 3F
 */
export async function absencesSince(
  db: DbClient,
  input: { since: Date; includeUnexcused: boolean; studentId?: string },
): Promise<AbsenceRow[]> {
  const statuses: AttendanceStatusId[] = input.includeUnexcused
    ? ["EXCUSED", "ABSENT"]
    : ["EXCUSED"];
  return repo.absencesSince(db, {
    since: input.since,
    statuses,
    ...(input.studentId ? { studentId: input.studentId } : {}),
  });
}

/**
 * [VI] HV đã có điểm danh ở lớp này chưa (G2-22: hủy lô nhập chỉ khi lượt học chưa phát sinh gì).
 * [EN] Whether the student has any attendance in this class (G2-22: an import undo needs untouched enrollments).
 * @req 3F
 */
export async function hasAttendanceInClass(
  db: DbClient | TxClient,
  studentId: string,
  classId: string,
): Promise<boolean> {
  return (await repo.countStudentAttendanceInClass(db, studentId, classId)) > 0;
}
