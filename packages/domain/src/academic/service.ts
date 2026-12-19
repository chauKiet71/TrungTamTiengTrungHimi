/**
 * [VI] Nghiệp vụ học vụ (mục R, G2-20): quy định học vụ của Chủ TT và xếp học bù.
 *      - Giáo vụ xem hàng chờ: lượt vắng có phép (và không phép nếu quy định cho) trong 60 ngày gần nhất của HV còn học
 *        lớp đó, kèm các buổi cùng bài ở lớp khác cùng khóa còn chỗ trong 60 ngày tới. Bấm "Xếp học bù" là xong.
 *      - Xếp bù: kiểm luật (rules.makeupBlocker), ghi lượt bù và đưa HV vào khách của buổi đích (module schedule) trong
 *        cùng transaction, ghi audit, báo HV. Vượt số buổi bù cho phép thì bị từ chối.
 *      - Hủy lượt bù trả lại quyền bù. Buổi đích bị dời thì lượt bù được đánh dấu "cần xem lại" (consumer).
 * [EN] Academic operations (section R, G2-20): the owner's academic policy and make-up bookings.
 *      - Staff see a queue: excused (and, if the policy allows, unexcused) absences from the last 60 days of students
 *        still in that class, with same-lesson sessions of other classes of the course with free seats in the next
 *        60 days. One click on "Book make-up" does it.
 *      - Booking checks the rules (rules.makeupBlocker), writes the booking and adds the student as a guest of the
 *        target session (schedule module) in one transaction, audits and notifies the student. Exceeding the
 *        allowance is refused.
 *      - Cancelling returns the right. A moved target marks the booking "needs review" (consumer).
 * @req R, 3E, 3F, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { z } from "zod";
import { toActor, type SessionView } from "../accounts";
import { absencesSince } from "../attendance";
import { classAccessFacts, classIdsOfStudent, type ClassAccessFacts } from "../classes";
import { isUniqueViolation, type DbClient, type Transact, type TxClient } from "../kernel/runtime";
import { notify } from "../notifications";
import {
  addSessionGuest,
  guestCounts,
  removeSessionGuest,
  sessionsBetween,
  sessionsByIds,
  type ScheduleSession,
} from "../schedule";
import { studentBriefs } from "../students";
import * as repo from "./repo";
import {
  ACADEMIC_LIMITS,
  DEFAULT_ACADEMIC_POLICY,
  makeupBlocker,
  parseAcademicPolicy,
  seatsLeft,
  type AcademicPolicyData,
  type MakeupBlocker,
  type PolicyFieldIssue,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface AcademicDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

const Uuid = z.uuid();
const DAY_MS = 24 * 60 * 60 * 1000;
const sessionPage = (id: string) => `/lich-hoc/${id}`;

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "academic.manage").allowed;

const auditActor = (session: SessionView) => {
  const role = session.user.roles[0];
  if (!role) throw new Error("[academic] phiên không có vai trò / session without a role");
  return { kind: "user" as const, userId: session.user.id, role };
};

/**
 * [VI] Giờ và ngày theo giờ VN, ví dụ "18:00 thứ 3, 22/12". / [EN] Vietnam time and day, e.g. "18:00 thứ 3, 22/12".
 */
