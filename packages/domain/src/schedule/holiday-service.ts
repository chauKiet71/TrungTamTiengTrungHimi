/**
 * [VI] Buổi học rơi vào ngày nghỉ (mục S, G2-19). Danh sách tính trực tiếp từ ngày nghỉ đã chốt và buổi còn diễn ra,
 *      nên lớp tạo sau khi chốt ngày nghỉ cũng hiện ra. Mỗi buổi có giờ đề xuất "nối cuối khóa" bỏ qua ngày nghỉ; bấm
 *      "Dời theo đề xuất" thì dời buổi, phát `session.rescheduled` với cause `holiday` để notifications báo lớp.
 * [EN] Sessions that fall on days off (section S, G2-19). The list is computed live from confirmed days off and live
 *      sessions, so classes created after a day off was confirmed show up too. Each session gets an "append to the end
 *      of the course" suggestion that skips days off; "Move as suggested" moves it and emits `session.rescheduled` with
 *      cause `holiday`, so notifications tells the class.
 * @req S, 3E
 * @see ADR-0003
 */
import type { SessionView } from "../accounts";
import { daysOffBetween, shiftIsoDay, type DayOff } from "../holidays";
import { vnToday } from "../kernel/vn";
import * as repo from "./repo";
import { isoDate, proposeMakeup, vnInstant, vnParts } from "./rules";
import {
  applyMove,
  clashesOf,
  findSession,
  HOLIDAY_LOOKAHEAD_DAYS,
  mayManageSchedule,
  type ScheduleDeps,
  type ScheduleSession,
  type SessionActionResult,
} from "./service";

/** [VI] Giờ đề xuất để dời buổi (start = phút từ 0h). / [EN] A suggested new time (start = minutes after midnight). */
export interface HolidayMoveSuggestion {
  date: string;
  start: number;
  duration: number;
}

