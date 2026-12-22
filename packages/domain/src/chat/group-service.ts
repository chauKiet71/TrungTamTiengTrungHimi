/**
 * [VI] Nhóm chat lớp đồng bộ theo sự kiện lớp (G3-09, mục 3D và bảng vòng đời mục 5):
 *      - Lớp được tạo → có nhóm (tên nhóm = tên lớp). Nhóm thiếu (lớp có từ trước G3) được tạo bù khi có sự kiện hoặc
 *        ở lượt đồng bộ hằng ngày, kèm thành viên hiện tại.
 *      - HV được thêm, GV được gán, HV quay lại sau bảo lưu → vào nhóm và xem được lịch sử nhóm.
 *      - HV bị rút, chuyển lớp (rời nhóm cũ, vào nhóm mới), hết hạn bảo lưu, GV bị bỏ gán → rời nhóm.
 *      - HV bảo lưu → giữ nguyên. HV học bù ở lớp khác → không vào nhóm lớp đó (học bù không có sự kiện ghi danh).
 *      - Lớp kết thúc hoặc bị hủy → nhóm chỉ đọc.
 *      Mọi bước idempotent: chạy lại cùng sự kiện không đổi gì.
 * [EN] Class chat groups synced from class events (G3-09, section 3D and the section 5 lifecycle table):
 *      - A class is created → it gets a group (named after the class). Missing groups (classes older than G3) are
 *        created on the next event or by the daily sync, with the current members.
 *      - A student is added, a teacher assigned, a student resumes after a reservation → joins and sees the history.
 *      - A student is removed, transferred (leaves the old group, joins the new), a reservation expires, a teacher is
 *        unassigned → leaves.
 *      - A reservation keeps membership. A makeup student does not join the other class's group (no enrollment event).
 *      - A class ends or is cancelled → the group becomes read-only.
 *      Every step is idempotent: replaying an event changes nothing.
 * @req 3D, 5
 */
import { allLiveClassRefs, classAccessFacts, classMemberRefs, enrollmentForMove } from "../classes";
import { defineConsumer, PermanentError } from "../kernel/consumers";
import type { DbClient, TxClient } from "../kernel/runtime";
import { applyFileScanConsumer } from "./file-scan-service";
import * as repo from "./repo";

type Db = DbClient | TxClient;

const CLOSED = new Set(["ENDED", "CANCELLED"]);

/**
 * [VI] Nhóm chat của một lớp; chưa có thì tạo kèm thành viên hiện tại. Lớp không tồn tại thì lỗi vĩnh viễn.
 * [EN] A class's chat group; created with the current members when missing. A missing class is a permanent error.
 * @req 3D, 5
 */
export async function ensureClassGroup(db: Db, classId: string, now: Date) {
  const existing = await repo.findClassGroup(db, classId);
  if (existing) return existing;
  const facts = (await classAccessFacts(db, [classId])).get(classId);
  if (!facts) throw new PermanentError("chat.classMissing");
  const group = await repo.insertConversation(db, {
    kind: "CLASS",
    classId,
    title: facts.name,
    readOnlyAt: CLOSED.has(facts.status) ? now : null,
    createdAt: now,
  });
  for (const member of await classMemberRefs(db, [classId])) {
    await repo.insertMember(db, group.id, member.userId, now);
  }
  return group;
}

/**
 * [VI] Cho một người vào nhóm lớp (đã ở trong thì thôi). / [EN] Adds someone to a class group (no-op when present).
 * @req 5
 */
export async function joinClassGroup(
  db: Db,
  classId: string,
  userId: string,
  now: Date,
): Promise<void> {
  const group = await ensureClassGroup(db, classId, now);
  if (await repo.findLiveMember(db, group.id, userId)) return;
  await repo.insertMember(db, group.id, userId, now);
}

/**
 * [VI] Cho một người rời nhóm lớp (lịch sử tin vẫn giữ). / [EN] Removes someone from a class group (history stays).
 * @req 5
 */
export async function leaveClassGroup(
  db: Db,
  classId: string,
  userId: string,
  now: Date,
): Promise<void> {
  const group = await repo.findClassGroup(db, classId);
  if (!group) return;
  await repo.leaveMembers(db, group.id, [userId], now);
}

/**
 * [VI] Chuyển nhóm lớp sang chỉ đọc (lớp kết thúc, bị hủy). / [EN] Makes a class group read-only (ended, cancelled).
 * @req 5
 */
export async function closeClassGroup(db: Db, classId: string, now: Date): Promise<void> {
  const group = await ensureClassGroup(db, classId, now);
  if (group.readOnlyAt) return;
  await repo.updateConversation(db, group.id, { readOnlyAt: now });
}

/**
 * [VI] Lượt đồng bộ hằng ngày: tạo bù nhóm cho lớp còn chạy chưa có nhóm, khóa nhóm của lớp đã kết thúc/hủy.
 *      `scope` giới hạn vào vài lớp (test chạy song song không đụng lớp của nhau).
 * [EN] Daily sync pass: creates missing groups for live classes and locks groups of ended/cancelled classes.
 *      `scope` limits it to some classes (parallel tests stay out of each other's classes).
 * @req 3D, 5
 */
