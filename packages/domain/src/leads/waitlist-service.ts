/**
 * [VI] Danh sách chờ của lớp đã đủ sĩ số (mục Q, G2B-05), chỉ Chủ TT và Giáo vụ (`lead.manage`):
 *      - Đưa một lead (từ trang lead) hoặc một HV (từ trang lớp, khi thêm HV báo lớp đầy) vào danh sách chờ; lớp còn chỗ
 *        thì không nhận (xếp thẳng vào lớp).
 *      - Xem danh sách chờ của lớp (ai vào trước đứng trước, lead hay HV), bỏ một người, xếp HV đang chờ vào lớp khi có
 *        chỗ (gọi classes.addStudent rồi bỏ khỏi danh sách).
 *      - Consumer `leads.waitlistSeatFreed`: HV rời lớp, chuyển lớp hoặc bảo lưu làm lớp có chỗ trống mà danh sách chờ
 *        còn người thì báo những người đã đưa họ vào danh sách (chỉ tên lớp và số người chờ).
 * [EN] Waiting lists of full classes (section Q, G2B-05), owners and staff only (`lead.manage`):
 *      - Put a lead (from the lead page) or a student (from the class page, when adding reports the class full) on the
 *        waiting list; classes with seats refuse (enrol directly instead).
 *      - See a class's waiting list (first come first, lead or student), drop someone, and move a waiting student into
 *        the class once a seat frees (classes.addStudent, then off the list).
 *      - Consumer `leads.waitlistSeatFreed`: when a student leaves, transfers or reserves and the class has a free seat
 *        while people wait, the staff who listed them are told (class name and waiting count only).
 * @req Q, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, type SessionView } from "../accounts";
import { addStudent, classSeatsOf, type AddStudentResult, type ClassesDeps } from "../classes";
import { defineConsumer } from "../kernel/consumers";
import { isUniqueViolation, type TxClient } from "../kernel/runtime";
import { notify } from "../notifications";
import { studentBriefs } from "../students";
import { classTakesEnrolment, leadConvertible, seatFreedText } from "./enrol-rules";
import * as repo from "./repo";
import { leadCode } from "./rules";
import type { LeadsDeps } from "./service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "lead.manage").allowed;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

/** [VI] Một người trong danh sách chờ. / [EN] One person on a waiting list. */
export interface WaitlistItem {
  id: string;
  kind: "lead" | "student";
  name: string;
  /** [VI] Mã lead "TS-…" hoặc mã HV. / [EN] The lead code "TS-…" or the student code. */
  code: string;
  leadId: string | null;
  studentId: string | null;
  createdAt: Date;
}

/** [VI] Danh sách chờ của một lớp. / [EN] A class's waiting list. */
export interface ClassWaitlistView {
  seatsLeft: number;
  items: WaitlistItem[];
}

/**
 * [VI] Danh sách chờ của lớp (ai vào trước đứng trước). Không có quyền hoặc lớp sai thì null.
 * [EN] A class's waiting list (first come first). Null without permission or for a bad class.
 * @req Q, 7
 */
export async function classWaitlist(
  deps: LeadsDeps,
  session: SessionView,
  classId: string,
): Promise<ClassWaitlistView | null> {
  if (!mayManage(session, deps.now()) || !UUID_RE.test(classId)) return null;
  const [seats, rows] = await Promise.all([
    classSeatsOf(deps.db, [classId]),
    repo.waitlistOfClass(deps.db, classId),
  ]);
  const facts = seats.get(classId);
  if (!facts) return null;
  const students = await studentBriefs(
    deps.db,
    rows.flatMap((row) => (row.studentId ? [row.studentId] : [])),
  );
  const leads = await Promise.all(
    rows.map((row) => (row.leadId ? repo.findLead(deps.db, row.leadId) : Promise.resolve(null))),
  );
  const items = rows.map((row, index): WaitlistItem => {
    const student = row.studentId ? students.get(row.studentId) : undefined;
    const lead = leads[index];
    return {
      id: row.id,
      kind: row.studentId ? "student" : "lead",
      name: student?.fullName ?? row.leadName ?? "—",
      code: student?.code ?? (lead ? leadCode(lead.number) : "—"),
      leadId: row.leadId,
      studentId: row.studentId,
      createdAt: row.createdAt,
    };
  });
  return { seatsLeft: facts.seatsLeft, items };
}

