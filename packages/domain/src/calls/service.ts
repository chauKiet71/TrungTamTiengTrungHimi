/**
 * [VI] Gọi video lớp (4P, S, R, 5, G4-02):
 *      - Mở cuộc gọi: Chủ TT, Giáo vụ, GV của lớp (hoặc GV dạy buổi đó), chỉ trong khung giờ buổi học ±15 phút. HV không
 *        mở được. Buổi đã nghỉ, lớp không còn học, ngày nghỉ lễ (trừ buổi đã dời sang ngày đó) đều bị chặn. Tối đa 2 lớp
 *        gọi cùng lúc (mục 10).
 *      - Vào phòng: chỉ khi phòng đang mở và còn trong khung giờ. HV phải đang học lớp, hoặc là HV học bù của đúng buổi
 *        đó (mục 5); HV bảo lưu hay đã rời lớp không vào được. Token LiveKit chỉ cấp sau các bước trên.
 *      - Kết thúc: chủ phòng bấm, hoặc tác vụ worker đóng phòng đã hết khung giờ. Đóng phòng phát `call.ended`.
 *      - Trong phòng (G4-03): chủ phòng tắt mic của HV, cho hoặc thu quyền chia sẻ màn hình của HV. Quyền chia sẻ lưu ở
 *        phòng nên vào lại vẫn giữ; HV chỉ chia sẻ được khi policy `call.shareScreen` cho phép.
 *      - Webhook LiveKit (G4-04): ghi nhật ký vào/ra (gửi lại không ghi trùng). Phòng trống sau giờ học thì đóng luôn;
 *        trước giờ kết thúc thì để mở (LiveKit tự tạo lại phòng khi có người vào). Từ nhật ký tính gợi ý điểm danh cho
 *        Giáo vụ đối chiếu, không tự ghi điểm danh.
 *      - Chat trong phòng (G4-05): tin đi qua máy chủ, che thông tin liên lạc bằng `guardText` (tên bằng `maskProfileText`, admin không bị che)
 *        rồi mới phát cho cả phòng; trình duyệt không tự gửi dữ liệu được (token tắt `canPublishData`).
 *      Mở, kết thúc, tắt mic, đổi quyền chia sẻ đều ghi audit.
 * [EN] Class video calls (4P, S, R, 5, G4-02):
 *      - Opening: owners, staff and the class's teacher (or the session's teacher), only within the session window
 *        ±15 minutes. Students never open. Cancelled sessions, classes no longer running and days off (unless the
 *        session was moved onto that day) are blocked. At most 2 classes call at once (section 10).
 *      - Joining: only while the room is open and within the window. Students must be active in the class, or be a
 *        make-up student of that very session (section 5); reserved or departed students cannot join. LiveKit tokens
 *        are issued only after these checks.
 *      - Ending: the host ends it, or a worker job closes rooms past their window. Closing emits `call.ended`.
 *      - In the room (G4-03): the host mutes a student's mic and grants or revokes a student's screen sharing. The grant
 *        is stored on the room so it survives a rejoin; students share only when policy `call.shareScreen` allows.
 *      - LiveKit webhooks (G4-04): log joins and leaves (resends never log twice). A room that empties after the class
 *        ends is closed; before that it stays open (LiveKit recreates the room when someone joins). The log yields
 *        attendance hints for staff to compare; attendance is never written from it.
 *      - In-room chat (G4-05): messages go through the server, contacts are masked with `guardText` (names with `maskProfileText`; admins
 *        are not masked), then broadcast to the room; browsers cannot publish data themselves (`canPublishData` is off).
 *      Opening, ending, muting and sharing changes are audited.
 * @req 4P, S, R, 5, 7, 10
 * @see ADR-0002
 */
