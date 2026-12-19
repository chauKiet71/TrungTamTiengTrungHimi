/**
 * [VI] Luật thuần của thời khóa biểu (3E, G2-05). Không đọc DB, chạy được trên trình duyệt.
 *      - Giờ Việt Nam là UTC+7, không đổi giờ; ngày là nửa đêm UTC như cột `@db.Date`.
 *      - Sinh buổi: đi từng ngày từ ngày bắt đầu tới ngày kết thúc của lớp, gặp thứ có buổi thì xếp bài kế tiếp. Hết
 *        ngày mà chưa đủ bài thì báo số bài chưa xếp được.
 *      - Trùng lịch: hai buổi còn diễn ra, giờ chồng nhau (nối đuôi nhau thì không tính), cùng GV hoặc cùng phòng.
 *        Buổi online không có phòng nên không trùng phòng.
 *      - Dời buổi, dạy bù: ngày từ hôm nay tới 1 năm sau, giờ không qua nửa đêm, buổi tại phòng phải có phòng.
 * [EN] Pure timetable rules (3E, G2-05). No DB access; runs in the browser too.
 *      - Vietnam time is UTC+7 with no DST; days are UTC midnights like `@db.Date` columns.
 *      - Session planning walks each day from the class start to its end, placing the next lesson on each slot. Lessons
 *        that do not fit are reported.
 *      - A clash: two live sessions whose times overlap (back-to-back is fine) with the same teacher or the same room.
 *        Online sessions have no room, so they never clash on rooms.
 *      - Moves and make-ups: a date from today up to a year ahead, not past midnight, a room when in person.
 * @req 3E
 */
import { toSearchText } from "@ttt/shared";
import { parseIsoDate } from "../kernel/vn";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const VN_OFFSET_MINUTES = 7 * 60;

/** [VI] Giới hạn từng ô. / [EN] Field limits. */
export const SCHEDULE_LIMITS = {
  reason: { min: 3, max: 200 },
  room: 60,
  minutes: { min: 15, max: 480 },
  aheadDays: 365,
} as const;

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type ScheduleFieldIssue = "required" | "invalid" | "too_short" | "too_long" | "past";

/** [VI] Kết quả kiểm form. / [EN] Form check result. */
export type ScheduleParsed<T> =
  { ok: true; value: T } | { ok: false; errors: Record<string, ScheduleFieldIssue> };

/** [VI] Một buổi cố định trong tuần (như ClassSlot). / [EN] One weekly slot (like ClassSlot). */
export interface WeeklySlot {
  /** [VI] 1 = thứ Hai … 7 = Chủ nhật. / [EN] 1 = Monday … 7 = Sunday. */
  weekday: number;
  startMinute: number;
  durationMinutes: number;
}

/** [VI] Một buổi đã xếp giờ. / [EN] One planned session. */
export interface PlannedSession {
  lessonNo: number;
  startsAt: Date;
  endsAt: Date;
}

/**
 * [VI] Thời điểm của "ngày + phút từ 0h giờ Việt Nam". / [EN] The instant of "day + minutes after midnight, VN time".
 * @req 3E
 */
export function vnInstant(day: Date, minute: number): Date {
  return new Date(day.getTime() + (minute - VN_OFFSET_MINUTES) * MINUTE_MS);
}

/**
 * [VI] Ngày (nửa đêm UTC) và phút trong ngày theo giờ Việt Nam của một thời điểm.
 * [EN] The VN-time day (UTC midnight) and minute of day of an instant.
 * @req 3E
 */
export function vnParts(at: Date): { day: Date; minute: number } {
  const local = at.getTime() + VN_OFFSET_MINUTES * MINUTE_MS;
  const day = Math.floor(local / DAY_MS) * DAY_MS;
  return { day: new Date(day), minute: Math.round((local - day) / MINUTE_MS) };
}

/**
 * [VI] Thứ của một ngày: 1 = thứ Hai … 7 = Chủ nhật. / [EN] ISO weekday: 1 = Monday … 7 = Sunday.
 * @req 3E
 */
export function isoWeekday(day: Date): number {
  return ((day.getUTCDay() + 6) % 7) + 1;
}

/**
 * [VI] "YYYY-MM-DD" của ngày (nửa đêm UTC). / [EN] "YYYY-MM-DD" of a day (UTC midnight).
 * @req 3E
 */
