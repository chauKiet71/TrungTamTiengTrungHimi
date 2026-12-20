/**
 * [VI] Gọi video lớp (4P, S, R, 5, G4-02):
 *      - Mở cuộc gọi: Chủ TT, Giáo vụ, GV của lớp (hoặc GV dạy buổi đó), chỉ trong khung giờ buổi học ±15 phút. HV không
 *        mở được. Buổi đã nghỉ, lớp không còn học, ngày nghỉ lễ (trừ buổi đã dời sang ngày đó) đều bị chặn. Tối đa 2 lớp
 *        gọi cùng lúc (mục 10).
 *      - Vào phòng: chỉ khi phòng đang mở và còn trong khung giờ. HV phải đang học lớp, hoặc là HV học bù của đúng buổi
 *        đó (mục 5); HV bảo lưu hay đã rời lớp không vào được. Token LiveKit chỉ cấp sau các bước trên.
 *      - Kết thúc: chủ phòng bấm, hoặc tác vụ worker đóng phòng đã hết khung giờ. Đóng phòng phát `call.ended`.
 *      Mở và kết thúc có ghi audit.
 * [EN] Class video calls (4P, S, R, 5, G4-02):
 *      - Opening: owners, staff and the class's teacher (or the session's teacher), only within the session window
 *        ±15 minutes. Students never open. Cancelled sessions, classes no longer running and days off (unless the
 *        session was moved onto that day) are blocked. At most 2 classes call at once (section 10).
 *      - Joining: only while the room is open and within the window. Students must be active in the class, or be a
 *        make-up student of that very session (section 5); reserved or departed students cannot join. LiveKit tokens
 *        are issued only after these checks.
 *      - Ending: the host ends it, or a worker job closes rooms past their window. Closing emits `call.ended`.
 *      Opening and ending are audited.
 * @req 4P, S, R, 5, 7, 10
 * @see ADR-0002
 */
import { recordAudit } from "@ttt/audit";
import { can, type Actor } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { toActor, type SessionView } from "../accounts";
import { classAccessFacts, classIdsOfStudent, classIdsOfTeacher } from "../classes";
import { daysOffBetween } from "../holidays";
import { emitEvent } from "../kernel/events";
import type { DbClient, Transact, TxClient } from "../kernel/runtime";
import {
  findSession,
  guestSessionIdsOf,
  isoDate,
  vnParts,
  type ScheduleSession,
} from "../schedule";
import { studentBriefs, studentIdOfUser } from "../students";
import { teacherIdOfUser } from "../teachers";
import type { CallMedia } from "./media";
import * as repo from "./repo";
import {
  CALL_LIMITS,
  callBlock,
  callWindow,
  publishSourcesFor,
  roomNameOf,
  summarizePresence,
  tokenTtlSeconds,
  type CallBlock,
  type CallRole,
  type CallWindow,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface CallsDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
  media: CallMedia;
}

/** [VI] Lý do thất bại. / [EN] Failure reasons. */
export type CallFailureReason = "not_found" | "forbidden" | "busy" | "not_open" | CallBlock;

/** [VI] Một thất bại. / [EN] A failure. */
export interface CallFailure {
  ok: false;
  reason: CallFailureReason;
}

const fail = (reason: CallFailureReason): CallFailure => ({ ok: false, reason });

// ───────────── Bối cảnh / Context ─────────────

/** [VI] Mọi dữ kiện về buổi cần để xét. / [EN] Everything known about the session. */
interface CallContext {
  row: ScheduleSession;
  window: CallWindow;
  block: CallBlock | null;
}

async function contextOf(deps: CallsDeps, sessionId: string): Promise<CallContext | null> {
  const row = await findSession(deps.db, sessionId);
  if (!row) return null;
  const day = isoDate(vnParts(row.startsAt).day);
  const [facts, daysOff] = await Promise.all([
    classAccessFacts(deps.db, [row.classId]),
    daysOffBetween(deps.db, day, day),
  ]);
  return {
    row,
    window: callWindow(row),
    block: callBlock({
      now: deps.now(),
      session: row,
      classStatus: facts.get(row.classId)?.status ?? null,
      dayOff: daysOff.length > 0,
    }),
  };
}