/** [VI] Kết quả đưa vào danh sách chờ. / [EN] Waitlisting outcome. */
export type JoinWaitlistResult =
  | { ok: true; entryId: string }
  | {
      ok: false;
      reason:
        "forbidden" | "not_found" | "locked" | "class_unavailable" | "has_seats" | "duplicate";
    };

/** [VI] Kiểm lớp nhận danh sách chờ: đang mở và đã đầy. / [EN] The class must be open and full. */
async function checkFullClass(deps: LeadsDeps, classId: string) {
  if (!UUID_RE.test(classId)) return "class_unavailable" as const;
  const facts = (await classSeatsOf(deps.db, [classId])).get(classId);
  if (!facts || !classTakesEnrolment(facts.status)) return "class_unavailable" as const;
  return facts.seatsLeft > 0 ? ("has_seats" as const) : null;
}

/** [VI] Ghi dòng chờ và audit. / [EN] Writes the waiting row and its audit. */
async function join(
  deps: LeadsDeps,
  session: SessionView,
  data: { classId: string; leadId: string | null; studentId: string | null },
  resource: { type: "Lead" | "Student"; id: string },
): Promise<JoinWaitlistResult> {
  try {
    const entryId = await deps.transact(async (tx) => {
      const created = await repo.insertWaitlist(tx, { ...data, createdById: session.user.id });
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "waitlist.joined",
        resource,
        metadata: { classId: data.classId, entryId: created.id },
      });
      return created.id;
    });
    return { ok: true, entryId };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "duplicate" };
    throw error;
  }
}

/**
 * [VI] Đưa lead vào danh sách chờ của một lớp đã đầy. Lead đã đăng ký thì khóa. Audit `waitlist.joined`.
 * [EN] Puts a lead on a full class's waiting list. Enrolled leads are locked. Audits `waitlist.joined`.
 * @req Q
 */
export async function waitlistLead(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
  classId: string,
): Promise<JoinWaitlistResult> {
  if (!mayManage(session, deps.now())) return { ok: false, reason: "forbidden" };
  const lead = UUID_RE.test(leadId) ? await repo.findLead(deps.db, leadId) : null;
  if (!lead) return { ok: false, reason: "not_found" };
  if (!leadConvertible(lead)) return { ok: false, reason: "locked" };
  const blocked = await checkFullClass(deps, classId);
  if (blocked) return { ok: false, reason: blocked };
  return join(
    deps,
    session,
    { classId, leadId: lead.id, studentId: null },
    {
      type: "Lead",
      id: lead.id,
    },
  );
}

/**
 * [VI] Đưa HV vào danh sách chờ của một lớp đã đầy (trang lớp). Audit `waitlist.joined`.
 * [EN] Puts a student on a full class's waiting list (class page). Audits `waitlist.joined`.
 * @req Q
 */
export async function waitlistStudentForClass(
  deps: LeadsDeps,
  session: SessionView,
  classId: string,
  studentId: string,
): Promise<JoinWaitlistResult> {
  if (!mayManage(session, deps.now())) return { ok: false, reason: "forbidden" };
  const student = UUID_RE.test(studentId)
    ? (await studentBriefs(deps.db, [studentId])).get(studentId)
    : undefined;
  if (!student) return { ok: false, reason: "not_found" };
  const blocked = await checkFullClass(deps, classId);
  if (blocked) return { ok: false, reason: blocked };
  return join(
    deps,
    session,
    { classId, leadId: null, studentId: student.id },
    {
      type: "Student",
      id: student.id,
    },
  );
}

/** [VI] Kết quả bỏ khỏi danh sách chờ. / [EN] Removal outcome. */
export type LeaveWaitlistResult =
  { ok: true; classId: string } | { ok: false; reason: "forbidden" | "not_found" };

/**
 * [VI] Bỏ một người khỏi danh sách chờ. Audit `waitlist.left`. / [EN] Drops someone from a waiting list.
 * @req Q
 */
export async function leaveWaitlist(
  deps: LeadsDeps,
  session: SessionView,
  entryId: string,
): Promise<LeaveWaitlistResult> {
  if (!mayManage(session, deps.now())) return { ok: false, reason: "forbidden" };
  const row = UUID_RE.test(entryId) ? await repo.findWaitlist(deps.db, entryId) : null;
  if (!row) return { ok: false, reason: "not_found" };
  await deps.transact(async (tx) => {
    if ((await repo.deleteWaitlist(tx, row.id)) === 0) return;
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "waitlist.left",
      resource: row.studentId
        ? { type: "Student", id: row.studentId }
        : { type: "Lead", id: row.leadId ?? row.id },
      metadata: { classId: row.classId, entryId: row.id },
    });
  });
  return { ok: true, classId: row.classId };
}