export function isoDate(day: Date): string {
  return day.toISOString().slice(0, 10);
}

/**
 * [VI] Xếp giờ cho các bài `lessonNos` (theo thứ tự) trên lịch tuần, từ `startsOn` tới hết `endsOn`, bỏ qua buổi bắt đầu
 *      trước `notBefore`. Bài không còn chỗ trả về trong `unplaced`.
 * [EN] Places lessons `lessonNos` (in order) on the weekly slots from `startsOn` through `endsOn`, skipping sessions
 *      starting before `notBefore`. Lessons that do not fit come back in `unplaced`.
 * @req 3E
 */
export function planSessions(input: {
  slots: readonly WeeklySlot[];
  startsOn: Date;
  endsOn: Date;
  lessonNos: readonly number[];
  notBefore: Date;
}): { planned: PlannedSession[]; unplaced: number[] } {
  const queue = [...input.lessonNos];
  const planned: PlannedSession[] = [];
  const slots = [...input.slots].sort((a, b) => a.startMinute - b.startMinute);
  if (slots.length > 0) {
    for (
      let day = input.startsOn.getTime();
      day <= input.endsOn.getTime() && queue.length > 0;
      day += DAY_MS
    ) {
      const date = new Date(day);
      for (const slot of slots) {
        if (slot.weekday !== isoWeekday(date)) continue;
        const startsAt = vnInstant(date, slot.startMinute);
        if (startsAt < input.notBefore) continue;
        const lessonNo = queue.shift();
        if (lessonNo === undefined) break;
        planned.push({
          lessonNo,
          startsAt,
          endsAt: new Date(startsAt.getTime() + slot.durationMinutes * MINUTE_MS),
        });
      }
    }
  }
  return { planned, unplaced: queue };
}

/**
 * [VI] Khóa phòng để so trùng: bỏ dấu, chữ thường, gọn khoảng trắng ("Phòng  1" = "phong 1"). Online thì null.
 * [EN] Room key for clash checks: accent-free, lower-case, collapsed spaces ("Phòng  1" = "phong 1"). Null online.
 * @req 3E
 */
export function roomKeyOf(room: string | null): string | null {
  if (room === null) return null;
  const key = toSearchText(room);
  return key === "" ? null : key;
}

/** [VI] Một buổi để kiểm trùng. / [EN] A session for clash checks. */
export interface Booking {
  /** [VI] Buổi chưa lưu thì không có id. / [EN] Unsaved sessions have no id. */
  id?: string;
  classId: string;
  startsAt: Date;
  endsAt: Date;
  teacherId: string | null;
  roomKey: string | null;
}

/** [VI] Một chỗ trùng: buổi đang xét trùng với buổi khác. / [EN] One clash: a candidate against another session. */
export interface Clash {
  kind: "teacher" | "room";
  /** [VI] Giờ của buổi đang xét. / [EN] The candidate's time. */
  startsAt: Date;
  endsAt: Date;
  other: Required<Pick<Booking, "id">> & Booking;
}

const overlaps = (a: Booking, b: Booking) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

/**
 * [VI] Các chỗ trùng giữa buổi đang xét và buổi đã có (cùng GV hoặc cùng phòng, giờ chồng nhau). Một buổi không trùng
 *      với chính nó. Sắp theo giờ.
 * [EN] Clashes between candidates and existing sessions (same teacher or room, overlapping times). A session never
 *      clashes with itself. Sorted by time.
 * @req 3E
 */
export function findClashes(
  candidates: readonly Booking[],
  others: readonly (Booking & { id: string })[],
): Clash[] {
  const clashes: Clash[] = [];
  for (const candidate of candidates) {
    for (const other of others) {
      if (candidate.id !== undefined && candidate.id === other.id) continue;
      if (!overlaps(candidate, other)) continue;
      const base = { startsAt: candidate.startsAt, endsAt: candidate.endsAt, other };
      if (candidate.teacherId !== null && candidate.teacherId === other.teacherId) {
        clashes.push({ kind: "teacher", ...base });
      }
      if (candidate.roomKey !== null && candidate.roomKey === other.roomKey) {
        clashes.push({ kind: "room", ...base });
      }
    }
  }
  return clashes.sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.kind.localeCompare(b.kind),
  );
}