export async function syncClassGroups(
  db: DbClient,
  now: Date,
  scope?: { classIds: readonly string[] },
): Promise<{ created: number; closed: number }> {
  const inScope = (classId: string | null) =>
    classId !== null && (!scope || scope.classIds.includes(classId));
  const live = (await allLiveClassRefs(db)).filter((row) => inScope(row.id));
  const has = await repo.classIdsWithGroup(
    db,
    live.map((row) => row.id),
  );
  let created = 0;
  for (const row of live) {
    if (has.has(row.id)) continue;
    await ensureClassGroup(db, row.id, now);
    created += 1;
  }
  const open = (await repo.openClassGroups(db)).filter((row) => inScope(row.classId));
  const facts = await classAccessFacts(
    db,
    open.flatMap((row) => (row.classId ? [row.classId] : [])),
  );
  let closed = 0;
  for (const row of open) {
    const status = row.classId ? facts.get(row.classId)?.status : undefined;
    if (!status || !CLOSED.has(status)) continue;
    await repo.updateConversation(db, row.id, { readOnlyAt: now });
    closed += 1;
  }
  return { created, closed };
}

const at = (iso: string) => new Date(iso);

/** [VI] Lớp mới → có nhóm. / [EN] A new class gets a group. */
export const groupOnClassCreated = defineConsumer({
  name: "chat.groupOnClassCreated",
  type: "class.created",
  version: 1,
  handle: async (tx, event) => {
    await ensureClassGroup(tx, event.payload.classId, at(event.occurredAt));
  },
});

/** [VI] Lớp kết thúc → nhóm chỉ đọc. / [EN] An ended class makes its group read-only. */
export const groupOnClassEnded = defineConsumer({
  name: "chat.groupOnClassEnded",
  type: "class.ended",
  version: 1,
  handle: async (tx, event) => {
    await closeClassGroup(tx, event.payload.classId, at(event.occurredAt));
  },
});

/** [VI] Lớp bị hủy → nhóm chỉ đọc. / [EN] A cancelled class makes its group read-only. */
export const groupOnClassCancelled = defineConsumer({
  name: "chat.groupOnClassCancelled",
  type: "class.cancelled",
  version: 1,
  handle: async (tx, event) => {
    await closeClassGroup(tx, event.payload.classId, at(event.occurredAt));
  },
});

/** [VI] GV được gán → vào nhóm. / [EN] An assigned teacher joins. */
export const groupOnTeacherAssigned = defineConsumer({
  name: "chat.groupOnTeacherAssigned",
  type: "class.teacherAssigned",
  version: 1,
  handle: async (tx, event) => {
    const { classId, userId } = event.payload;
    await joinClassGroup(tx, classId, userId, at(event.occurredAt));
  },
});

/** [VI] GV bị bỏ gán → rời nhóm. / [EN] An unassigned teacher leaves. */
export const groupOnTeacherUnassigned = defineConsumer({
  name: "chat.groupOnTeacherUnassigned",
  type: "class.teacherUnassigned",
  version: 1,
  handle: async (tx, event) => {
    const { classId, userId } = event.payload;
    await leaveClassGroup(tx, classId, userId, at(event.occurredAt));
  },
});

/** [VI] HV được thêm vào lớp → vào nhóm. / [EN] An added student joins. */
export const groupOnEnrollmentAdded = defineConsumer({
  name: "chat.groupOnEnrollmentAdded",
  type: "enrollment.added",
  version: 1,
  handle: async (tx, event) => {
    const { classId, userId } = event.payload;
    await joinClassGroup(tx, classId, userId, at(event.occurredAt));
  },
});

/** [VI] HV bị rút hoặc hết hạn bảo lưu → rời nhóm. / [EN] A removed student (or expired reservation) leaves. */
export const groupOnEnrollmentRemoved = defineConsumer({
  name: "chat.groupOnEnrollmentRemoved",
  type: "enrollment.removed",
  version: 1,
  handle: async (tx, event) => {
    const { classId, userId } = event.payload;
    await leaveClassGroup(tx, classId, userId, at(event.occurredAt));
  },
});

/** [VI] HV chuyển lớp → rời nhóm cũ, vào nhóm mới. / [EN] A transfer leaves the old group and joins the new one. */
export const groupOnEnrollmentTransferred = defineConsumer({
  name: "chat.groupOnEnrollmentTransferred",
  type: "enrollment.transferred",
  version: 1,
  handle: async (tx, event) => {
    const { fromClassId, toClassId, userId } = event.payload;
    const now = at(event.occurredAt);
    await leaveClassGroup(tx, fromClassId, userId, now);
    await joinClassGroup(tx, toClassId, userId, now);
  },
});

/**
 * [VI] HV quay lại sau bảo lưu → vào nhóm lớp mới; nếu quay lại lớp khác thì rời nhóm lớp cũ.
 * [EN] A student resuming after a reservation joins the new class group; resuming elsewhere leaves the old group.
 */
export const groupOnEnrollmentResumed = defineConsumer({
  name: "chat.groupOnEnrollmentResumed",
  type: "enrollment.resumed",
  version: 1,
  handle: async (tx, event) => {
    const { classId, userId, previousEnrollmentId } = event.payload;
    const now = at(event.occurredAt);
    const previous = await enrollmentForMove(tx, previousEnrollmentId);
    if (previous && previous.classId !== classId) {
      await leaveClassGroup(tx, previous.classId, userId, now);
    }
    await joinClassGroup(tx, classId, userId, now);
  },
});

/**
 * [VI] Các consumer của chat, worker gom vào registry. HV bảo lưu không có consumer: giữ nguyên nhóm (mục 5).
 * [EN] Chat consumers, listed by the worker registry. Reservations have none: membership is kept (section 5).
 * @see ADR-0003
 */
export const CHAT_CONSUMERS = [
  groupOnClassCreated,
  groupOnClassEnded,
  groupOnClassCancelled,
  groupOnTeacherAssigned,
  groupOnTeacherUnassigned,
  groupOnEnrollmentAdded,
  groupOnEnrollmentRemoved,
  groupOnEnrollmentTransferred,
  groupOnEnrollmentResumed,
  applyFileScanConsumer,
] as const;
