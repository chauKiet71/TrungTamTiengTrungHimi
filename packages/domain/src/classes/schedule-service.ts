/**
 * [VI] Thời khóa biểu theo vai trò (3E, G2-05). classes ghép lịch vì chỉ nó biết GV dạy lớp nào, HV học lớp nào (module
 *      schedule ở tầng dưới không gọi lên được, ADR-0002):
 *      - Chủ TT, Giáo vụ: mọi buổi, lọc theo GV/lớp/phòng, buổi trùng GV hoặc phòng được đánh dấu.
 *      - GV: chỉ buổi mình dạy. HV: chỉ buổi của lớp mình đang học.
 *      Người không được xem buổi nào thì mở chi tiết buổi đó nhận "not_found" (không lộ là buổi có tồn tại).
 * [EN] Role-scoped timetables (3E, G2-05). classes composes them because only it knows which teacher teaches and which
 *      student attends which class (the lower-tier schedule module cannot call up, ADR-0002):
 *      - Owners, staff: every session, filterable by teacher/class/room, with teacher or room clashes marked.
 *      - Teachers: only sessions they teach. Students: only sessions of classes they attend.
 *      Opening a session someone may not see gives "not_found" (never revealing that it exists).
 * @req 3E, 7
 * @see ADR-0002
 */