/**
 * [VI] Trong một nhóm buổi (ví dụ một tuần), buổi nào trùng GV, buổi nào trùng phòng với buổi khác trong nhóm.
 * [EN] Within a group of sessions (e.g. one week), which ones clash on teacher or room with another in the group.
 * @req 3E
 */
export function clashFlags(
  sessions: readonly (Booking & { id: string })[],
): Map<string, { teacher: boolean; room: boolean }> {
  const flags = new Map<string, { teacher: boolean; room: boolean }>();
  // [VI] Mỗi cặp được xét hai chiều nên đánh dấu buổi "other" là đủ cho cả hai buổi.
  // [EN] Each pair is seen both ways, so marking "other" covers both sessions.
  for (const clash of findClashes(sessions, sessions)) {
    const flag = flags.get(clash.other.id) ?? { teacher: false, room: false };
    flag[clash.kind] = true;
    flags.set(clash.other.id, flag);
  }
  return flags;
}

/** [VI] Form dời buổi hoặc xếp dạy bù (chuỗi thô). / [EN] The move or make-up form (raw strings). */
export interface SessionTimeInput {
  date: string;
  start: string;
  duration: string;
  room: string;
}

/** [VI] Giờ mới đã kiểm. / [EN] The validated new time. */
export interface SessionTime {
  startsAt: Date;
  endsAt: Date;
  room: string | null;
  roomKey: string | null;
}

const collapse = (text: string) => text.trim().replace(/\s+/g, " ");

/** [VI] "18:30" → 1110 (phút từ 0h); sai dạng thì null. / [EN] "18:30" → 1110 (minutes after midnight); null if bad. */
function clockMinutes(text: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
}

/**
 * [VI] Kiểm form giờ mới của một buổi. `today` là hôm nay theo giờ Việt Nam; buổi online thì bỏ qua phòng.
 * [EN] Validates a session's new time. `today` is today in Vietnam time; online sessions ignore the room.
 * @req 3E
 */
export function parseSessionTime(
  input: SessionTimeInput,
  options: { online: boolean; today: Date },
): ScheduleParsed<SessionTime> {
  const errors: Record<string, ScheduleFieldIssue> = {};
  const dateText = input.date.trim();
  const day = dateText === "" ? null : parseIsoDate(dateText);
  if (dateText === "") errors.date = "required";
  else if (!day) errors.date = "invalid";
  else if (day < options.today) errors.date = "past";
  else if (day.getTime() - options.today.getTime() > SCHEDULE_LIMITS.aheadDays * DAY_MS) {
    errors.date = "invalid";
  }

  const start = input.start.trim() === "" ? null : clockMinutes(input.start);
  if (input.start.trim() === "") errors.start = "required";
  else if (start === null) errors.start = "invalid";

  const durationText = input.duration.trim();
  const duration = /^\d{1,3}$/.test(durationText) ? Number(durationText) : null;
  if (durationText === "") errors.duration = "required";
  else if (
    duration === null ||
    duration < SCHEDULE_LIMITS.minutes.min ||
    duration > SCHEDULE_LIMITS.minutes.max ||
    (start !== null && start + duration > 24 * 60)
  ) {
    errors.duration = "invalid";
  }

  const room = options.online ? null : collapse(input.room) || null;
  if (!options.online && room === null) errors.room = "required";
  else if (room && room.length > SCHEDULE_LIMITS.room) errors.room = "too_long";

  if (Object.keys(errors).length > 0 || !day || start === null || duration === null) {
    return { ok: false, errors };
  }
  const startsAt = vnInstant(day, start);
  return {
    ok: true,
    value: {
      startsAt,
      endsAt: new Date(startsAt.getTime() + duration * MINUTE_MS),
      room,
      roomKey: roomKeyOf(room),
    },
  };
}

/**
 * [VI] Kiểm lý do báo nghỉ: bắt buộc, 3–200 ký tự. / [EN] Validates a cancellation reason: required, 3–200 chars.
 * @req 3E
 */
export function parseReason(text: string): ScheduleParsed<string> {
  const reason = collapse(text);
  if (reason === "") return { ok: false, errors: { reason: "required" } };
  if (reason.length < SCHEDULE_LIMITS.reason.min)
    return { ok: false, errors: { reason: "too_short" } };
  if (reason.length > SCHEDULE_LIMITS.reason.max)
    return { ok: false, errors: { reason: "too_long" } };
  return { ok: true, value: reason };
}