/** [VI] Một buổi rơi vào ngày nghỉ. / [EN] One session on a day off. */
export interface HolidayImpact {
  session: ScheduleSession;
  holiday: DayOff;
  suggestion: HolidayMoveSuggestion | null;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

type Booked = {
  kind: "REGULAR" | "MAKEUP";
  status: "SCHEDULED" | "CANCELLED";
  startsAt: Date;
  endsAt: Date;
};

const dayStart = (day: string) => new Date(`${day}T00:00:00.000Z`);
const clockText = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** [VI] Số lần thử giờ kế tiếp khi giờ đề xuất bị trùng. / [EN] Retries when a suggested slot clashes. */
const MAX_TRIES = 6;

/**
 * [VI] Đề xuất cho các buổi rơi vào ngày nghỉ của một lớp: "nối cuối khóa", bỏ qua ngày nghỉ, và bỏ giờ trùng GV/phòng
 *      với lớp khác (thử giờ kế tiếp). Đề xuất trước coi như đã xếp, nên hai buổi cùng lớp không trùng giờ nhau.
 * [EN] Suggestions for one class's sessions on days off: "append to the end", skipping days off and slots where the
 *      teacher or room clash with another class (tries the next slot). Each suggestion counts as booked before the
 *      next, so two sessions of the same class never share a slot.
 */
async function suggestForClass(
  db: repo.ScheduleDb,
  classSessions: readonly ScheduleSession[],
  affected: readonly ScheduleSession[],
  now: Date,
  skipDays: ReadonlySet<string>,
): Promise<Map<string, HolidayMoveSuggestion | null>> {
  const booked: Booked[] = classSessions.map((row) => ({
    kind: row.kind,
    status: row.status,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
  }));
  const out = new Map<string, HolidayMoveSuggestion | null>();
  for (const row of affected) {
    let found: HolidayMoveSuggestion | null = null;
    for (let attempt = 0; attempt < MAX_TRIES && !found; attempt += 1) {
      const proposal = proposeMakeup(booked, now, skipDays);
      if (!proposal) break;
      const startsAt = vnInstant(dayStart(proposal.date), proposal.start);
      const slot = {
        startsAt,
        endsAt: new Date(startsAt.getTime() + proposal.duration * MINUTE_MS),
      };
      const clashes = await clashesOf(db, { ...row, ...slot });
      // [VI] Giờ trùng: đánh dấu đã dùng (buổi nghỉ) để lần sau đề xuất giờ sau nó.
      // [EN] Clashing slot: mark it used (as a cancelled one) so the next try comes after it.
      booked.push({
        kind: "MAKEUP",
        status: clashes.length > 0 ? "CANCELLED" : "SCHEDULED",
        ...slot,
      });
      if (clashes.length === 0) found = proposal;
    }
    out.set(row.id, found);
  }
  return out;
}

async function impactsOf(deps: ScheduleDeps): Promise<HolidayImpact[]> {
  const now = deps.now();
  const today = isoDate(vnToday(now));
  const daysOff = await daysOffBetween(deps.db, today, shiftIsoDay(today, HOLIDAY_LOOKAHEAD_DAYS));
  const first = daysOff[0];
  const last = daysOff[daysOff.length - 1];
  if (!first || !last) return [];
  const byDay = new Map(daysOff.map((off) => [off.day, off]));
  const rows = await repo.sessionsInRange(deps.db, {
    from: vnInstant(dayStart(first.day), 0),
    to: vnInstant(new Date(dayStart(last.day).getTime() + DAY_MS), 0),
  });
  const hits = rows.flatMap((row) => {
    const holiday = byDay.get(isoDate(vnParts(row.startsAt).day));
    return row.status === "SCHEDULED" && row.startsAt > now && holiday ? [{ row, holiday }] : [];
  });
  const skipDays = new Set(byDay.keys());
  const suggestions = new Map<string, HolidayMoveSuggestion | null>();
  for (const classId of new Set(hits.map((hit) => hit.row.classId))) {
    const affected = hits.filter((hit) => hit.row.classId === classId).map((hit) => hit.row);
    const all = await repo.sessionsOfClass(deps.db, classId);
    const ofClass = await suggestForClass(deps.db, all, affected, now, skipDays);
    for (const [id, value] of ofClass) suggestions.set(id, value);
  }
  return hits.map(({ row, holiday }) => ({
    session: row,
    holiday,
    suggestion: suggestions.get(row.id) ?? null,
  }));
}

/**
 * [VI] Các buổi còn diễn ra (chưa bắt đầu) rơi vào ngày nghỉ sắp tới, theo giờ, kèm giờ đề xuất. Chỉ người có quyền
 *      xếp lịch; người khác nhận null.
 * [EN] Live sessions (not started) on upcoming days off, by time, with suggestions. Schedulers only; others get null.
 * @req S, 3E
 */
export async function holidayImpacts(
  deps: ScheduleDeps,
  session: SessionView,
): Promise<HolidayImpact[] | null> {
  if (!mayManageSchedule(deps, session)) return null;
  return impactsOf(deps);
}

/**
 * [VI] Số buổi rơi vào ngày nghỉ sắp tới (thẻ "Việc hôm nay" của Giáo vụ). Người không có quyền xếp lịch nhận 0.
 * [EN] Count of sessions on upcoming days off (staff "Today" card). People who cannot schedule get 0.
 * @req S
 */
export async function holidayImpactCount(
  deps: ScheduleDeps,
  session: SessionView,
): Promise<number> {
  return (await holidayImpacts(deps, session))?.length ?? 0;
}

/**
 * [VI] Dời một buổi rơi vào ngày nghỉ sang giờ đề xuất. Buổi không còn nằm trên ngày nghỉ thì "conflict"; không có đề
 *      xuất thì "no_suggestion" (Giáo vụ dời tay). Trùng GV/phòng thì trả danh sách như dời tay; "Vẫn dời" mới lưu.
 * [EN] Moves a session on a day off to its suggested time. A session no longer on a day off is a "conflict"; without a
 *      suggestion it is "no_suggestion" (staff move it by hand). Clashes come back like a manual move; "Move anyway"
 *      saves.
 * @req S, 3E
 */
export async function moveForHoliday(
  deps: ScheduleDeps,
  session: SessionView,
  input: { sessionId: string; acceptClashes: boolean },
): Promise<SessionActionResult> {
  if (!mayManageSchedule(deps, session)) return { ok: false, reason: "forbidden" };
  const row = await findSession(deps.db, input.sessionId);
  if (!row) return { ok: false, reason: "not_found" };
  const impact = (await impactsOf(deps)).find((item) => item.session.id === row.id);
  if (!impact) return { ok: false, reason: "conflict" };
  if (!impact.suggestion) return { ok: false, reason: "no_suggestion" };
  return applyMove(deps, session, row, {
    time: {
      date: impact.suggestion.date,
      start: clockText(impact.suggestion.start),
      duration: String(impact.suggestion.duration),
      room: row.room ?? "",
    },
    acceptClashes: input.acceptClashes,
    cause: { kind: "holiday", holidayId: impact.holiday.id },
  });
}
