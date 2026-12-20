/**
 * [VI] Truy cập DB của module leads (mục Q, G2B-01): chỉ bảng Lead. Chỉ service của module gọi file này.
 * [EN] DB access of the leads module (section Q, G2B-01): the Lead table only. Only the module's services call it.
 * @req Q, 8.1
 */
import type { ModuleDb } from "../kernel/runtime";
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