/**
 * [VI] Đề xuất giờ dạy bù: "nối cuối khóa" theo đúng thứ và giờ học quen thuộc của lớp, tức buổi trống đầu tiên sau buổi
 *      cuối cùng của lớp (và sau lúc này). Lớp chưa có buổi thường nào thì không đề xuất. G2-19: bỏ qua các ngày nghỉ
 *      trong `skipDays` ("YYYY-MM-DD").
 * [EN] Suggests a make-up time: "append to the end of the course" on the class's usual weekday and time, i.e. the first
 *      slot after the class's last session (and after now). No suggestion when the class has no regular sessions.
 *      G2-19: skips the days off in `skipDays` ("YYYY-MM-DD").
 * @req 3E, S
 */
export function proposeMakeup(
  sessions: readonly {
    kind: "REGULAR" | "MAKEUP";
    status: "SCHEDULED" | "CANCELLED";
    startsAt: Date;
    endsAt: Date;
  }[],
  now: Date,
  skipDays: ReadonlySet<string> = new Set(),
): { date: string; start: number; duration: number } | null {
  const pattern = new Map<string, WeeklySlot>();
  for (const session of sessions) {
    if (session.kind !== "REGULAR") continue;
    const { day, minute } = vnParts(session.startsAt);
    const slot = {
      weekday: isoWeekday(day),
      startMinute: minute,
      durationMinutes: Math.round(
        (session.endsAt.getTime() - session.startsAt.getTime()) / MINUTE_MS,
      ),
    };
    pattern.set(`${String(slot.weekday)}@${String(slot.startMinute)}`, slot);
  }
  if (pattern.size === 0) return null;
  // [VI] Tính cả buổi đã nghỉ: buổi nghỉ là buổi cuối thì không đề xuất đúng giờ của chính nó.
  // [EN] Cancelled sessions count too, so a cancelled last session is never suggested at its own time.
  const latest = Math.max(now.getTime(), ...sessions.map((session) => session.startsAt.getTime()));
  const from = vnParts(new Date(latest)).day;
  const slots = [...pattern.values()].sort((a, b) => a.startMinute - b.startMinute);
  // [VI] Cửa sổ đủ rộng để vượt qua đợt nghỉ dài nhất (60 ngày). / [EN] Wide enough to clear the longest break (60 days).
  for (let offset = 0; offset <= 80; offset += 1) {
    const day = new Date(from.getTime() + offset * DAY_MS);
    if (skipDays.has(isoDate(day))) continue;
    for (const slot of slots) {
      if (slot.weekday !== isoWeekday(day)) continue;
      if (vnInstant(day, slot.startMinute).getTime() <= latest) continue;
      return { date: isoDate(day), start: slot.startMinute, duration: slot.durationMinutes };
    }
  }
  return null;
}

/** [VI] Kiểu xem thời khóa biểu. / [EN] Timetable view. */
export type TimetableView = "week" | "month";

/**
 * [VI] Khoảng thời gian cần tải cho một kiểu xem: tuần từ thứ Hai tới hết Chủ nhật; tháng gồm cả các ngày đầu/cuối lưới
 *      (6 tuần từ thứ Hai trước ngày 1). `day` là "YYYY-MM-DD"; sai dạng thì lấy hôm nay.
 * [EN] The time range to load for a view: a week from Monday through Sunday; a month including the grid's leading and
 *      trailing days (6 weeks from the Monday before the 1st). `day` is "YYYY-MM-DD"; malformed means today.
 * @req 3E
 */
export function timetableRange(
  view: TimetableView,
  day: string | undefined,
  today: Date,
): { day: string; from: Date; to: Date } {
  const chosen = (day ? parseIsoDate(day) : null) ?? today;
  const anchor =
    view === "week" ? chosen : new Date(Date.UTC(chosen.getUTCFullYear(), chosen.getUTCMonth(), 1));
  const monday = new Date(anchor.getTime() - (isoWeekday(anchor) - 1) * DAY_MS);
  const days = view === "week" ? 7 : 42;
  return {
    day: isoDate(chosen),
    from: vnInstant(monday, 0),
    to: vnInstant(new Date(monday.getTime() + days * DAY_MS), 0),
  };
}
