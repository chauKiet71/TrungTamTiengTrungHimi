/**
 * [VI] Truy cập DB của module leads (mục Q, G2B-01..06): bảng Lead, LeadAppointment, PlacementTest, TrialLesson,
 *      WaitlistEntry. Chỉ service của module gọi file này.
 * [EN] DB access of the leads module (section Q, G2B-01..06): the Lead, LeadAppointment, PlacementTest, TrialLesson
 *      and WaitlistEntry tables. Only the module's services call it.
 * @req Q, 8.1
 */
import type { ModuleDb } from "../kernel/runtime";
import type { AppointmentKindId, AppointmentStatusId } from "./appointment-rules";
import type { PlacementLevelId } from "./placement-rules";
import type { TrialStatusId } from "./trial-rules";
import type {
  LeadConsentMethodId,
  LeadLostReasonId,
  LeadNeedId,
  LeadSourceId,
  LeadStatusId,
} from "./rules";

/** [VI] Phần DB của module. / [EN] The module's DB slice. */
export type LeadsDb = ModuleDb<"leads">;

const LEAD_SELECT = {
  id: true,
  number: true,
  fullName: true,
  phone: true,
  email: true,
  birthYear: true,
  source: true,
  need: true,
  preferredTime: true,
  note: true,
  status: true,
  lostReason: true,
  assigneeId: true,
  consentAt: true,
  consentMethod: true,
  lastContactAt: true,
  studentId: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** [VI] Một dòng Lead. / [EN] One Lead row. */
export interface LeadRow {
  id: string;
  number: number;
  fullName: string;
  phone: string | null;
  email: string | null;
  birthYear: number | null;
  source: LeadSourceId;
  need: LeadNeedId;
  preferredTime: string | null;
  note: string | null;
  status: LeadStatusId;
  lostReason: LeadLostReasonId | null;
  assigneeId: string | null;
  consentAt: Date;
  consentMethod: LeadConsentMethodId;
  lastContactAt: Date;
  studentId: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

/** [VI] Các trường hồ sơ sửa được. / [EN] Editable profile fields. */
export interface LeadFields {
  fullName: string;
  phone: string | null;
  email: string | null;
  birthYear: number | null;
  source: LeadSourceId;
  need: LeadNeedId;
  preferredTime: string | null;
  note: string | null;
  assigneeId: string | null;
  consentMethod: LeadConsentMethodId;
}

/**
 * [VI] Thêm một lead mới vào bảng. / [EN] Inserts a lead.
 * @req Q
 */
export async function insertLead(
  db: LeadsDb,
  data: LeadFields & { consentAt: Date; lastContactAt: Date; createdById: string },
): Promise<{ id: string; number: number }> {
  return db.lead.create({ data, select: { id: true, number: true } });
}

/**
 * [VI] Một lead theo id. / [EN] One lead by id.
 * @req Q
 */
export async function findLead(db: LeadsDb, id: string): Promise<LeadRow | null> {
  return db.lead.findUnique({ where: { id }, select: LEAD_SELECT });
}

/** [VI] Bộ lọc danh sách. / [EN] List filter. */
export interface LeadFilter {
  status?: LeadStatusId;
  assigneeId?: string;
  q?: string;
}

function whereOf(filter: LeadFilter) {
  const q = filter.q?.trim() ?? "";
  const digits = q.replace(/\D/g, "");
  const code = /^ts-?(\d{1,9})$/i.exec(q);
  const or = q
    ? [
        { fullName: { contains: q, mode: "insensitive" as const } },
        ...(q.includes("@") ? [{ email: { contains: q.toLowerCase() } }] : []),
        ...(digits.length >= 3 && !code ? [{ phone: { contains: digits } }] : []),
        ...(code ? [{ number: Number(code[1]) }] : []),
      ]
    : undefined;
  return {
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.assigneeId ? { assigneeId: filter.assigneeId } : {}),
    ...(or ? { OR: or } : {}),
  };
}

/**
 * [VI] Một trang lead, liên hệ gần nhất trước. / [EN] One page of leads, most recently contacted first.
 * @req Q
 */
export async function listLeads(
  db: LeadsDb,
  filter: LeadFilter,
  skip: number,
  take: number,
): Promise<{ rows: LeadRow[]; total: number }> {
  const where = whereOf(filter);
  const [rows, total] = await Promise.all([
    db.lead.findMany({
      where,
      select: LEAD_SELECT,
      orderBy: [{ lastContactAt: "desc" }, { number: "desc" }],
      skip,
      take,
    }),
    db.lead.count({ where }),
  ]);
  return { rows, total };
}

/**
 * [VI] Số lead theo trạng thái (cho thẻ lọc), có thể chỉ của một người phụ trách.
 * [EN] Lead counts per status (for the filter chips), optionally for one assignee.
 * @req Q
 */
export async function countByStatus(
  db: LeadsDb,
  assigneeId?: string,
): Promise<{ status: LeadStatusId; count: number }[]> {
  const rows = await db.lead.groupBy({
    by: ["status"],
    where: assigneeId ? { assigneeId } : {},
    _count: { _all: true },
  });
  return rows.map((row) => ({ status: row.status, count: row._count._all }));
}

/**
 * [VI] Sửa hồ sơ; trả số dòng đổi (0 nếu lead đã đăng ký hoặc không còn).
 * [EN] Updates the profile; returns rows changed (0 when enrolled or gone).
 * @req Q
 */
export async function updateLeadFields(db: LeadsDb, id: string, data: LeadFields): Promise<number> {
  const result = await db.lead.updateMany({
    where: { id, status: { not: "ENROLLED" } },
    data,
  });
  return result.count;
}

/**
 * [VI] Đổi trạng thái có điều kiện (trạng thái cũ phải còn như lúc đọc), ghi lần liên hệ cuối.
 * [EN] Conditionally changes the status (the old one must still hold) and records the last contact.
 * @req Q
 */
export async function setLeadStatus(
  db: LeadsDb,
  id: string,
  input: { from: LeadStatusId; to: LeadStatusId; lostReason: LeadLostReasonId | null; at: Date },
): Promise<number> {
  const result = await db.lead.updateMany({
    where: { id, status: input.from },
    data: { status: input.to, lostReason: input.lostReason, lastContactAt: input.at },
  });
  return result.count;
}

/**
 * [VI] Lead mới nhất cùng SĐT hoặc email (để báo trùng). / [EN] The newest lead sharing a phone or an email.
 * @req Q, I.2
 */
export async function findLeadByContact(
  db: LeadsDb,
  contact: { phone: string | null; email: string | null },
  exceptId?: string,
): Promise<{ id: string; number: number; fullName: string; status: LeadStatusId } | null> {
  const or = [
    ...(contact.phone ? [{ phone: contact.phone }] : []),
    ...(contact.email ? [{ email: contact.email }] : []),
  ];
  if (or.length === 0) return null;
  return db.lead.findFirst({
    where: { OR: or, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true, number: true, fullName: true, status: true },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * [VI] Xóa lead chưa đăng ký có lần liên hệ cuối trước mốc (mục 8.1). Trả số lead đã xóa.
 * [EN] Deletes non-enrolled leads last contacted before the cutoff (section 8.1). Returns how many.
 * @req 8.1
 */
export async function deleteStaleLeads(db: LeadsDb, cutoff: Date): Promise<number> {
  const result = await db.lead.deleteMany({
    where: { status: { not: "ENROLLED" }, lastContactAt: { lt: cutoff } },
  });
  return result.count;
}

/**
 * [VI] Xóa một lead còn "Mới" và chưa gắn HV (hủy lô nhập). Trả số dòng xóa.
 * [EN] Deletes a lead still "new" with no student (import undo). Returns rows deleted.
 * @req I.2
 */
export async function deleteNewLead(db: LeadsDb, id: string): Promise<number> {
  const result = await db.lead.deleteMany({ where: { id, status: "NEW", studentId: null } });
  return result.count;
}

/** [VI] Một lịch hẹn kèm mã và tên lead. / [EN] One appointment with its lead's code and name. */
export interface AppointmentRow {
  id: string;
  leadId: string;
  kind: AppointmentKindId;
  at: Date;
  assigneeId: string;
  note: string | null;
  status: AppointmentStatusId;
  remindedAt: Date | null;
  closedAt: Date | null;
  lead: { number: number; fullName: string; status: LeadStatusId };
}

const APPOINTMENT_SELECT = {
  id: true,
  leadId: true,
  kind: true,
  at: true,
  assigneeId: true,
  note: true,
  status: true,
  remindedAt: true,
  closedAt: true,
  lead: { select: { number: true, fullName: true, status: true } },
} as const;

/**
 * [VI] Thêm một lịch hẹn mới cho lead. / [EN] Inserts an appointment.
 * @req Q
 */
export async function insertAppointment(
  db: LeadsDb,
  data: {
    leadId: string;
    kind: AppointmentKindId;
    at: Date;
    assigneeId: string;
    note: string | null;
    createdById: string;
  },
): Promise<{ id: string }> {
  return db.leadAppointment.create({ data, select: { id: true } });
}

/**
 * [VI] Một lịch hẹn theo id. / [EN] One appointment by id.
 * @req Q
 */
export async function findAppointment(db: LeadsDb, id: string): Promise<AppointmentRow | null> {
  return db.leadAppointment.findUnique({ where: { id }, select: APPOINTMENT_SELECT });
}

/**
 * [VI] Lịch hẹn của một lead: đang hẹn trước (sớm nhất trước), rồi đã đóng (mới nhất trước), tối đa 50.
 * [EN] A lead's appointments: planned first (soonest first), then closed (newest first), at most 50.
 * @req Q
 */
export async function appointmentsOfLead(db: LeadsDb, leadId: string): Promise<AppointmentRow[]> {
  const [planned, closed] = await Promise.all([
    db.leadAppointment.findMany({
      where: { leadId, status: "PLANNED" },
      select: APPOINTMENT_SELECT,
      orderBy: { at: "asc" },
      take: 20,
    }),
    db.leadAppointment.findMany({
      where: { leadId, status: { not: "PLANNED" } },
      select: APPOINTMENT_SELECT,
      orderBy: { at: "desc" },
      take: 30,
    }),
  ]);
  return [...planned, ...closed];
}

/**
 * [VI] Số lịch đang hẹn của một lead. / [EN] How many planned appointments a lead has.
 * @req Q
 */
export async function countPlanned(db: LeadsDb, leadId: string): Promise<number> {
  return db.leadAppointment.count({ where: { leadId, status: "PLANNED" } });
}

/**
 * [VI] Lịch đang hẹn của một người trước mốc `before` (gồm cả lịch đã qua giờ chưa đóng), sớm nhất trước.
 * [EN] One person's planned appointments before `before` (overdue ones included), soonest first.
 * @req Q
 */
export async function plannedFor(
  db: LeadsDb,
  assigneeId: string,
  before: Date,
  take: number,
): Promise<AppointmentRow[]> {
  return db.leadAppointment.findMany({
    where: { assigneeId, status: "PLANNED", at: { lt: before } },
    select: APPOINTMENT_SELECT,
    orderBy: { at: "asc" },
    take,
  });
}

/**
 * [VI] Đóng lịch đang hẹn (xong/hủy); trả 0 nếu lịch đã đóng trước đó.
 * [EN] Closes a planned appointment (done/cancelled); 0 when it was already closed.
 * @req Q
 */
export async function closeAppointmentRow(
  db: LeadsDb,
  id: string,
  status: "DONE" | "CANCELLED",
  at: Date,
): Promise<number> {
  const result = await db.leadAppointment.updateMany({
    where: { id, status: "PLANNED" },
    data: { status, closedAt: at },
  });
  return result.count;
}

/**
 * [VI] Ghi lần liên hệ cuối của lead (lùi hạn xóa 12 tháng), trừ lead đã đăng ký.
 * [EN] Records a lead's last contact (pushing the 12-month purge back), except for enrolled leads.
 * @req Q, 8.1
 */
export async function touchLead(db: LeadsDb, id: string, at: Date): Promise<void> {
  await db.lead.updateMany({
    where: { id, status: { not: "ENROLLED" } },
    data: { lastContactAt: at },
  });
}

/**
 * [VI] Lịch đang hẹn đã tới giờ mà chưa nhắc, sớm nhất trước. / [EN] Due planned appointments not yet reminded.
 * @req Q
 */
export async function dueAppointments(
  db: LeadsDb,
  now: Date,
  take: number,
): Promise<AppointmentRow[]> {
  return db.leadAppointment.findMany({
    where: { status: "PLANNED", remindedAt: null, at: { lte: now } },
    select: APPOINTMENT_SELECT,
    orderBy: { at: "asc" },
    take,
  });
}

/**
 * [VI] Giữ chỗ nhắc một lịch (chỉ một lần); trả false nếu lịch đã được nhắc hoặc đã đóng.
 * [EN] Claims one reminder (once only); false when it was already reminded or closed.
 * @req Q
 */
export async function claimReminder(db: LeadsDb, id: string, at: Date): Promise<boolean> {
  const result = await db.leadAppointment.updateMany({
    where: { id, status: "PLANNED", remindedAt: null },
    data: { remindedAt: at },
  });
  return result.count === 1;
}

/** [VI] Một kết quả test xếp lớp. / [EN] One placement test result. */
export interface PlacementRow {
  id: string;
  listening: number | null;
  speaking: number | null;
  reading: number | null;
  writing: number | null;
  recommendedLevel: PlacementLevelId;
  note: string | null;
  testedAt: Date;
  testerId: string;
}

/**
 * [VI] Ghi một kết quả test xếp lớp (G2B-03). / [EN] Inserts a placement test result (G2B-03).
 * @req Q
 */
export async function insertPlacement(
  db: LeadsDb,
  data: {
    leadId: string;
    listening: number | null;
    speaking: number | null;
    reading: number | null;
    writing: number | null;
    recommendedLevel: PlacementLevelId;
    note: string | null;
    testedAt: Date;
    testerId: string;
  },
): Promise<{ id: string }> {
  return db.placementTest.create({ data, select: { id: true } });
}

/**
 * [VI] Các lần test của một lead, mới nhất trước. / [EN] A lead's tests, newest first.
 * @req Q
 */
export async function placementsOfLead(
  db: LeadsDb,
  leadId: string,
  take: number,
): Promise<PlacementRow[]> {
  return db.placementTest.findMany({
    where: { leadId },
    select: {
      id: true,
      listening: true,
      speaking: true,
      reading: true,
      writing: true,
      recommendedLevel: true,
      note: true,
      testedAt: true,
      testerId: true,
    },
    orderBy: { testedAt: "desc" },
    take,
  });
}

/** [VI] Một buổi học thử. / [EN] One trial lesson. */
export interface TrialRow {
  id: string;
  leadId: string;
  sessionId: string;
  status: TrialStatusId;
  comment: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

const TRIAL_SELECT = {
  id: true,
  leadId: true,
  sessionId: true,
  status: true,
  comment: true,
  reviewedById: true,
  reviewedAt: true,
  createdAt: true,
} as const;

/**
 * [VI] Gắn lead vào một buổi học thử (G2B-04). Trùng (lead, buổi) thì DB báo lỗi unique.
 * [EN] Attaches a lead to a session as a trial (G2B-04). A duplicate (lead, session) raises a unique violation.
 * @req Q
 */
export async function insertTrial(
  db: LeadsDb,
  data: { leadId: string; sessionId: string; createdById: string },
): Promise<{ id: string }> {
  return db.trialLesson.create({ data, select: { id: true } });
}

/**
 * [VI] Một buổi học thử theo mã. / [EN] One trial by id.
 * @req Q
 */
export async function findTrial(db: LeadsDb, id: string): Promise<TrialRow | null> {
  return db.trialLesson.findUnique({ where: { id }, select: TRIAL_SELECT });
}

/**
 * [VI] Các buổi học thử của lead, mới gắn trước. / [EN] A lead's trials, newest first.
 * @req Q
 */
export async function trialsOfLead(db: LeadsDb, leadId: string, take: number): Promise<TrialRow[]> {
  return db.trialLesson.findMany({
    where: { leadId },
    select: TRIAL_SELECT,
    orderBy: { createdAt: "desc" },
    take,
  });
}

/**
 * [VI] Người học thử của một buổi: chỉ tên lead, không SĐT/email (G2B-04).
 * [EN] A session's trial guests: the lead's name only, never phone/email (G2B-04).
 * @req Q, 7
 */
export async function trialGuestsOf(
  db: LeadsDb,
  sessionId: string,
): Promise<(TrialRow & { fullName: string })[]> {
  const rows = await db.trialLesson.findMany({
    where: { sessionId },
    select: { ...TRIAL_SELECT, lead: { select: { fullName: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(({ lead, ...row }) => ({ ...row, fullName: lead.fullName }));
}

/**
 * [VI] Số buổi học thử đang hẹn của lead. / [EN] How many booked trials a lead has.
 * @req Q
 */
export async function countBookedTrials(db: LeadsDb, leadId: string): Promise<number> {
  return db.trialLesson.count({ where: { leadId, status: "BOOKED" } });
}

/**
 * [VI] Ghi nhận xét của GV (ghi đè lần trước). / [EN] Writes the teacher's review (overwrites the previous one).
 * @req Q
 */
export async function reviewTrialRow(
  db: LeadsDb,
  id: string,
  data: {
    status: "ATTENDED" | "ABSENT";
    comment: string | null;
    reviewedById: string;
    reviewedAt: Date;
  },
): Promise<void> {
  await db.trialLesson.update({ where: { id }, data });
}

/**
 * [VI] Bỏ buổi học thử chưa có nhận xét. Trả số dòng xóa (0 nếu đã có nhận xét).
 * [EN] Removes a trial that has no review yet. Returns rows deleted (0 once reviewed).
 * @req Q
 */
export async function deleteBookedTrial(db: LeadsDb, id: string): Promise<number> {
  return (await db.trialLesson.deleteMany({ where: { id, status: "BOOKED" } })).count;
}

// ───────────── G2B-05: đăng ký và danh sách chờ / enrolment and waiting list ─────────────

/**
 * [VI] Đánh dấu lead "Đã đăng ký" và gắn HV, chỉ khi lead chưa gắn HV và còn ở trạng thái cũ. Trả số dòng đổi.
 * [EN] Marks a lead enrolled and links the student, only while unlinked and still in the expected status.
 * @req Q
 */
export async function markLeadEnrolled(
  db: LeadsDb,
  id: string,
  input: { from: LeadStatusId; studentId: string; at: Date },
): Promise<number> {
  const result = await db.lead.updateMany({
    where: { id, status: input.from, studentId: null },
    data: {
      status: "ENROLLED",
      studentId: input.studentId,
      lostReason: null,
      lastContactAt: input.at,
    },
  });
  return result.count;
}

/** [VI] Một dòng danh sách chờ. / [EN] One waiting-list row. */
export interface WaitlistRow {
  id: string;
  classId: string;
  leadId: string | null;
  studentId: string | null;
  createdById: string;
  createdAt: Date;
  /** [VI] Họ tên lead (dòng của HV thì null). / [EN] The lead's name (null for student rows). */
  leadName: string | null;
}

const WAITLIST_SELECT = {
  id: true,
  classId: true,
  leadId: true,
  studentId: true,
  createdById: true,
  createdAt: true,
  lead: { select: { fullName: true } },
} as const;

type WaitlistRaw = {
  id: string;
  classId: string;
  leadId: string | null;
  studentId: string | null;
  createdById: string;
  createdAt: Date;
  lead: { fullName: string } | null;
};

const waitlistRow = ({ lead, ...row }: WaitlistRaw): WaitlistRow => ({
  ...row,
  leadName: lead?.fullName ?? null,
});

/**
 * [VI] Thêm một lead hoặc một HV vào danh sách chờ của lớp. Trùng thì DB báo lỗi unique.
 * [EN] Adds a lead or a student to a class's waiting list. A duplicate raises a unique violation.
 * @req Q
 */
export async function insertWaitlist(
  db: LeadsDb,
  data: { classId: string; leadId: string | null; studentId: string | null; createdById: string },
): Promise<{ id: string }> {
  return db.waitlistEntry.create({ data, select: { id: true } });
}

/**
 * [VI] Một dòng danh sách chờ theo mã. / [EN] One waiting-list row by id.
 * @req Q
 */
export async function findWaitlist(db: LeadsDb, id: string): Promise<WaitlistRow | null> {
  const row = await db.waitlistEntry.findUnique({ where: { id }, select: WAITLIST_SELECT });
  return row ? waitlistRow(row) : null;
}

/**
 * [VI] Danh sách chờ của một lớp, ai vào trước đứng trước. / [EN] A class's waiting list, first come first.
 * @req Q
 */
export async function waitlistOfClass(db: LeadsDb, classId: string): Promise<WaitlistRow[]> {
  const rows = await db.waitlistEntry.findMany({
    where: { classId },
    select: WAITLIST_SELECT,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map(waitlistRow);
}

/**
 * [VI] Các lớp lead đang chờ. / [EN] The classes a lead waits for.
 * @req Q
 */
export async function waitlistOfLead(db: LeadsDb, leadId: string): Promise<WaitlistRow[]> {
  const rows = await db.waitlistEntry.findMany({
    where: { leadId },
    select: WAITLIST_SELECT,
    orderBy: { createdAt: "asc" },
  });
  return rows.map(waitlistRow);
}

/**
 * [VI] Xóa một dòng danh sách chờ. Trả số dòng xóa. / [EN] Deletes one waiting-list row. Returns rows deleted.
 * @req Q
 */
export async function deleteWaitlist(db: LeadsDb, id: string): Promise<number> {
  return (await db.waitlistEntry.deleteMany({ where: { id } })).count;
}

/**
 * [VI] Bỏ HV khỏi danh sách chờ của lớp (sau khi đã xếp vào lớp). / [EN] Drops a student from a class's waiting list.
 * @req Q
 */
export async function deleteStudentWaitlist(
  db: LeadsDb,
  classId: string,
  studentId: string,
): Promise<number> {
  return (await db.waitlistEntry.deleteMany({ where: { classId, studentId } })).count;
}

/**
 * [VI] Lead vừa thành HV: các dòng chờ của lead chuyển sang HV (lớp đã có dòng của HV thì bỏ dòng của lead).
 * [EN] A lead just became a student: its waiting rows move to the student (dropped where the student already waits).
 * @req Q
 */
export async function moveLeadWaitlist(
  db: LeadsDb,
  leadId: string,
  studentId: string,
): Promise<void> {
  const rows = await db.waitlistEntry.findMany({
    where: { leadId },
    select: { id: true, classId: true },
  });
  for (const row of rows) {
    const taken = await db.waitlistEntry.count({ where: { classId: row.classId, studentId } });
    if (taken > 0) await db.waitlistEntry.delete({ where: { id: row.id } });
    else
      await db.waitlistEntry.update({ where: { id: row.id }, data: { leadId: null, studentId } });
  }
}

/**
 * [VI] G2B-06: đếm lead theo nguồn, trạng thái, lý do, người phụ trách, tạo từ mốc `since` (null = tất cả), có thể chỉ
 *      của một người phụ trách.
 * [EN] G2B-06: lead counts by source, status, reason and assignee, created since `since` (null = all time), optionally
 *      for one assignee.
 * @req Q, 7
 */
export async function reportCounts(
  db: LeadsDb,
  since: Date | null,
  assigneeId?: string,
): Promise<
  {
    source: LeadSourceId;
    status: LeadStatusId;
    lostReason: LeadLostReasonId | null;
    assigneeId: string | null;
    count: number;
  }[]
> {
  const rows = await db.lead.groupBy({
    by: ["source", "status", "lostReason", "assigneeId"],
    where: {
      ...(since ? { createdAt: { gte: since } } : {}),
      ...(assigneeId ? { assigneeId } : {}),
    },
    _count: { _all: true },
  });
  return rows.map((row) => ({
    source: row.source,
    status: row.status,
    lostReason: row.lostReason,
    assigneeId: row.assigneeId,
    count: row._count._all,
  }));
}