function vnWhen(at: Date): string {
  const parts = new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("weekday")}, ${get("day")}/${get("month")}`;
}

// ───────────── Quy định học vụ / Academic policy ─────────────

/**
 * [VI] Quy định đang áp dụng (mặc định khi Chủ TT chưa cài). Không kiểm quyền: dùng nội bộ và cho module khác.
 * [EN] The policy in force (defaults until the owner sets one). No permission check: internal and for other modules.
 * @req R
 */
export async function loadAcademicPolicy(db: DbClient | TxClient): Promise<AcademicPolicyData> {
  const row = await repo.findPolicy(db);
  if (!row) return { ...DEFAULT_ACADEMIC_POLICY };
  return {
    makeupMaxPerCourse: row.makeupMaxPerCourse,
    makeupForUnexcused: row.makeupForUnexcused,
    reservationMaxMonths: row.reservationMaxMonths,
    cancellationFeePercent: row.cancellationFeePercent,
    reservationExpiry: row.reservationExpiry,
  };
}

/** [VI] Trang quy định học vụ. / [EN] The academic policy page. */
export interface AcademicPolicyView {
  policy: AcademicPolicyData;
  /** [VI] Chỉ Chủ TT sửa được. / [EN] Only owners can edit. */
  canEdit: boolean;
  updatedAt: Date | null;
  /** [VI] Đang dùng mặc định (chưa ai cài). / [EN] Defaults in use (never set). */
  isDefault: boolean;
}

/**
 * [VI] Quy định học vụ cho Chủ TT và Giáo vụ (Giáo vụ chỉ xem). Người khác nhận null.
 * [EN] The academic policy for owners and staff (staff read-only). Anyone else gets null.
 * @req R
 */
export async function academicPolicyView(
  deps: AcademicDeps,
  session: SessionView,
): Promise<AcademicPolicyView | null> {
  const now = deps.now();
  const actor = toActor(session, now);
  const canEdit = can(actor, "academicPolicy.update").allowed;
  if (!canEdit && !can(actor, "academic.manage").allowed) return null;
  const row = await repo.findPolicy(deps.db);
  return {
    policy: await loadAcademicPolicy(deps.db),
    canEdit,
    updatedAt: row?.updatedAt ?? null,
    isDefault: row === null,
  };
}

/** [VI] Kết quả lưu quy định. / [EN] Policy save outcome. */
export type SavePolicyResult =
  | { ok: true }
  | { ok: false; reason: "forbidden" }
  | {
      ok: false;
      reason: "invalid";
      errors: Partial<Record<keyof AcademicPolicyData, PolicyFieldIssue>>;
    };

/**
 * [VI] Chủ TT lưu quy định học vụ (ghi audit kèm giá trị mới, đều là số/lựa chọn). Áp dụng cho lượt xếp bù sau đó.
 * [EN] The owner saves the academic policy (audited with the new values, all numbers/choices). Applies to later
 *      bookings.
 * @req R, 13
 */
export async function updateAcademicPolicy(
  deps: AcademicDeps,
  session: SessionView,
  input: Record<string, unknown>,
): Promise<SavePolicyResult> {
  const now = deps.now();
  if (!can(toActor(session, now), "academicPolicy.update").allowed) {
    return { ok: false, reason: "forbidden" };
  }
  const parsed = parseAcademicPolicy(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  await deps.transact(async (tx) => {
    const before = await loadAcademicPolicy(tx);
    await repo.savePolicy(tx, parsed.data, session.user.id);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "academicPolicy.updated",
      resource: { type: "AcademicPolicy", id: "1" },
      metadata: {
        makeupMaxPerCourse: parsed.data.makeupMaxPerCourse,
        makeupForUnexcused: parsed.data.makeupForUnexcused,
        reservationMaxMonths: parsed.data.reservationMaxMonths,
        cancellationFeePercent: parsed.data.cancellationFeePercent,
        reservationExpiry: parsed.data.reservationExpiry,
        previousMakeupMax: before.makeupMaxPerCourse,
      },
    });
  });
  return { ok: true };
}

// ───────────── Hàng chờ học bù / Make-up queue ─────────────

/** [VI] Một buổi trong hàng chờ. / [EN] One session in the queue. */
export interface MakeupSessionView {
  id: string;
  classId: string;
  className: string;
  lessonNo: number;
  startsAt: Date;
  endsAt: Date;
  room: string | null;
  online: boolean;
}

/** [VI] Một buổi có thể học bù. / [EN] One session that can host a make-up. */
export interface MakeupCandidate extends MakeupSessionView {
  seatsLeft: number;
}

/** [VI] Một lượt vắng chờ xếp bù. / [EN] One absence awaiting a make-up. */
export interface MakeupQueueItem {
  studentId: string;
  studentCode: string;
  studentName: string;
  absence: MakeupSessionView & { status: "EXCUSED" | "ABSENT" };
  used: number;
  limit: number;
  candidates: MakeupCandidate[];
}

/** [VI] Một lượt bù đã xếp. / [EN] One booked make-up. */
export interface MakeupBookingView {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  absence: MakeupSessionView;
  target: MakeupSessionView;
  needsReview: boolean;
}

/** [VI] Trang học bù. / [EN] The make-up page. */
export interface MakeupQueueView {
  items: MakeupQueueItem[];
  booked: MakeupBookingView[];
  policy: AcademicPolicyData;
}

/** [VI] Dữ kiện chung để dựng hàng chờ. / [EN] Shared facts for building the queue. */
interface Lookup {
  sessions: Map<string, ScheduleSession>;
  classes: Map<string, ClassAccessFacts>;
}

async function lookup(
  db: DbClient,
  sessionIds: readonly string[],
  extra: readonly ScheduleSession[] = [],
) {
  const known = new Set(extra.map((row) => row.id));
  const fetched = await sessionsByIds(
    db,
    sessionIds.filter((id) => !known.has(id)),
  );
  const sessions = new Map([...extra, ...fetched].map((row) => [row.id, row]));
  const classes = await classAccessFacts(db, [
    ...new Set([...sessions.values()].map((row) => row.classId)),
  ]);
  return { sessions, classes } satisfies Lookup;
}

function sessionView(
  row: ScheduleSession,
  classes: Map<string, ClassAccessFacts>,
): MakeupSessionView {
  return {
    id: row.id,
    classId: row.classId,
    className: classes.get(row.classId)?.name ?? "—",
    lessonNo: row.lessonNo,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    room: row.room,
    online: row.online,
  };
}

/** [VI] Số lượt bù còn hiệu lực theo (HV, lớp vắng). / [EN] Live bookings per (student, absent class). */
function usedByClass(
  bookings: readonly repo.BookingRow[],
  sessions: Map<string, ScheduleSession>,
): Map<string, number> {
  const used = new Map<string, number>();
  for (const booking of bookings) {
    const classId = sessions.get(booking.absentSessionId)?.classId;
    if (!classId) continue;
    const key = `${booking.studentId}:${classId}`;
    used.set(key, (used.get(key) ?? 0) + 1);
  }
  return used;
}

/**
 * [VI] Hàng chờ học bù cho Chủ TT, Giáo vụ (người khác nhận null): các lượt vắng chưa xếp bù kèm buổi gợi ý, và các
 *      lượt đã xếp sắp diễn ra hoặc cần xem lại (cần xem lại lên đầu).
 * [EN] The make-up queue for owners and staff (others get null): absences not yet booked with suggested sessions, and
 *      booked make-ups that are upcoming or need review (needs-review first).
 * @req R, 3E
 */
export async function makeupQueue(
  deps: AcademicDeps,
  session: SessionView,
): Promise<MakeupQueueView | null> {
  const now = deps.now();
  if (!mayManage(session, now)) return null;
  const policy = await loadAcademicPolicy(deps.db);
  const since = new Date(now.getTime() - ACADEMIC_LIMITS.makeupWindowDays * DAY_MS);
  const until = new Date(now.getTime() + ACADEMIC_LIMITS.lookaheadDays * DAY_MS);
  const [absences, upcoming, booked] = await Promise.all([
    absencesSince(deps.db, { since, includeUnexcused: policy.makeupForUnexcused }),
    sessionsBetween(deps.db, { from: now, to: until }),
    repo.liveBookings(deps.db, 200),
  ]);
  const studentIds = [...new Set([...absences, ...booked].map((row) => row.studentId))];
  const [live, briefs] = await Promise.all([
    repo.liveBookingsOfStudents(deps.db, studentIds),
    studentBriefs(deps.db, studentIds),
  ]);
  const future = upcoming.filter((row) => row.status === "SCHEDULED" && row.startsAt > now);
  const facts = await lookup(
    deps.db,
    [
      ...absences.map((row) => row.sessionId),
      ...live.map((row) => row.absentSessionId),
      ...booked.flatMap((row) => [row.absentSessionId, row.targetSessionId]),
    ],
    future,
  );
  const guests = await guestCounts(
    deps.db,
    future.map((row) => row.id),
  );
  const used = usedByClass(live, facts.sessions);
  const liveKeys = new Set(live.map((row) => `${row.studentId}:${row.absentSessionId}`));
  const ownClasses = new Map<string, string[]>();
  const ownOf = async (studentId: string) => {
    const known = ownClasses.get(studentId);
    if (known) return known;
    const ids = await classIdsOfStudent(deps.db, studentId);
    ownClasses.set(studentId, ids);
    return ids;
  };

  const items: MakeupQueueItem[] = [];
  for (const absence of absences) {
    if (liveKeys.has(`${absence.studentId}:${absence.sessionId}`)) continue;
    const row = facts.sessions.get(absence.sessionId);
    const brief = briefs.get(absence.studentId);
    const absentClass = row ? facts.classes.get(row.classId) : undefined;
    if (!row || !brief || !absentClass || row.status !== "SCHEDULED") continue;
    if (absence.status !== "EXCUSED" && absence.status !== "ABSENT") continue;
    const own = await ownOf(absence.studentId);
    // [VI] HV đã rời lớp thì không còn bù. / [EN] Students who left the class are no longer owed make-ups.
    if (!own.includes(row.classId)) continue;
    const candidates = future
      .flatMap((target) => {
        const targetClass = facts.classes.get(target.classId);
        if (!targetClass) return [];
        const seats = seatsLeft({
          maxStudents: targetClass.maxStudents,
          enrolled: targetClass.enrolledCount,
          guests: guests.get(target.id) ?? 0,
        });
        const blocker = makeupBlocker({
          now,
          absent: { classId: row.classId, courseId: absentClass.courseId, lessonNo: row.lessonNo },
          target: { ...target, courseId: targetClass.courseId, seatsLeft: seats },
          ownClassIds: own,
          used: 0,
          limit: 1,
        });
        return blocker === null
          ? [{ ...sessionView(target, facts.classes), seatsLeft: seats }]
          : [];
      })
      .slice(0, ACADEMIC_LIMITS.candidatesPerAbsence);
    items.push({
      studentId: absence.studentId,
      studentCode: brief.code,
      studentName: brief.fullName,
      absence: { ...sessionView(row, facts.classes), status: absence.status },
      used: used.get(`${absence.studentId}:${row.classId}`) ?? 0,
      limit: policy.makeupMaxPerCourse,
      candidates,
    });
  }

  const bookedViews = booked
    .flatMap((booking): MakeupBookingView[] => {
      const absent = facts.sessions.get(booking.absentSessionId);
      const target = facts.sessions.get(booking.targetSessionId);
      const brief = briefs.get(booking.studentId);
      if (!absent || !target || !brief) return [];
      if (!booking.needsReview && target.endsAt <= now) return [];
      return [
        {
          id: booking.id,
          studentId: booking.studentId,
          studentCode: brief.code,
          studentName: brief.fullName,
          absence: sessionView(absent, facts.classes),
          target: sessionView(target, facts.classes),
          needsReview: booking.needsReview,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.needsReview) - Number(a.needsReview) ||
        a.target.startsAt.getTime() - b.target.startsAt.getTime(),
    );
  items.sort((a, b) => b.absence.startsAt.getTime() - a.absence.startsAt.getTime());
  return { items, booked: bookedViews, policy };
}

/**
 * [VI] Số việc học bù cho thẻ trang chủ: lượt vắng còn quyền bù và có buổi gợi ý, lượt bù cần xem lại.
 * [EN] Make-up task counts for the home card: absences with allowance left and a suggestion, bookings needing review.
 * @req R
 */
export async function makeupTaskCounts(
  deps: AcademicDeps,
  session: SessionView,
): Promise<{ waiting: number; review: number } | null> {
  const queue = await makeupQueue(deps, session);
  if (!queue) return null;
  return {
    waiting: queue.items.filter((item) => item.used < item.limit && item.candidates.length > 0)
      .length,
    review: queue.booked.filter((row) => row.needsReview).length,
  };
}

// ───────────── Xếp, hủy, giữ / Book, cancel, keep ─────────────

/** [VI] Kết quả thao tác học bù. / [EN] Make-up action outcome. */
export type MakeupActionResult =
  | { ok: true; bookingId: string }
  | {
      ok: false;
      reason: "forbidden" | "not_found" | "not_eligible" | "exists" | "already" | MakeupBlocker;
    };

/** [VI] Buổi đích vừa hết chỗ trong lúc ghi. / [EN] The target filled up while writing. */
class TargetFull extends Error {
  override name = "TargetFull";
}

/**
 * [VI] Xếp một HV học bù: HV vắng `absentSessionId` (có phép, hoặc không phép nếu quy định cho; trong 60 ngày; còn học
 *      lớp đó) vào buổi cùng bài `targetSessionId` của lớp khác cùng khóa. Vượt số buổi bù cho phép thì "limit".
 * [EN] Books a make-up: a student absent from `absentSessionId` (excused, or unexcused when allowed; within 60 days;
 *      still in that class) into the same-lesson `targetSessionId` of another class of the course. Beyond the
 *      allowance gives "limit".
 * @req R, 3E, 3F
 */
export async function bookMakeup(
  deps: AcademicDeps,
  session: SessionView,
  input: { studentId: string; absentSessionId: string; targetSessionId: string },
): Promise<MakeupActionResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const ids = [input.studentId, input.absentSessionId, input.targetSessionId];
  if (!ids.every((id) => Uuid.safeParse(id).success)) return { ok: false, reason: "not_found" };
  const policy = await loadAcademicPolicy(deps.db);
  const [absences, own, live] = await Promise.all([
    absencesSince(deps.db, {
      since: new Date(now.getTime() - ACADEMIC_LIMITS.makeupWindowDays * DAY_MS),
      includeUnexcused: policy.makeupForUnexcused,
      studentId: input.studentId,
    }),
    classIdsOfStudent(deps.db, input.studentId),
    repo.liveBookingsOfStudents(deps.db, [input.studentId]),
  ]);
  const facts = await lookup(deps.db, [
    input.absentSessionId,
    input.targetSessionId,
    ...live.map((row) => row.absentSessionId),
  ]);
  const absent = facts.sessions.get(input.absentSessionId);
  const target = facts.sessions.get(input.targetSessionId);
  const absentClass = absent ? facts.classes.get(absent.classId) : undefined;
  const targetClass = target ? facts.classes.get(target.classId) : undefined;
  if (!absent || !target || !absentClass || !targetClass) return { ok: false, reason: "not_found" };
  if (
    !absences.some((row) => row.sessionId === absent.id) ||
    !own.includes(absent.classId) ||
    absent.status !== "SCHEDULED"
  ) {
    return { ok: false, reason: "not_eligible" };
  }
  if (live.some((row) => row.absentSessionId === absent.id)) return { ok: false, reason: "exists" };
  const guests = (await guestCounts(deps.db, [target.id])).get(target.id) ?? 0;
  const used = usedByClass(live, facts.sessions).get(`${input.studentId}:${absent.classId}`) ?? 0;
  const blocker = makeupBlocker({
    now,
    absent: { classId: absent.classId, courseId: absentClass.courseId, lessonNo: absent.lessonNo },
    target: {
      ...target,
      courseId: targetClass.courseId,
      seatsLeft: seatsLeft({
        maxStudents: targetClass.maxStudents,
        enrolled: targetClass.enrolledCount,
        guests,
      }),
    },
    ownClassIds: own,
    used,
    limit: policy.makeupMaxPerCourse,
  });
  if (blocker) return { ok: false, reason: blocker };
  const student = (await studentBriefs(deps.db, [input.studentId])).get(input.studentId);

  try {
    const bookingId = await deps.transact(async (tx) => {
      const { id } = await repo.insertBooking(tx, {
        studentId: input.studentId,
        absentSessionId: absent.id,
        targetSessionId: target.id,
        createdById: session.user.id,
      });
      await addSessionGuest(tx, { sessionId: target.id, studentId: input.studentId, refId: id });
      // [VI] Hai người xếp cùng lúc vào chỗ cuối: đếm lại trong transaction. / [EN] Recount inside the transaction.
      const after = (await guestCounts(tx, [target.id])).get(target.id) ?? 0;
      if (targetClass.enrolledCount + after > targetClass.maxStudents) throw new TargetFull();
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "makeup.scheduled",
        resource: { type: "MakeupBooking", id },
        metadata: {
          studentId: input.studentId,
          absentSessionId: absent.id,
          targetSessionId: target.id,
          used: used + 1,
          limit: policy.makeupMaxPerCourse,
        },
      });
      if (student?.userId) {
        await notify(tx, {
          userIds: [student.userId],
          kind: "SCHEDULE_CHANGED",
          title: "Đã xếp buổi học bù",
          body: `Bài ${String(target.lessonNo)}: bạn học cùng lớp ${targetClass.name} lúc ${vnWhen(target.startsAt)}. Bấm để xem chi tiết buổi học.`,
          href: sessionPage(target.id),
          dedupeKey: `makeup:${id}`,
        });
      }
      return id;
    });
    return { ok: true, bookingId };
  } catch (error) {
    if (error instanceof TargetFull) return { ok: false, reason: "full" };
    if (isUniqueViolation(error)) return { ok: false, reason: "exists" };
    throw error;
  }
}

/**
 * [VI] Hủy một lượt bù chưa diễn ra (trả lại quyền bù, bỏ HV khỏi buổi đích, báo HV).
 * [EN] Cancels a make-up that has not started (returns the right, removes the guest, tells the student).
 * @req R
 */
export async function cancelMakeup(
  deps: AcademicDeps,
  session: SessionView,
  input: { bookingId: string },
): Promise<MakeupActionResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(input.bookingId).success) return { ok: false, reason: "not_found" };
  const booking = await repo.findBooking(deps.db, input.bookingId);
  if (!booking) return { ok: false, reason: "not_found" };
  if (booking.status !== "SCHEDULED") return { ok: false, reason: "already" };
  const facts = await lookup(deps.db, [booking.targetSessionId]);
  const target = facts.sessions.get(booking.targetSessionId);
  if (target && target.startsAt <= now && target.status === "SCHEDULED") {
    return { ok: false, reason: "started" };
  }
  const student = (await studentBriefs(deps.db, [booking.studentId])).get(booking.studentId);
  const done = await deps.transact(async (tx) => {
    const changed = await repo.cancelBooking(tx, {
      id: booking.id,
      at: now,
      byId: session.user.id,
      cause: "MANUAL",
    });
    if (changed === 0) return false;
    await removeSessionGuest(tx, booking.id);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "makeup.cancelled",
      resource: { type: "MakeupBooking", id: booking.id },
      metadata: { studentId: booking.studentId, targetSessionId: booking.targetSessionId },
    });
    if (student?.userId && target) {
      await notify(tx, {
        userIds: [student.userId],
        kind: "SCHEDULE_CHANGED",
        title: "Buổi học bù đã hủy",
        body: `Buổi học bù lúc ${vnWhen(target.startsAt)} đã được hủy. Giáo vụ sẽ báo bạn nếu xếp buổi khác.`,
        href: null,
        dedupeKey: `makeupCancelled:${booking.id}`,
      });
    }
    return true;
  });
  return done ? { ok: true, bookingId: booking.id } : { ok: false, reason: "already" };
}

/**
 * [VI] Giáo vụ xem lại lượt bù có buổi đích vừa bị dời và giữ nguyên (bỏ cờ "cần xem lại").
 * [EN] Staff reviewed a booking whose target was moved and keep it (clears "needs review").
 * @req R
 */
export async function keepMakeup(
  deps: AcademicDeps,
  session: SessionView,
  input: { bookingId: string },
): Promise<MakeupActionResult> {
  if (!mayManage(session, deps.now())) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(input.bookingId).success) return { ok: false, reason: "not_found" };
  const booking = await repo.findBooking(deps.db, input.bookingId);
  if (!booking) return { ok: false, reason: "not_found" };
  const done = await deps.transact(async (tx) => {
    if ((await repo.setNeedsReview(tx, booking.id, false)) === 0) return false;
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "makeup.reviewed",
      resource: { type: "MakeupBooking", id: booking.id },
      metadata: { targetSessionId: booking.targetSessionId },
    });
    return true;
  });
  return done ? { ok: true, bookingId: booking.id } : { ok: false, reason: "already" };
}

// ───────────── Phản ứng sự kiện / Event reactions ─────────────

/** [VI] Mã tài khoản của các HV (bỏ HV chưa có tài khoản). / [EN] Students' user ids (skips those without one). */
async function userIdsOf(
  tx: TxClient,
  studentIds: readonly string[],
): Promise<Map<string, string>> {
  const briefs = await studentBriefs(tx, studentIds);
  return new Map(
    [...briefs.values()].flatMap((brief) =>
      brief.userId ? [[brief.id, brief.userId] as const] : [],
    ),
  );
}

/**
 * [VI] Buổi đích bị nghỉ (consumer `academic.recheckMakeups`): hủy các lượt bù xếp vào đó (lý do SESSION_CANCELLED),
 *      bỏ HV khỏi buổi, ghi audit hệ thống, báo HV. Chạy lại không đổi gì (hủy có điều kiện, thông báo có khóa).
 * [EN] Target cancelled (consumer `academic.recheckMakeups`): cancels bookings into it (cause SESSION_CANCELLED),
 *      removes the guests, audits as the system, tells the students. Re-running changes nothing.
 * @req R, 3E
 */
export async function cancelMakeupsInto(
  tx: TxClient,
  input: { sessionId: string; at: Date },
): Promise<number> {
  const bookings = await repo.liveBookingsInto(tx, input.sessionId);
  if (bookings.length === 0) return 0;
  const users = await userIdsOf(
    tx,
    bookings.map((row) => row.studentId),
  );
  let cancelled = 0;
  for (const booking of bookings) {
    const changed = await repo.cancelBooking(tx, {
      id: booking.id,
      at: input.at,
      byId: null,
      cause: "SESSION_CANCELLED",
    });
    if (changed === 0) continue;
    cancelled += 1;
    await removeSessionGuest(tx, booking.id);
    await recordAudit(tx, {
      actor: { kind: "system", job: "academic.recheckMakeups" },
      action: "makeup.cancelled",
      resource: { type: "MakeupBooking", id: booking.id },
      metadata: {
        studentId: booking.studentId,
        targetSessionId: booking.targetSessionId,
        cause: "session_cancelled",
      },
    });
    const userId = users.get(booking.studentId);
    if (userId) {
      await notify(tx, {
        userIds: [userId],
        kind: "SCHEDULE_CHANGED",
        title: "Buổi học bù bị hủy",
        body: "Buổi bạn được xếp học bù vừa được báo nghỉ. Giáo vụ sẽ xếp buổi bù khác cho bạn.",
        href: null,
        dedupeKey: `makeupCancelled:${booking.id}`,
      });
    }
  }
  return cancelled;
}

/**
 * [VI] Buổi đích bị dời (consumer `academic.reviewMovedMakeups`): đánh dấu lượt bù "cần xem lại" và báo HV học bù giờ
 *      mới (notifications.notifyClass chỉ báo HV của lớp). Thông báo có khóa theo sự kiện nên chạy lại không báo trùng.
 * [EN] Target moved (consumer `academic.reviewMovedMakeups`): flags bookings "needs review" and tells make-up students
 *      the new time (notifications.notifyClass only tells the class). Per-event dedupe keys prevent duplicates.
 * @req R, 3E
 */
export async function flagMakeupsInto(
  tx: TxClient,
  input: { sessionId: string; eventId: string },
): Promise<number> {
  const bookings = await repo.liveBookingsInto(tx, input.sessionId);
  if (bookings.length === 0) return 0;
  const users = await userIdsOf(
    tx,
    bookings.map((row) => row.studentId),
  );
  for (const booking of bookings) {
    await repo.setNeedsReview(tx, booking.id, true);
    const userId = users.get(booking.studentId);
    if (userId) {
      await notify(tx, {
        userIds: [userId],
        kind: "SCHEDULE_CHANGED",
        title: "Buổi học bù đổi giờ",
        body: "Buổi bạn được xếp học bù vừa đổi giờ. Bấm để xem giờ mới; Giáo vụ sẽ liên hệ nếu cần đổi buổi khác.",
        href: sessionPage(input.sessionId),
        dedupeKey: `makeupMoved:${input.eventId}:${booking.id}`,
      });
    }
  }
  return bookings.length;
}
