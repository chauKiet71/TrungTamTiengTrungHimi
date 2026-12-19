/**
 * [VI] Dịch vụ lịch nghỉ lễ (mục S, G2-19):
 *      - Xem một năm: ngày nghỉ đã xác nhận và ngày gợi ý chưa xác nhận (lễ cố định, Tết, Giỗ Tổ).
 *      - Thêm ngày nghỉ riêng, xác nhận ngày gợi ý: ghi dòng Holiday, audit `holiday.added`, phát `holiday.confirmed`
 *        trong cùng transaction (ADR-0003) để `tuition` lùi hạn và `notifications` báo admin số buổi cần dời.
 *      - Xóa ngày nghỉ chưa qua: audit `holiday.removed`; buổi đã dời giữ nguyên.
 *      - Cổng cho module tầng trên: tập ngày nghỉ trong một khoảng (không kiểm quyền, module gọi tự kiểm).
 *      Chỉ Chủ TT và Giáo vụ (`holiday.manage`).
 * [EN] Holiday service (section S, G2-19):
 *      - A year view: confirmed days off and unconfirmed suggestions (fixed holidays, Tết, Hung Kings' day).
 *      - Adding a custom day or confirming a suggestion writes a Holiday row, audits `holiday.added` and emits
 *        `holiday.confirmed` in the same transaction (ADR-0003) so `tuition` moves due dates and `notifications` tells
 *        admins how many sessions need moving.
 *      - Removing a day not yet past audits `holiday.removed`; sessions already moved stay moved.
 *      - A port for higher tiers: the set of days off in a range (no permission check; callers check).
 *      Owners and staff only (`holiday.manage`).
 * @req S, 7
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can, type Grant } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { emitEvent } from "../kernel/events";
import { isUniqueViolation, type DbClient, type Transact, type TxClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import * as repo from "./repo";
import {
  holidaySuggestions,
  parseHolidayInput,
  type HolidayFieldIssue,
  type HolidayKindId,
  type HolidaySuggestion,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface HolidaysDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/**
 * [VI] Phần phiên cần dùng (cùng tầng với accounts nên không import kiểu của accounts).
 * [EN] The session parts needed (same tier as accounts, so accounts' types are not imported).
 */
export interface HolidaySession {
  user: { id: string; roles: readonly Role[]; grants: readonly Grant[] };
}

/** [VI] Một ngày nghỉ đã xác nhận. / [EN] One confirmed day off. */
export interface HolidayView {
  id: string;
  /** [VI] "YYYY-MM-DD". / [EN] "YYYY-MM-DD". */
  day: string;
  name: string;
  kind: HolidayKindId;
  createdAt: Date;
  /** [VI] Ngày đã qua (theo giờ VN) thì không xóa được. / [EN] Past days (Vietnam time) cannot be removed. */
  past: boolean;
}

/** [VI] Lý do thất bại. / [EN] Failure reasons. */
export type HolidayFailure =
  | { ok: false; reason: "forbidden" | "not_found" | "exists" | "past" | "not_suggested" }
  | { ok: false; reason: "invalid"; errors: Partial<Record<"day" | "name", HolidayFieldIssue>> };

const HolidayId = z.uuid();

const mayManage = (session: HolidaySession) =>
  can(
    { userId: session.user.id, grants: session.user.grants, recentTwoFactor: false },
    "holiday.manage",
  ).allowed;

const auditActor = (session: HolidaySession) => {
  const role = session.user.roles[0];
  if (!role) throw new Error("[holidays] phiên không có vai trò / session without a role");
  return { kind: "user" as const, userId: session.user.id, role };
};

const isoOf = (day: Date) => day.toISOString().slice(0, 10);
const dateOf = (iso: string) => new Date(`${iso}T00:00:00Z`);

function toView(
  row: Awaited<ReturnType<typeof repo.holidaysBetween>>[number],
  today: Date,
): HolidayView {
  return {
    id: row.id,
    day: isoOf(row.day),
    name: row.name,
    kind: row.kind,
    createdAt: row.createdAt,
    past: row.day.getTime() < today.getTime(),
  };
}

/** [VI] Trang lịch nghỉ của một năm. / [EN] A year's holiday page. */
export interface HolidayYearView {
  year: number;
  holidays: HolidayView[];
  /** [VI] Gợi ý chưa xác nhận, ngày chưa qua. / [EN] Unconfirmed suggestions not yet past. */
  suggestions: HolidaySuggestion[];
}

/**
 * [VI] Ngày nghỉ đã xác nhận và gợi ý còn lại của năm `year` (gợi ý đã qua thì bỏ). Không có quyền thì null.
 * [EN] Confirmed days off and remaining suggestions for `year` (past suggestions dropped). Null without permission.
 * @req S, 7
 */
export async function holidayYear(
  deps: HolidaysDeps,
  session: HolidaySession,
  year: number,
): Promise<HolidayYearView | null> {
  if (!mayManage(session)) return null;
  const today = vnToday(deps.now());
  const rows = await repo.holidaysBetween(
    deps.db,
    dateOf(`${String(year)}-01-01`),
    dateOf(`${String(year)}-12-31`),
  );
  const taken = new Set(rows.map((row) => isoOf(row.day)));
  const todayIso = isoOf(today);
  return {
    year,
    holidays: rows.map((row) => toView(row, today)),
    suggestions: holidaySuggestions(year).filter(
      (item) => !taken.has(item.day) && item.day >= todayIso,
    ),
  };
}