/** [VI] Kết quả xếp HV đang chờ vào lớp. / [EN] Outcome of enrolling a waiting student. */
export type AdmitWaitlistResult =
  | { ok: true; classId: string }
  | { ok: false; reason: "forbidden" | "not_found" | "is_lead" }
  | { ok: false; reason: Exclude<AddStudentResult, { ok: true }>["reason"] };

/**
 * [VI] Xếp HV đang chờ vào lớp (classes.addStudent: giữ chỗ có điều kiện nên không vượt sĩ số), rồi bỏ khỏi danh sách.
 *      Dòng của lead thì phải chuyển lead thành HV ở trang lead (`is_lead`).
 * [EN] Enrols a waiting student (classes.addStudent takes the seat conditionally, so capacity holds), then drops the
 *      row. Lead rows must be converted on the lead page (`is_lead`).
 * @req Q, 3D
 */
export async function admitFromWaitlist(
  deps: { leads: LeadsDeps; classes: ClassesDeps },
  session: SessionView,
  entryId: string,
): Promise<AdmitWaitlistResult> {
  if (!mayManage(session, deps.leads.now())) return { ok: false, reason: "forbidden" };
  const row = UUID_RE.test(entryId) ? await repo.findWaitlist(deps.leads.db, entryId) : null;
  if (!row) return { ok: false, reason: "not_found" };
  if (!row.studentId) return { ok: false, reason: "is_lead" };
  const added = await addStudent(deps.classes, session, {
    classId: row.classId,
    studentId: row.studentId,
  });
  if (!added.ok && added.reason !== "already_enrolled") return added;
  await repo.deleteWaitlist(deps.leads.db, row.id);
  return { ok: true, classId: row.classId };
}

/**
 * [VI] Lớp vừa có chỗ: còn người chờ thì báo những người đã đưa họ vào danh sách (mỗi sự kiện một lần).
 * [EN] A seat freed up: if people wait, tell the staff who listed them (once per event).
 */
async function tellWaitlistOwners(tx: TxClient, classId: string, eventId: string) {
  const [seats, rows] = await Promise.all([
    classSeatsOf(tx, [classId]),
    repo.waitlistOfClass(tx, classId),
  ]);
  const facts = seats.get(classId);
  if (!facts || rows.length === 0 || facts.seatsLeft === 0 || !classTakesEnrolment(facts.status)) {
    return;
  }
  const text = seatFreedText(facts.name, rows.length, facts.seatsLeft);
  await notify(tx, {
    userIds: [...new Set(rows.map((row) => row.createdById))],
    kind: "GENERAL",
    title: text.title,
    body: text.body,
    href: `/quan-tri/lop-hoc/${classId}#danh-sach-cho`,
    dedupeKey: `waitlist-seat:${eventId}`,
  });
}

/** [VI] HV rời lớp: lớp có thể có chỗ. / [EN] A student left: the class may have a seat. */
export const waitlistOnRemovedConsumer = defineConsumer({
  name: "leads.waitlistSeatFreed",
  type: "enrollment.removed",
  version: 1,
  handle: async (tx, event) => {
    await tellWaitlistOwners(tx, event.payload.classId, event.eventId);
  },
});

/** [VI] HV chuyển lớp: lớp cũ có thể có chỗ. / [EN] A transfer: the old class may have a seat. */
export const waitlistOnTransferredConsumer = defineConsumer({
  name: "leads.waitlistSeatFreedByTransfer",
  type: "enrollment.transferred",
  version: 1,
  handle: async (tx, event) => {
    await tellWaitlistOwners(tx, event.payload.fromClassId, event.eventId);
  },
});

/** [VI] HV bảo lưu: lớp có thể có chỗ. / [EN] A reservation: the class may have a seat. */
export const waitlistOnReservedConsumer = defineConsumer({
  name: "leads.waitlistSeatFreedByReservation",
  type: "enrollment.reserved",
  version: 1,
  handle: async (tx, event) => {
    await tellWaitlistOwners(tx, event.payload.classId, event.eventId);
  },
});

/**
 * [VI] Các consumer của leads, worker gom vào registry. / [EN] Leads consumers, listed by the worker registry.
 * @see ADR-0003
 */
export const LEADS_CONSUMERS = [
  waitlistOnRemovedConsumer,
  waitlistOnTransferredConsumer,
  waitlistOnReservedConsumer,
] as const;