import { randomUUID } from "node:crypto";
import { recordAudit } from "@ttt/audit";
import { guardText, maskProfileText } from "@ttt/contact-guard";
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
import type { CallMedia, CallWebhookEvent } from "./media";
import * as repo from "./repo";
import {
  CALL_LIMITS,
  attendanceHint,
  callBlock,
  callWindow,
  publishSourcesFor,
  roomNameOf,
  summarizePresence,
  tokenTtlSeconds,
  type AttendanceHint,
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
export type CallFailureReason =
  | "not_found"
  | "forbidden"
  | "busy"
  | "not_open"
  | "not_student"
  | "empty_message"
  | "message_too_long"
  | CallBlock;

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
  const attends = studentId ? await studentAttends(deps, studentId, row) : false;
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

/** [VI] HV đang học lớp, hoặc học bù đúng buổi này. / [EN] A studying class member, or this session's make-up. */
async function studentAttends(
  deps: CallsDeps,
  studentId: string,
  row: ScheduleSession,
): Promise<boolean> {
  const [classIds, guestSessions, briefs] = await Promise.all([
    classIdsOfStudent(deps.db, studentId),
    guestSessionIdsOf(deps.db, studentId),
    studentBriefs(deps.db, [studentId]),
  ]);
  // [VI] Bảo lưu, nghỉ học: không vào cuộc gọi (mục 5). / [EN] Reserved or departed students stay out (section 5).
  const studying = briefs.get(studentId)?.status === "STUDYING";
  return studying && (classIds.includes(row.classId) || guestSessions.includes(row.id));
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
  /** [VI] HV đang được chia sẻ màn hình (chỉ chủ phòng thấy). / [EN] Students allowed to share (hosts only). */
  screenShareUserIds: string[];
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
    screenShareUserIds: role === "host" && room ? room.screenShareUserIds : [],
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
  const share = can(seat.actor, "call.shareScreen", {
    screenShareGranted: room.screenShareUserIds.includes(seat.userId),
  }).allowed;
  const token = await deps.media.issueToken({
    roomName: room.roomName,
    identity: seat.userId,
    name: seat.name,
    metadata: JSON.stringify({ role }),
    sources: publishSourcesFor(role, share),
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

// ───────────── Quyền chủ phòng / Host controls ─────────────

/** [VI] Chủ phòng và phòng đang mở của buổi. / [EN] The host and the session's live room. */
interface HostTarget {
  seat: Seat;
  room: repo.RoomRow;
}

async function hostTarget(
  deps: CallsDeps,
  session: SessionView,
  input: { sessionId: string; userId: string },
): Promise<HostTarget | CallFailure> {
  const ctx = await contextOf(deps, input.sessionId);
  if (!ctx) return fail("not_found");
  const seat = await seatOf(deps, session, ctx.row);
  const role = callRoleOf(seat);
  if (!role) return fail("not_found");
  if (role !== "host") return fail("forbidden");
  if (ctx.block) return fail(ctx.block);
  const room = await repo.findRoomBySession(deps.db, ctx.row.id);
  if (!room || !roomIsLive(room, deps.now())) return fail("not_open");
  // [VI] Chỉ điều khiển HV của buổi; GV, admin khác không bị tắt mic. / [EN] Only the session's students are controlled.
  const studentId = await studentIdOfUser(deps.db, input.userId);
  if (!studentId || !(await studentAttends(deps, studentId, ctx.row))) return fail("not_student");
  return { seat, room };
}

/** [VI] Kết quả tắt mic. / [EN] Outcome of muting. */
export type MuteResult = { ok: true; muted: boolean } | CallFailure;

/**
 * [VI] Chủ phòng tắt mic đang bật của một HV trong phòng. HV tự bật lại được (lớp học, không phải hình phạt). `muted`
 *      false khi HV đang không phát mic; chỉ ghi audit khi tắt thật.
 * [EN] The host mutes a student's live mic. The student may unmute (a classroom, not a penalty). `muted` is false when
 *      the student publishes no mic; only real mutes are audited.
 * @req 4P, 7
 */
export async function muteStudentMicrophone(
  deps: CallsDeps,
  session: SessionView,
  input: { sessionId: string; userId: string; ipAddress?: string | null },
): Promise<MuteResult> {
  const target = await hostTarget(deps, session, input);
  if ("ok" in target) return target;
  const muted = await deps.media.muteMicrophone(target.room.roomName, input.userId);
  if (muted) {
    await deps.transact((tx) =>
      recordAudit(tx, {
        actor: auditActor(target.seat),
        action: "call.micMuted",
        resource: { type: "CallRoom", id: target.room.id },
        ip: input.ipAddress ?? undefined,
        metadata: { sessionId: target.room.sessionId, userId: input.userId },
      }),
    );
  }
  return { ok: true, muted };
}

/** [VI] Kết quả đổi quyền chia sẻ màn hình. / [EN] Outcome of a screen-share change. */
export type ScreenShareResult = { ok: true; screenShareUserIds: string[] } | CallFailure;

/**
 * [VI] Chủ phòng cho hoặc thu quyền chia sẻ màn hình của một HV. Lưu ở phòng (vào lại vẫn giữ), đổi quyền LiveKit ngay
 *      nếu HV đang trong phòng; thu quyền thì màn hình đang chia sẻ bị dừng. Có ghi audit.
 * [EN] The host grants or revokes a student's screen sharing. Stored on the room (survives a rejoin) and applied to
 *      LiveKit at once when the student is in the room; revoking stops an ongoing share. Audited.
 * @req 4P, 7
 */
export async function setStudentScreenShare(
  deps: CallsDeps,
  session: SessionView,
  input: { sessionId: string; userId: string; allowed: boolean; ipAddress?: string | null },
): Promise<ScreenShareResult> {
  const target = await hostTarget(deps, session, input);
  if ("ok" in target) return target;
  const room = await deps.transact(async (tx) => {
    const current = await repo.findRoomBySession(tx, target.room.sessionId);
    const others = (current?.screenShareUserIds ?? []).filter((id) => id !== input.userId);
    const next = input.allowed ? [...others, input.userId] : others;
    const updated = await repo.setScreenShareUsers(tx, target.room.id, next);
    await recordAudit(tx, {
      actor: auditActor(target.seat),
      action: input.allowed ? "call.screenShareGranted" : "call.screenShareRevoked",
      resource: { type: "CallRoom", id: target.room.id },
      ip: input.ipAddress ?? undefined,
      metadata: { sessionId: target.room.sessionId, userId: input.userId },
    });
    return updated;
  });
  await deps.media.setPublishSources(
    room.roomName,
    input.userId,
    publishSourcesFor("student", input.allowed),
  );
  return { ok: true, screenShareUserIds: room.screenShareUserIds };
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

// ───────────── Webhook LiveKit / LiveKit webhook ─────────────

const MINUTE = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** [VI] Kết quả nhận một webhook. / [EN] Outcome of one webhook. */
export type CallWebhookResult =
  | { ok: false; reason: "unsigned" }
  | { ok: true; handled: "logged" | "duplicate" | "closed" | "ignored" };

/**
 * [VI] Nhận webhook LiveKit đã ký: vào/ra phòng thì ghi nhật ký (khóa theo mã webhook nên gửi lại không ghi trùng);
 *      phòng trống mà buổi đã hết giờ thì đóng phòng với lý do EMPTY (phát `call.ended`). Sai chữ ký thì từ chối, không
 *      đọc gì. Phòng hay người không thuộc hệ thống thì bỏ qua.
 * [EN] Takes a signed LiveKit webhook: joins and leaves are logged (keyed by the webhook id, so resends never log
 *      twice); an empty room whose session is over is closed as EMPTY (emits `call.ended`). Bad signatures are refused
 *      unread. Rooms or people unknown to the system are ignored.
 * @req 4P, 3F, 9
 */
export async function receiveCallWebhook(
  deps: CallsDeps,
  input: { body: string; authorization: string | null },
): Promise<CallWebhookResult> {
  const event = await deps.media.readWebhook(input.body, input.authorization);
  if (!event) return { ok: false, reason: "unsigned" };
  return { ok: true, handled: await handleWebhook(deps, event) };
}

async function handleWebhook(
  deps: CallsDeps,
  event: CallWebhookEvent,
): Promise<"logged" | "duplicate" | "closed" | "ignored"> {
  if (event.kind === "other") return "ignored";
  const room = await repo.findRoomByName(deps.db, event.roomName);
  if (!room) return "ignored";
  if (event.kind === "room_finished") {
    const classOver = room.closesAt.getTime() - CALL_LIMITS.afterMinutes * MINUTE;
    if (room.status !== "OPEN" || event.at.getTime() < classOver) return "ignored";
    const closed = await deps.transact((tx) =>
      closeInTx(tx, room, { now: event.at, cause: "EMPTY", by: null, job: "calls.webhook" }),
    );
    return closed ? "closed" : "ignored";
  }
  if (!UUID.test(event.userId)) return "ignored";
  const inserted = await repo.insertLog(deps.db, {
    roomId: room.id,
    userId: event.userId,
    event: event.kind === "joined" ? "JOINED" : "LEFT",
    at: event.at,
    webhookId: event.id,
  });
  return inserted ? "logged" : "duplicate";
}

// ───────────── Gợi ý điểm danh / Attendance hints ─────────────

/** [VI] Gợi ý điểm danh của một HV. / [EN] One student's attendance hint. */
export interface CallAttendanceHint {
  studentId: string;
  hint: AttendanceHint;
  minutes: number;
  firstJoinedAt: Date | null;
}

/** [VI] Gợi ý điểm danh của một buổi có gọi video. / [EN] Attendance hints for a session with a call. */
export interface CallAttendanceHints {
  openedAt: Date;
  /** [VI] Chỉ HV đã vào phòng; HV không có ở đây là chưa vào lần nào. / [EN] Only students who joined. */
  students: CallAttendanceHint[];
}

/**
 * [VI] Gợi ý điểm danh từ nhật ký phòng gọi cho Giáo vụ, Chủ TT và GV của lớp: phút có mặt, vào lúc nào, gợi ý có
 *      mặt/đi muộn. HV không có trong danh sách là chưa vào phòng. Buổi chưa từng mở phòng hay người khác: null.
 * [EN] Attendance hints from the call log for staff, owners and the class teacher: minutes present, first join, a
 *      present/late hint. Students missing from the list never joined. No room ever opened, or anyone else: null.
 * @req 3F, 4P, 7
 */
export async function callAttendanceHints(
  deps: CallsDeps,
  session: SessionView,
  sessionId: string,
): Promise<CallAttendanceHints | null> {
  const row = await findSession(deps.db, sessionId);
  if (!row) return null;
  const seat = await seatOf(deps, session, row);
  if (callRoleOf(seat) !== "host") return null;
  const room = await repo.findRoomBySession(deps.db, row.id);
  if (!room) return null;
  const now = deps.now();
  // [VI] Tính tới lúc đóng phòng, hết khung giờ hoặc bây giờ, mốc nào sớm nhất.
  // [EN] Count until the room closed, the window ended or now, whichever is first.
  const until = new Date(
    Math.min(room.endedAt?.getTime() ?? Infinity, room.closesAt.getTime(), now.getTime()),
  );
  const presence = summarizePresence(await repo.logsOf(deps.db, room.id), until);
  const students: CallAttendanceHint[] = [];
  for (const summary of presence.values()) {
    const studentId = await studentIdOfUser(deps.db, summary.userId);
    if (!studentId) continue;
    students.push({
      studentId,
      hint: attendanceHint(summary, row),
      minutes: Math.round(summary.totalSeconds / 60),
      firstJoinedAt: summary.firstJoinedAt,
    });
  }
  return { openedAt: room.openedAt, students };
}

// ───────────── Chat trong phòng / In-room chat ─────────────

/** [VI] Chủ đề dữ liệu LiveKit của chat. / [EN] The LiveKit data topic for chat. */
export const CALL_CHAT_TOPIC = "chat";

/** [VI] Tin chat dài tối đa. / [EN] Longest chat message. */
export const CALL_CHAT_MAX_LENGTH = 500;

/** [VI] Một tin chat đã che, phát cho cả phòng. / [EN] One masked chat message, broadcast to the room. */
export interface CallChatMessage {
  id: string;
  userId: string;
  name: string;
  host: boolean;
  text: string;
  at: string;
}

/** [VI] Kết quả gửi chat. / [EN] Outcome of sending a chat message. */
export type SendCallChatResult =
  { ok: true; masked: boolean; message: CallChatMessage } | CallFailure;

/**
 * [VI] Gửi một tin chat trong phòng gọi: chỉ người vào được phòng, khi phòng đang mở. Tin của GV, HV bị che thông tin
 *      liên lạc (mục 6.1) cả ở nội dung và tên hiện; admin không bị che. `masked` để báo người gửi. Tin không lưu: chat
 *      trong phòng chỉ sống trong buổi học.
 * [EN] Sends one chat message in the call: only people who may join, while the room is open. Teachers' and students'
 *      messages have contacts masked (section 6.1) in both text and display name; admins are not masked. `masked` lets
 *      the sender know. Messages are not stored: in-room chat lives only for the session.
 * @req 4P, 6, 7
 */
export async function sendCallChat(
  deps: CallsDeps,
  session: SessionView,
  input: { sessionId: string; text: string },
): Promise<SendCallChatResult> {
  const text = input.text.trim();
  if (text.length === 0) return fail("empty_message");
  if (text.length > CALL_CHAT_MAX_LENGTH) return fail("message_too_long");
  const ctx = await contextOf(deps, input.sessionId);
  if (!ctx) return fail("not_found");
  const seat = await seatOf(deps, session, ctx.row);
  const role = callRoleOf(seat);
  if (!role) return fail("not_found");
  if (ctx.block) return fail(ctx.block);
  if (!can(seat.actor, "call.join", policyContext(seat, ctx)).allowed) return fail("forbidden");
  const room = await repo.findRoomBySession(deps.db, ctx.row.id);
  if (!room || !roomIsLive(room, deps.now())) return fail("not_open");
  const body = seat.isAdmin ? { text, masked: false } : guardText(text);
  const message: CallChatMessage = {
    id: randomUUID(),
    userId: seat.userId,
    name: seat.isAdmin ? seat.name : maskProfileText(seat.name),
    host: role === "host",
    text: body.text,
    at: deps.now().toISOString(),
  };
  await deps.media.sendData(room.roomName, CALL_CHAT_TOPIC, message);
  return { ok: true, masked: body.masked, message };
}