/** [VI] Người dùng nhìn từ một buổi. / [EN] A user as seen from one session. */
interface Seat {
  actor: Actor;
  userId: string;
  name: string;
  role: Role;
  isAdmin: boolean;
  teaches: boolean;
  attends: boolean;
}

async function seatOf(deps: CallsDeps, session: SessionView, row: ScheduleSession): Promise<Seat> {
  const roles = session.user.roles;
  const role = roles[0];
  if (!role) throw new Error("[calls] phiên không có vai trò / session without a role");
  const actor = toActor(session, deps.now());
  const isAdmin = can(actor, "class.manage").allowed;
  const [teacherId, studentId] = await Promise.all([
    roles.includes("TEACHER") ? teacherIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
    roles.includes("STUDENT") ? studentIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
  ]);
  let teaches = false;
  if (teacherId) {
    teaches =
      row.teacherId === teacherId ||
      (await classIdsOfTeacher(deps.db, teacherId)).includes(row.classId);
  }
  let attends = false;
  if (studentId) {
    const [classIds, guestSessions, briefs] = await Promise.all([
      classIdsOfStudent(deps.db, studentId),
      guestSessionIdsOf(deps.db, studentId),
      studentBriefs(deps.db, [studentId]),
    ]);
    // [VI] Bảo lưu, nghỉ học: không vào cuộc gọi (mục 5). / [EN] Reserved or departed students stay out (section 5).
    const studying = briefs.get(studentId)?.status === "STUDYING";
    attends = studying && (classIds.includes(row.classId) || guestSessions.includes(row.id));
  }
  return {
    actor,
    userId: session.user.id,
    name: session.user.displayName,
    role,
    isAdmin,
    teaches,
    attends,
  };
}

const callRoleOf = (seat: Seat): CallRole | null =>
  seat.isAdmin || seat.teaches ? "host" : seat.attends ? "student" : null;

const policyContext = (seat: Seat, ctx: CallContext) => ({
  teachesClass: seat.teaches,
  enrolledInClass: seat.attends,
  withinCallWindow: ctx.block === null,
});

const auditActor = (seat: Seat) => ({
  kind: "user" as const,
  userId: seat.userId,
  role: seat.role,
});

const roomIsLive = (room: repo.RoomRow | null, now: Date): boolean =>
  room !== null && room.status === "OPEN" && room.closesAt > now;

// ───────────── Bảng gọi trên trang buổi / Call panel ─────────────

/** [VI] Trạng thái cuộc gọi của một buổi cho người đang xem. / [EN] A session's call state for the viewer. */
export interface CallPanel {
  sessionId: string;
  role: CallRole;
  window: CallWindow;
  block: CallBlock | null;
  roomOpen: boolean;
  canOpen: boolean;
  canJoin: boolean;
  canEnd: boolean;
}

/**
 * [VI] Bảng gọi video trên trang buổi học. Người không liên quan tới buổi nhận null (trang không hiện bảng).
 * [EN] The video call panel on the session page. People unrelated to the session get null (no panel).
 * @req 4P, 7
 */
export async function callPanel(
  deps: CallsDeps,
  session: SessionView,
  sessionId: string,
): Promise<CallPanel | null> {
  const ctx = await contextOf(deps, sessionId);
  if (!ctx) return null;
  const seat = await seatOf(deps, session, ctx.row);
  const role = callRoleOf(seat);
  if (!role) return null;
  const room = await repo.findRoomBySession(deps.db, ctx.row.id);
  const roomOpen = roomIsLive(room, deps.now()) && ctx.block === null;
  const policy = policyContext(seat, ctx);
  return {
    sessionId: ctx.row.id,
    role,
    window: ctx.window,
    block: ctx.block,
    roomOpen,
    canOpen: role === "host" && !roomOpen && can(seat.actor, "call.start", policy).allowed,
    canJoin: roomOpen && can(seat.actor, "call.join", policy).allowed,
    canEnd: role === "host" && roomOpen,
  };
}

// ───────────── Mở phòng / Open ─────────────

/** [VI] Kết quả mở cuộc gọi. / [EN] Outcome of opening a call. */
export type OpenCallResult = { ok: true; roomId: string; reopened: boolean } | CallFailure;