import type { SessionView } from "../accounts";
import { courseBriefs } from "../courses";
import type { DbClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import {
  clashFlags,
  classSessions,
  findSession,
  guestSessionIdsOf,
  makeupSuggestion,
  mayManageSchedule,
  roomKeyOf,
  sessionsBetween,
  sessionsByIds,
  timetableRange,
  type Clash,
  type ScheduleSession,
  type SessionTimeSuggestion,
  type TimetableView,
} from "../schedule";
import { studentIdOfUser } from "../students";
import { activeTeacherBriefs, teacherBriefs, teacherIdOfUser } from "../teachers";
import * as repo from "./repo";

/**
 * [VI] Phụ thuộc của phần đọc lịch (ClassesDeps cũng dùng được; khai riêng để không import vòng với service.ts).
 * [EN] Dependencies of the timetable reads (ClassesDeps fits too; declared here to avoid a cycle with service.ts).
 */
export interface TimetableDeps {
  db: DbClient;
  now: () => Date;
}

/** [VI] Một chỗ trùng kèm tên lớp kia, để hiện cho người dùng. / [EN] One clash with the other class's name. */
export interface ClashView {
  kind: "teacher" | "room";
  startsAt: Date;
  endsAt: Date;
  otherClassId: string;
  otherClassName: string;
  otherStartsAt: Date;
  otherEndsAt: Date;
}

/** [VI] Hiện tối đa bấy nhiêu chỗ trùng. / [EN] Show at most this many clashes. */
const MAX_CLASHES = 20;

/**
 * [VI] Thêm tên lớp vào danh sách chỗ trùng (tối đa 20 chỗ, theo giờ). / [EN] Adds class names to clashes (max 20).
 * @req 3E
 */
export async function describeClashes(
  db: DbClient,
  clashes: readonly Clash[],
): Promise<ClashView[]> {
  const shown = clashes.slice(0, MAX_CLASHES);
  const names = new Map(
    (await repo.classNames(db, [...new Set(shown.map((clash) => clash.other.classId))])).map(
      (row) => [row.id, row.name],
    ),
  );
  return shown.map((clash) => ({
    kind: clash.kind,
    startsAt: clash.startsAt,
    endsAt: clash.endsAt,
    otherClassId: clash.other.classId,
    otherClassName: names.get(clash.other.classId) ?? "Lớp khác",
    otherStartsAt: clash.other.startsAt,
    otherEndsAt: clash.other.endsAt,
  }));
}

/** [VI] Một buổi trên thời khóa biểu. / [EN] One session on the timetable. */
export interface TimetableEntry {
  id: string;
  classId: string;
  className: string;
  lessonNo: number;
  kind: "REGULAR" | "MAKEUP";
  status: "SCHEDULED" | "CANCELLED";
  startsAt: Date;
  endsAt: Date;
  teacherId: string | null;
  teacherName: string | null;
  online: boolean;
  room: string | null;
  moved: boolean;
  cancelReason: string | null;
  /** [VI] Chỉ admin thấy; null khi không trùng. / [EN] Admins only; null when no clash. */
  clash: { teacher: boolean; room: boolean } | null;
  /**
   * [VI] HV xem: đây là buổi học bù ở lớp khác (G2-20), không phải lớp mình.
   * [EN] Student view: a make-up sitting in another class (G2-20), not the student's own class.
   */
  guest: boolean;
}

/** [VI] Ai đang xem lịch. / [EN] Who is looking at the timetable. */
export type TimetableScope = "admin" | "teacher" | "student";

/** [VI] Bộ lọc của admin. / [EN] Admin filters. */
export interface TimetableFilters {
  teacherId?: string;
  classId?: string;
  room?: string;
}

/** [VI] Lựa chọn cho bộ lọc. / [EN] Filter choices. */
export interface TimetableOptions {
  teachers: { id: string; fullName: string }[];
  classes: { id: string; name: string }[];
  rooms: string[];
}

/** [VI] Thời khóa biểu đã ghép. / [EN] The composed timetable. */
export interface TimetableResult {
  scope: TimetableScope;
  view: TimetableView;
  day: string;
  today: string;
  entries: TimetableEntry[];
  /** [VI] Số buổi đang trùng (chỉ admin). / [EN] Sessions currently clashing (admins only). */
  clashCount: number;
  options: TimetableOptions | null;
  filters: TimetableFilters;
}

/** [VI] Ghép tên lớp, tên GV vào các buổi. / [EN] Adds class and teacher names to sessions. */
async function toEntries(
  db: DbClient,
  rows: readonly ScheduleSession[],
  guestIds: ReadonlySet<string> = new Set(),
): Promise<TimetableEntry[]> {
  const [classes, teachers] = await Promise.all([
    repo.classNames(db, [...new Set(rows.map((row) => row.classId))]),
    teacherBriefs(
      db,
      rows.flatMap((row) => (row.teacherId ? [row.teacherId] : [])),
    ),
  ]);
  const names = new Map(classes.map((row) => [row.id, row.name]));
  return rows.map((row) => ({
    id: row.id,
    classId: row.classId,
    className: names.get(row.classId) ?? "—",
    lessonNo: row.lessonNo,
    kind: row.kind,
    status: row.status,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    teacherId: row.teacherId,
    teacherName: row.teacherId ? (teachers.get(row.teacherId)?.fullName ?? null) : null,
    online: row.online,
    room: row.room,
    moved: row.movedFrom !== null,
    cancelReason: row.cancelReason,
    clash: null,
    guest: guestIds.has(row.id),
  }));
}

/** [VI] Phạm vi xem của một người. / [EN] A person's viewing scope. */
async function scopeOf(
  deps: TimetableDeps,
  session: SessionView,
): Promise<
  | { scope: "admin" }
  | { scope: "teacher"; teacherId: string; classIds: string[] }
  | { scope: "student"; classIds: string[]; guestSessionIds: string[] }
> {
  if (mayManageSchedule(deps, session)) return { scope: "admin" };
  const roles = session.user.roles;
  if (roles.includes("TEACHER")) {
    const teacherId = await teacherIdOfUser(deps.db, session.user.id);
    if (teacherId) {
      const classIds = (await repo.currentClassIdsOfTeacher(deps.db, teacherId)).map(
        (row) => row.classId,
      );
      return { scope: "teacher", teacherId, classIds };
    }
  }
  const studentId = roles.includes("STUDENT")
    ? await studentIdOfUser(deps.db, session.user.id)
    : null;
  const [classIds, guestSessionIds] = studentId
    ? await Promise.all([
        repo
          .activeClassIdsOfStudent(deps.db, studentId)
          .then((rows) => rows.map((row) => row.classId)),
        guestSessionIdsOf(deps.db, studentId),
      ])
    : [[], []];
  return { scope: "student", classIds, guestSessionIds };
}

/**
 * [VI] Buổi HV học bù ở lớp khác, rơi vào khoảng [from, to), bỏ buổi đã có trong lịch lớp mình.
 * [EN] Make-up sessions in other classes within [from, to), skipping ones already in the student's own list.
 */
async function guestSessionsBetween(
  db: DbClient,
  guestSessionIds: readonly string[],
  range: { from: Date; to: Date },
  own: readonly ScheduleSession[],
): Promise<ScheduleSession[]> {
  if (guestSessionIds.length === 0) return [];
  const seen = new Set(own.map((row) => row.id));
  return (await sessionsByIds(db, guestSessionIds)).filter(
    (row) => !seen.has(row.id) && row.startsAt >= range.from && row.startsAt < range.to,
  );
}

/**
 * [VI] Thời khóa biểu tuần hoặc tháng của người đang xem (mục 3E: mỗi vai trò chỉ thấy lịch của mình). Admin lọc được
 *      theo GV, lớp, phòng; bộ lọc của người khác bị bỏ qua.
 * [EN] The viewer's week or month timetable (3E: each role sees only its own schedule). Admins may filter by teacher,
 *      class and room; filters from anyone else are ignored.
 * @req 3E, 7
 */
export async function timetable(
  deps: TimetableDeps,
  session: SessionView,
  query: { view: TimetableView; day?: string } & TimetableFilters,
): Promise<TimetableResult> {
  const now = deps.now();
  const todayDate = vnToday(now);
  const range = timetableRange(query.view, query.day, todayDate);
  const who = await scopeOf(deps, session);
  const base = {
    view: query.view,
    day: range.day,
    today: todayDate.toISOString().slice(0, 10),
  };

  if (who.scope !== "admin") {
    const own = await sessionsBetween(
      deps.db,
      who.scope === "teacher"
        ? { from: range.from, to: range.to, teacherId: who.teacherId }
        : { from: range.from, to: range.to, classIds: who.classIds },
    );
    const guests =
      who.scope === "student"
        ? await guestSessionsBetween(deps.db, who.guestSessionIds, range, own)
        : [];
    const rows = [...own, ...guests].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    return {
      ...base,
      scope: who.scope,
      entries: await toEntries(deps.db, rows, new Set(guests.map((row) => row.id))),
      clashCount: 0,
      options: null,
      filters: {},
    };
  }

  const [classes, teachers] = await Promise.all([
    repo.openClassOptions(deps.db),
    activeTeacherBriefs(deps.db),
  ]);
  const rooms = [...new Set(classes.flatMap((row) => (row.room ? [row.room] : [])))].sort((a, b) =>
    a.localeCompare(b, "vi"),
  );
  const filters: TimetableFilters = {
    ...(query.teacherId && teachers.some((t) => t.id === query.teacherId)
      ? { teacherId: query.teacherId }
      : {}),
    ...(query.classId && classes.some((c) => c.id === query.classId)
      ? { classId: query.classId }
      : {}),
    ...(query.room?.trim() ? { room: query.room.trim() } : {}),
  };
  const roomKey = roomKeyOf(filters.room ?? null);
  const rows = await sessionsBetween(deps.db, {
    from: range.from,
    to: range.to,
    ...(filters.teacherId ? { teacherId: filters.teacherId } : {}),
    ...(filters.classId ? { classIds: [filters.classId] } : {}),
    ...(roomKey ? { roomKey } : {}),
  });
  // [VI] Đánh dấu trùng trên toàn bộ buổi trong khoảng, kể cả khi đang lọc (lọc theo GV vẫn thấy trùng phòng).
  // [EN] Clash marks use every session in the range, even when filtered (a teacher filter still shows room clashes).
  const all =
    Object.keys(filters).length === 0
      ? rows
      : await sessionsBetween(deps.db, { from: range.from, to: range.to });
  const flags = clashFlags(all.filter((row) => row.status === "SCHEDULED"));
  const entries = (await toEntries(deps.db, rows)).map((entry) => ({
    ...entry,
    clash: flags.get(entry.id) ?? null,
  }));
  return {
    ...base,
    scope: "admin",
    entries,
    clashCount: entries.filter((entry) => entry.clash !== null).length,
    options: {
      teachers: teachers.map((t) => ({ id: t.id, fullName: t.fullName })),
      classes: classes.map((c) => ({ id: c.id, name: c.name })),
      rooms,
    },
    filters,
  };
}

/** [VI] Số ngày nhìn tới cho "buổi sắp tới". / [EN] Days looked ahead for "upcoming sessions". */
export const UPCOMING_DAYS = 14;

/**
 * [VI] Các buổi chưa kết thúc của chính người xem (GV: buổi mình dạy; HV: lớp đang học) trong 14 ngày tới, gần trước,
 *      bỏ buổi đã nghỉ; cho thẻ "Buổi học tới" trên trang chủ (mục 2A.2). Admin nhận danh sách rỗng.
 * [EN] The viewer's own unfinished sessions (teacher: ones they teach; student: running classes) in the next 14 days,
 *      nearest first, cancelled ones dropped; for the home "Next lesson" card (section 2A.2). Admins get an empty list.
 * @req 3E, 7
 */
export async function upcomingSessions(
  deps: TimetableDeps,
  session: SessionView,
  limit = 3,
): Promise<TimetableEntry[]> {
  const now = deps.now();
  const who = await scopeOf(deps, session);
  if (who.scope === "admin") return [];
  if (who.scope === "student" && who.classIds.length === 0 && who.guestSessionIds.length === 0) {
    return [];
  }
  // [VI] Lấy từ 1 ngày trước để không sót buổi đang diễn ra. / [EN] Start a day back so a running session is kept.
  const from = new Date(now.getTime() - 86_400_000);
  const to = new Date(now.getTime() + UPCOMING_DAYS * 86_400_000);
  const own = await sessionsBetween(
    deps.db,
    who.scope === "teacher"
      ? { from, to, teacherId: who.teacherId }
      : { from, to, classIds: who.classIds },
  );
  const guests =
    who.scope === "student"
      ? await guestSessionsBetween(deps.db, who.guestSessionIds, { from, to }, own)
      : [];
  const next = [...own, ...guests]
    .filter((row) => row.status === "SCHEDULED" && row.endsAt.getTime() > now.getTime())
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .slice(0, Math.max(1, Math.min(limit, 10)));
  return toEntries(deps.db, next, new Set(guests.map((row) => row.id)));
}

/** [VI] Chi tiết một buổi. / [EN] One session in detail. */
export interface SessionDetail extends TimetableEntry {
  cancelledAt: Date | null;
  /** [VI] Buổi dạy bù: buổi nghỉ mà nó bù. / [EN] A make-up: the cancelled session it replaces. */
  makeupFor: { id: string; startsAt: Date } | null;
  /** [VI] Buổi nghỉ: buổi bù đã xếp. / [EN] A cancelled session: its scheduled make-up. */
  makeup: { id: string; startsAt: Date; status: "SCHEDULED" | "CANCELLED" } | null;
  canManage: boolean;
  /** [VI] Giờ dạy bù gợi ý (admin, buổi nghỉ chưa có bù). / [EN] Suggested make-up (admins, no make-up yet). */
  suggestion: SessionTimeSuggestion | null;
}

/** [VI] Kết quả mở chi tiết buổi. / [EN] Session detail outcome. */
export type SessionDetailResult =
  { ok: true; detail: SessionDetail } | { ok: false; reason: "not_found" };

/**
 * [VI] Chi tiết một buổi cho người được xem nó: admin xem mọi buổi; GV xem buổi mình dạy hoặc của lớp mình đang phụ
 *      trách; HV xem buổi của lớp mình đang học.
 * [EN] One session for someone allowed to see it: admins see all; teachers see sessions they teach or of classes they
 *      currently teach; students see sessions of classes they attend.
 * @req 3E, 7
 */
export async function sessionDetail(
  deps: TimetableDeps,
  session: SessionView,
  sessionId: string,
): Promise<SessionDetailResult> {
  const row = await findSession(deps.db, sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  const who = await scopeOf(deps, session);
  const allowed =
    who.scope === "admin" ||
    (who.scope === "teacher" &&
      (row.teacherId === who.teacherId || who.classIds.includes(row.classId))) ||
    (who.scope === "student" &&
      (who.classIds.includes(row.classId) || who.guestSessionIds.includes(row.id)));
  if (!allowed) return { ok: false, reason: "not_found" };
  const canManage = who.scope === "admin";
  const guestIds = new Set(
    who.scope === "student" && !who.classIds.includes(row.classId) ? [row.id] : [],
  );
  const [entries, original, suggestion] = await Promise.all([
    toEntries(deps.db, [row], guestIds),
    row.makeupForId ? findSession(deps.db, row.makeupForId) : Promise.resolve(null),
    canManage && row.status === "CANCELLED" && !row.makeup
      ? makeupSuggestion(deps.db, row, deps.now())
      : Promise.resolve(null),
  ]);
  const entry = entries[0];
  if (!entry) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    detail: {
      ...entry,
      cancelledAt: row.cancelledAt,
      makeupFor: original ? { id: original.id, startsAt: original.startsAt } : null,
      makeup: row.makeup,
      canManage,
      suggestion,
    },
  };
}

/** [VI] Tóm tắt lịch của một lớp. / [EN] A class's schedule summary. */
export interface ClassScheduleSummary {
  /** [VI] Số buổi khóa học yêu cầu. / [EN] Sessions the course requires. */
  sessionCount: number;
  /** [VI] Số bài đã có buổi (thường hoặc bù). / [EN] Lessons that have a session (regular or make-up). */
  planned: number;
  done: number;
  /** [VI] Buổi đã nghỉ mà chưa xếp bù. / [EN] Cancelled sessions with no make-up yet. */
  awaitingMakeup: number;
  upcoming: TimetableEntry[];
}

/**
 * [VI] Tóm tắt lịch của lớp cho trang lớp (admin): bao nhiêu bài đã có buổi, đã học, buổi nghỉ chờ dạy bù, 5 buổi sắp
 *      tới. Người không phải admin nhận null.
 * [EN] The class schedule summary for the class page (admins): lessons with a session, sessions done, cancellations
 *      awaiting a make-up, the next 5 sessions. Non-admins get null.
 * @req 3E
 */
export async function classScheduleSummary(
  deps: TimetableDeps,
  session: SessionView,
  input: { classId: string; courseId: string },
): Promise<ClassScheduleSummary | null> {
  if (!mayManageSchedule(deps, session)) return null;
  const now = deps.now();
  const [rows, courses] = await Promise.all([
    classSessions(deps.db, input.classId),
    courseBriefs(deps.db, [input.courseId]),
  ]);
  const live = rows.filter((row) => row.status === "SCHEDULED");
  const upcomingRows = live.filter((row) => row.endsAt > now).slice(0, 5);
  return {
    sessionCount: courses.get(input.courseId)?.sessionCount ?? 0,
    planned: new Set(live.map((row) => row.lessonNo)).size,
    done: live.filter((row) => row.endsAt <= now).length,
    awaitingMakeup: rows.filter((row) => row.status === "CANCELLED" && !row.makeup).length,
    upcoming: await toEntries(deps.db, upcomingRows),
  };
}