/** [VI] Kết quả thêm ngày nghỉ. / [EN] Add result. */
export type AddHolidayResult = { ok: true; holidayId: string; day: string } | HolidayFailure;

/** [VI] Ghi một ngày nghỉ, audit và phát sự kiện. / [EN] Writes a day off, audits and emits. */
async function insertDay(
  deps: HolidaysDeps,
  session: HolidaySession,
  data: { day: string; name: string; kind: HolidayKindId },
): Promise<AddHolidayResult> {
  const now = deps.now();
  if (dateOf(data.day).getTime() < vnToday(now).getTime()) return { ok: false, reason: "past" };
  try {
    return await deps.transact(async (tx) => {
      const { id } = await repo.insertHoliday(tx, {
        day: dateOf(data.day),
        name: data.name,
        kind: data.kind,
        createdById: session.user.id,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "holiday.added",
        resource: { type: "Holiday", id },
        metadata: { day: data.day, kind: data.kind },
      });
      await emitEvent(tx, {
        type: "holiday.confirmed",
        aggregateId: id,
        payload: { holidayId: id, startDate: data.day, endDate: data.day },
        actor: { kind: "user", id: session.user.id },
        occurredAt: now,
      });
      return { ok: true as const, holidayId: id, day: data.day };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "exists" };
    throw error;
  }
}

/**
 * [VI] Thêm ngày nghỉ riêng của trung tâm (từ hôm nay trở đi). / [EN] Adds the center's own day off (today onwards).
 * @req S, 7
 */
export async function addHoliday(
  deps: HolidaysDeps,
  session: HolidaySession,
  input: { day: unknown; name: unknown },
): Promise<AddHolidayResult> {
  if (!mayManage(session)) return { ok: false, reason: "forbidden" };
  const parsed = parseHolidayInput(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  return insertDay(deps, session, { ...parsed.value, kind: "CUSTOM" });
}

/**
 * [VI] Xác nhận một ngày gợi ý (lễ cố định hoặc âm lịch). Ngày không có trong gợi ý của năm thì từ chối.
 * [EN] Confirms a suggested day (fixed or lunar). Days not among the year's suggestions are refused.
 * @req S, 7
 */
export async function confirmSuggestion(
  deps: HolidaysDeps,
  session: HolidaySession,
  input: { day: unknown },
): Promise<AddHolidayResult> {
  if (!mayManage(session)) return { ok: false, reason: "forbidden" };
  const day = typeof input.day === "string" ? input.day : "";
  const year = Number(day.slice(0, 4));
  const found = Number.isInteger(year)
    ? holidaySuggestions(year).find((item) => item.day === day)
    : undefined;
  if (!found) return { ok: false, reason: "not_suggested" };
  return insertDay(deps, session, { day: found.day, name: found.name, kind: found.kind });
}

/**
 * [VI] Xóa một ngày nghỉ chưa qua. Buổi học đã dời và hạn học phí đã lùi giữ nguyên.
 * [EN] Removes a day off that is not past. Moved sessions and shifted due dates stay as they are.
 * @req S, 7
 */
export async function removeHoliday(
  deps: HolidaysDeps,
  session: HolidaySession,
  input: { holidayId: string },
): Promise<{ ok: true; day: string } | HolidayFailure> {
  if (!mayManage(session)) return { ok: false, reason: "forbidden" };
  if (!HolidayId.safeParse(input.holidayId).success) return { ok: false, reason: "not_found" };
  const row = await repo.findHoliday(deps.db, input.holidayId);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.day.getTime() < vnToday(deps.now()).getTime()) return { ok: false, reason: "past" };
  return deps.transact(async (tx) => {
    if ((await repo.deleteHoliday(tx, row.id)) === 0) {
      return { ok: false as const, reason: "not_found" as const };
    }
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "holiday.removed",
      resource: { type: "Holiday", id: row.id },
      metadata: { day: isoOf(row.day), kind: row.kind },
    });
    return { ok: true as const, day: isoOf(row.day) };
  });
}

/** [VI] Một ngày nghỉ cho module khác. / [EN] A day off for other modules. */
export interface DayOff {
  id: string;
  day: string;
  name: string;
}

/**
 * [VI] Cổng cho module tầng trên: ngày nghỉ trong khoảng ["YYYY-MM-DD", "YYYY-MM-DD"], theo ngày. Không kiểm quyền.
 * [EN] Port for higher tiers: days off within the inclusive range, by day. No permission check.
 * @req S
 */
export async function daysOffBetween(
  db: DbClient | TxClient,
  from: string,
  to: string,
): Promise<DayOff[]> {
  const rows = await repo.holidaysBetween(db, dateOf(from), dateOf(to));
  return rows.map((row) => ({ id: row.id, day: isoOf(row.day), name: row.name }));
}