/**
 * [VI] Mở cuộc gọi của buổi (GV của lớp, admin; trong khung giờ). Phòng đang mở thì trả luôn. Đã có 2 lớp đang gọi thì
 *      từ chối "busy". Có ghi audit.
 * [EN] Opens the session's call (class teacher, admins; within the window). An open room is returned as is. With 2
 *      classes already calling it refuses with "busy". Audited.
 * @req 4P, 7, 10
 */
export async function openCall(
  deps: CallsDeps,
  session: SessionView,
  input: { sessionId: string; ipAddress?: string | null },
): Promise<OpenCallResult> {
  const ctx = await contextOf(deps, input.sessionId);
  if (!ctx) return fail("not_found");
  const seat = await seatOf(deps, session, ctx.row);
  if (!callRoleOf(seat)) return fail("not_found");
  const decision = can(seat.actor, "call.start", policyContext(seat, ctx));
  if (!decision.allowed) return fail(ctx.block ?? "forbidden");
  const now = deps.now();
  return deps.transact(async (tx) => {
    const existing = await repo.findRoomBySession(tx, ctx.row.id);
    if (existing && roomIsLive(existing, now)) {
      return { ok: true, roomId: existing.id, reopened: false };
    }
    if ((await repo.countOtherOpenRooms(tx, now, ctx.row.id)) >= CALL_LIMITS.maxOpenRooms) {
      return fail("busy");
    }
    const data: repo.OpenRoomData = {
      sessionId: ctx.row.id,
      classId: ctx.row.classId,
      roomName: roomNameOf(ctx.row.id),
      opensAt: ctx.window.opensAt,
      closesAt: ctx.window.closesAt,
      openedById: seat.userId,
      openedAt: now,
    };
    if (existing?.status === "OPEN") {
      // [VI] Phòng mở từ khung giờ cũ (buổi đã dời) mà chưa ai đóng: đóng rồi mở lại theo giờ mới.
      // [EN] A room still open from an old window (the session moved): close it, then reopen on the new times.
      await repo.closeRoom(tx, existing.id, { endedAt: now, endedById: null, cause: "EXPIRED" });
    }
    const room = existing
      ? await repo.reopenRoom(tx, existing.id, data)
      : await repo.createRoom(tx, data);
    await recordAudit(tx, {
      actor: auditActor(seat),
      action: "call.opened",
      resource: { type: "CallRoom", id: room.id },
      ip: input.ipAddress ?? undefined,
      metadata: { sessionId: room.sessionId, classId: room.classId, reopened: existing !== null },
    });
    return { ok: true, roomId: room.id, reopened: existing !== null };
  });
}

// ───────────── Vào phòng / Join ─────────────

/** [VI] Vé vào phòng cho trình duyệt. / [EN] The browser's room ticket. */
export interface CallTicket {
  url: string;
  token: string;
  roomName: string;
  identity: string;
  role: CallRole;
  closesAt: Date;
}

/** [VI] Kết quả xin vào phòng. / [EN] Outcome of asking to join. */
export type JoinCallResult = { ok: true; ticket: CallTicket } | CallFailure;

/**
 * [VI] Cấp token LiveKit để vào phòng của buổi: chỉ khi phòng đang mở, còn trong khung giờ và người xin là thành viên
 *      (mục 5, 7). Token chỉ cho đúng phòng này, sống tới hết khung giờ.
 * [EN] Issues a LiveKit token for the session's room: only while it is open, within the window, and for members
 *      (sections 5, 7). The token admits this room only and lives until the window ends.
 * @req 4P, R, 5, 7
 */
export async function joinCall(
  deps: CallsDeps,
  session: SessionView,
  input: { sessionId: string },
): Promise<JoinCallResult> {
  const ctx = await contextOf(deps, input.sessionId);
  if (!ctx) return fail("not_found");
  const seat = await seatOf(deps, session, ctx.row);
  const role = callRoleOf(seat);
  if (!role) return fail("not_found");
  if (ctx.block) return fail(ctx.block);
  if (!can(seat.actor, "call.join", policyContext(seat, ctx)).allowed) return fail("forbidden");
  const now = deps.now();
  const room = await repo.findRoomBySession(deps.db, ctx.row.id);
  if (!room || !roomIsLive(room, now)) return fail("not_open");
  const granted = room.screenShareUserIds.includes(seat.userId);
  const token = await deps.media.issueToken({
    roomName: room.roomName,
    identity: seat.userId,
    name: seat.name,
    metadata: JSON.stringify({ role }),
    sources: publishSourcesFor(role, granted),
    ttlSeconds: tokenTtlSeconds(now, room.closesAt),
  });
  return {
    ok: true,
    ticket: {
      url: deps.media.publicUrl,
      token,
      roomName: room.roomName,
      identity: seat.userId,
      role,
      closesAt: room.closesAt,
    },
  };
}

// ───────────── Đóng phòng / Close ─────────────

type CloseCause = "MANUAL" | "EXPIRED" | "EMPTY";

async function closeInTx(
  tx: TxClient,
  room: repo.RoomRow,
  input: { now: Date; cause: CloseCause; by: Seat | null; job: string; ipAddress?: string | null },
): Promise<boolean> {
  const closed = await repo.closeRoom(tx, room.id, {
    endedAt: input.now,
    endedById: input.by?.userId ?? null,
    cause: input.cause,
  });
  if (!closed) return false;
  const presence = summarizePresence(await repo.logsOf(tx, room.id), input.now);
  await emitEvent(tx, {
    type: "call.ended",
    aggregateId: room.id,
    payload: {
      callRoomId: room.id,
      sessionId: room.sessionId,
      classId: room.classId,
      endedAt: input.now.toISOString(),
      cause: input.cause,
      participantCount: presence.size,
    },
    actor: input.by ? { kind: "user", id: input.by.userId } : { kind: "system", id: input.job },
    occurredAt: input.now,
  });
  await recordAudit(tx, {
    actor: input.by ? auditActor(input.by) : { kind: "system", job: input.job },
    action: "call.ended",
    resource: { type: "CallRoom", id: room.id },
    ip: input.ipAddress ?? undefined,
    metadata: { sessionId: room.sessionId, classId: room.classId, cause: input.cause },
  });
  return true;
}

/** [VI] Kết quả kết thúc cuộc gọi. / [EN] Outcome of ending a call. */
export type EndCallResult = { ok: true } | CallFailure;

/**
 * [VI] Chủ phòng (GV của lớp, admin) kết thúc cuộc gọi: đóng phòng, mọi người bị đưa ra, phát `call.ended`, ghi audit.
 * [EN] The host (class teacher, admins) ends the call: the room closes, everyone is removed, `call.ended` is emitted and
 *      audited.
 * @req 4P, 7
 */
export async function endCall(
  deps: CallsDeps,
  session: SessionView,
  input: { sessionId: string; ipAddress?: string | null },
): Promise<EndCallResult> {
  const row = await findSession(deps.db, input.sessionId);
  if (!row) return fail("not_found");
  const seat = await seatOf(deps, session, row);
  const role = callRoleOf(seat);
  if (!role) return fail("not_found");
  if (role !== "host") return fail("forbidden");
  const room = await repo.findRoomBySession(deps.db, row.id);
  if (room?.status !== "OPEN") return fail("not_open");
  const now = deps.now();
  const closed = await deps.transact((tx) =>
    closeInTx(tx, room, {
      now,
      cause: "MANUAL",
      by: seat,
      job: "calls.end",
      ipAddress: input.ipAddress ?? null,
    }),
  );
  if (!closed) return fail("not_open");
  await deps.media.endRoom(room.roomName).catch(() => undefined);
  return { ok: true };
}

/**
 * [VI] Tác vụ worker mỗi phút: đóng các phòng đã hết khung giờ và đưa mọi người ra (cuộc gọi không kéo dài quá 15 phút
 *      sau giờ học). Chạy lại không đóng trùng.
 * [EN] The worker's per-minute job: closes rooms past their window and removes everyone (calls never run more than 15
 *      minutes past the session). Re-running never closes twice.
 * @req 4P
 */
export async function closeExpiredCalls(deps: CallsDeps): Promise<{ closed: number }> {
  const now = deps.now();
  const rooms = await repo.expiredRooms(deps.db, now);
  let closed = 0;
  for (const room of rooms) {
    const done = await deps.transact((tx) =>
      closeInTx(tx, room, { now, cause: "EXPIRED", by: null, job: "calls.closeExpired" }),
    );
    if (!done) continue;
    closed += 1;
    await deps.media.endRoom(room.roomName).catch(() => undefined);
  }
  return { closed };
}
