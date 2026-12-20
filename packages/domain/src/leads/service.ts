/**
 * [VI] Dịch vụ tuyển sinh (mục Q, G2B-01), chỉ Chủ TT và Giáo vụ (`lead.manage`):
 *      - Danh sách lead có lọc trạng thái, "của tôi", tìm tên/SĐT/email/mã; chi tiết lead kèm hạn xóa.
 *      - Thêm, sửa hồ sơ (bắt buộc ghi nhận đồng ý lưu dữ liệu: lúc nào, cách nào); trùng SĐT/email thì báo trước, người
 *        dùng bấm "Vẫn lưu" mới lưu. Giao cho người khác thì báo người đó trong tài khoản.
 *      - Đổi trạng thái (ghi lần liên hệ cuối). "Đăng ký" chỉ đặt qua chuyển thành HV (G2B-05).
 *      - Tác vụ hằng ngày xóa lead chưa đăng ký quá 12 tháng kể từ lần liên hệ cuối (mục 8.1), audit số lượng.
 *      - Cổng cho module imports (mẫu Excel "Lead đang tư vấn", G2-22): thêm, cập nhật, trả lại, xóa khi hủy lô.
 *      Audit không chứa họ tên, SĐT, email hay ghi chú.
 * [EN] Enrolment service (section Q, G2B-01), owners and staff only (`lead.manage`):
 *      - The lead list with status, "mine" and name/phone/email/code search; lead detail with its purge date.
 *      - Create and edit (data-keeping consent is required: when and how); a duplicate phone/email warns first and
 *        saving needs "Save anyway". Assigning to someone else notifies them in-app.
 *      - Status changes (recording the last contact). "Enrolled" only comes from converting (G2B-05).
 *      - A daily job deletes non-enrolled leads 12 months after the last contact (section 8.1) and audits the count.
 *      - A port for the imports module ("Leads in progress" Excel template, G2-22): insert, update, restore, delete
 *        on undo.
 *      Audits never hold names, phones, emails or notes.
 * @req Q, 8.1, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { accountsWithRole, toActor, userDisplayNames, type SessionView } from "../accounts";
import type { DbClient, Transact, TxClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { notify } from "../notifications";
import * as repo from "./repo";
import {
  LEAD_LIMITS,
  LEAD_STATUSES,
  leadCode,
  parseLeadInput,
  purgeDate,
  retentionCutoff,
  statusMove,
  type LeadConsentMethodId,
  type LeadData,
  type LeadFieldIssue,
  type LeadInput,
  type LeadLostReasonId,
  type LeadNeedId,
  type LeadSourceId,
  type LeadStatusId,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface LeadsDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/** [VI] Trang chi tiết lead. / [EN] The lead detail page. */
const LEAD_PAGE = "/quan-tri/tuyen-sinh";

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "lead.manage").allowed;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** [VI] Một dòng danh sách. / [EN] One list row. */
export interface LeadListRow {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  source: LeadSourceId;
  need: LeadNeedId;
  status: LeadStatusId;
  assigneeName: string | null;
  lastContactAt: Date;
}

/** [VI] Trang danh sách lead. / [EN] The lead list page. */
export interface LeadListView {
  rows: LeadListRow[];
  total: number;
  page: number;
  pageSize: number;
  /** [VI] Số lead theo trạng thái (theo phạm vi "của tôi" nếu bật). / [EN] Counts per status (within "mine" if on). */
  counts: Record<LeadStatusId, number>;
}

/** [VI] Thất bại chung. / [EN] Common failures. */
export type LeadFailure = { ok: false; reason: "forbidden" | "not_found" };

/**
 * [VI] Danh sách lead 30 dòng/trang, liên hệ gần nhất trước. `mine` chỉ lấy lead mình phụ trách.
 * [EN] The lead list, 30 a page, most recently contacted first. `mine` keeps only the caller's leads.
 * @req Q, 7
 */
export async function leadList(
  deps: LeadsDeps,
  session: SessionView,
  query: { status?: string; mine?: boolean; q?: string; page?: number },
): Promise<{ ok: true; view: LeadListView } | LeadFailure> {
  if (!mayManage(session, deps.now())) return { ok: false, reason: "forbidden" };
  const status = (LEAD_STATUSES as readonly string[]).includes(query.status ?? "")
    ? (query.status as LeadStatusId)
    : undefined;
  const assigneeId = query.mine ? session.user.id : undefined;
  const page = Math.max(1, Math.floor(query.page ?? 1));
  const pageSize = LEAD_LIMITS.pageSize;
  const [list, grouped] = await Promise.all([
    repo.listLeads(
      deps.db,
      { status, assigneeId, q: query.q?.slice(0, 80) },
      (page - 1) * pageSize,
      pageSize,
    ),
    repo.countByStatus(deps.db, assigneeId),
  ]);
  const names = await userDisplayNames(
    deps.db,
    list.rows.map((row) => row.assigneeId),
  );
  const counts = Object.fromEntries(LEAD_STATUSES.map((id) => [id, 0])) as Record<
    LeadStatusId,
    number
  >;
  for (const row of grouped) counts[row.status] = row.count;
  return {
    ok: true,
    view: {
      rows: list.rows.map((row) => ({
        id: row.id,
        code: leadCode(row.number),
        fullName: row.fullName,
        phone: row.phone,
        email: row.email,
        source: row.source,
        need: row.need,
        status: row.status,
        assigneeName: row.assigneeId ? (names.get(row.assigneeId) ?? null) : null,
        lastContactAt: row.lastContactAt,
      })),
      total: list.total,
      page,
      pageSize,
      counts,
    },
  };
}

/** [VI] Chi tiết một lead. / [EN] One lead in full. */
export interface LeadDetailView {
  id: string;
  code: string;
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
  assigneeName: string | null;
  consentAt: Date;
  consentMethod: LeadConsentMethodId;
  lastContactAt: Date;
  /** [VI] Ngày sẽ bị xóa nếu không liên hệ thêm. / [EN] Deletion date without further contact. */
  purgeOn: Date | null;
  studentId: string | null;
  createdByName: string;
  createdAt: Date;
  /** [VI] Sửa được không (lead đã đăng ký thì không). / [EN] Editable (not once enrolled). */
  editable: boolean;
}

/**
 * [VI] Chi tiết lead. Người không có quyền và id sai đều nhận "not_found".
 * [EN] Lead detail. Callers without permission and bad ids both get "not_found".
 * @req Q, 7
 */
export async function leadDetail(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
): Promise<{ ok: true; lead: LeadDetailView } | LeadFailure> {
  if (!mayManage(session, deps.now()) || !UUID_RE.test(leadId)) {
    return { ok: false, reason: "not_found" };
  }
  const row = await repo.findLead(deps.db, leadId);
  if (!row) return { ok: false, reason: "not_found" };
  const names = await userDisplayNames(deps.db, [row.assigneeId, row.createdById]);
  // [VI] SĐT/email chỉ cho người có `lead.viewContact` (G2B-04); GV dạy học thử không đi qua hàm này.
  // [EN] Phone/email only for `lead.viewContact` holders (G2B-04); trial teachers never reach this function.
  const contact = can(toActor(session, deps.now()), "lead.viewContact").allowed;
  return {
    ok: true,
    lead: {
      id: row.id,
      code: leadCode(row.number),
      fullName: row.fullName,
      phone: contact ? row.phone : null,
      email: contact ? row.email : null,
      birthYear: row.birthYear,
      source: row.source,
      need: row.need,
      preferredTime: row.preferredTime,
      note: row.note,
      status: row.status,
      lostReason: row.lostReason,
      assigneeId: row.assigneeId,
      assigneeName: row.assigneeId ? (names.get(row.assigneeId) ?? null) : null,
      consentAt: row.consentAt,
      consentMethod: row.consentMethod,
      lastContactAt: row.lastContactAt,
      purgeOn: purgeDate(row.status, row.lastContactAt),
      studentId: row.studentId,
      createdByName: names.get(row.createdById) ?? "",
      createdAt: row.createdAt,
      editable: row.status !== "ENROLLED",
    },
  };
}

/** [VI] Một người phụ trách có thể chọn. / [EN] One selectable assignee. */
export interface AssigneeOption {
  id: string;
  name: string;
}

/**
 * [VI] Người phụ trách có thể chọn: Chủ TT và Giáo vụ còn hoạt động; null nếu không có quyền.
 * [EN] Selectable assignees: active owners and staff; null without permission.
 * @req Q
 */
export async function leadAssignees(
  deps: LeadsDeps,
  session: SessionView,
): Promise<AssigneeOption[] | null> {
  if (!mayManage(session, deps.now())) return null;
  return assigneeOptions(deps.db);
}

/**
 * [VI] Chủ TT và Giáo vụ còn hoạt động, xếp theo tên (dùng chung cho lịch hẹn G2B-02; không xuất qua index).
 * [EN] Active owners and staff sorted by name (shared with G2B-02 appointments; not exported from the index).
 * @req Q
 */
export async function assigneeOptions(db: DbClient | TxClient): Promise<AssigneeOption[]> {
  const [owners, staff] = await Promise.all([
    accountsWithRole(db, "OWNER", []),
    accountsWithRole(db, "STAFF", []),
  ]);
  const seen = new Map<string, string>();
  for (const account of [...staff, ...owners]) seen.set(account.id, account.displayName);
  return [...seen.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

/** [VI] Kết quả lưu. / [EN] Save outcome. */
export type SaveLeadResult =
  | { ok: true; leadId: string }
  | { ok: false; reason: "forbidden" | "not_found" | "locked" }
  | { ok: false; reason: "invalid"; errors: Partial<Record<keyof LeadInput, LeadFieldIssue>> }
  | { ok: false; reason: "duplicate"; duplicate: { id: string; code: string; fullName: string } };

async function checkAssignee(db: DbClient, data: LeadData): Promise<boolean> {
  if (!data.assigneeId) return true;
  return (await assigneeOptions(db)).some((option) => option.id === data.assigneeId);
}

async function noticeAssignee(
  db: DbClient | TxClient,
  session: SessionView,
  lead: { id: string; number: number },
  assigneeId: string | null,
): Promise<void> {
  if (!assigneeId || assigneeId === session.user.id) return;
  await notify(db, {
    userIds: [assigneeId],
    kind: "GENERAL",
    title: "Bạn được giao một lead mới",
    body: `Lead ${leadCode(lead.number)} cần bạn tư vấn. Mở để xem nhu cầu và khung giờ mong muốn.`,
    href: `${LEAD_PAGE}/${lead.id}`,
    dedupeKey: `lead:${lead.id}:${assigneeId}`,
  });
}

/**
 * [VI] Thêm lead. Đồng ý lưu dữ liệu ghi lúc lưu (`consentAt`). Trùng SĐT/email với lead khác thì trả "duplicate" trừ
 *      khi `allowDuplicate`. Audit `lead.created` (nguồn, nhu cầu, có giao người không).
 * [EN] Creates a lead. Consent is stamped at save time (`consentAt`). A phone/email shared with another lead returns
 *      "duplicate" unless `allowDuplicate`. Audits `lead.created` (source, goal, assigned or not).
 * @req Q, 8.1
 */
export async function createLead(
  deps: LeadsDeps,
  session: SessionView,
  input: LeadInput & { allowDuplicate?: boolean },
): Promise<SaveLeadResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const parsed = parseLeadInput(input, vnToday(now));
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const data = parsed.value;
  if (!(await checkAssignee(deps.db, data))) {
    return { ok: false, reason: "invalid", errors: { assigneeId: "invalid" } };
  }
  if (!input.allowDuplicate) {
    const twin = await repo.findLeadByContact(deps.db, data);
    if (twin) {
      return {
        ok: false,
        reason: "duplicate",
        duplicate: { id: twin.id, code: leadCode(twin.number), fullName: twin.fullName },
      };
    }
  }
  const created = await deps.transact(async (tx) => {
    const lead = await repo.insertLead(tx, {
      ...data,
      consentAt: now,
      lastContactAt: now,
      createdById: session.user.id,
    });
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.created",
      resource: { type: "Lead", id: lead.id },
      metadata: { source: data.source, need: data.need, assigned: data.assigneeId !== null },
    });
    await noticeAssignee(tx, session, lead, data.assigneeId);
    return lead;
  });
  return { ok: true, leadId: created.id };
}

/**
 * [VI] Sửa hồ sơ lead (không sửa được lead đã đăng ký). Đổi người phụ trách thì báo người mới.
 *      Audit `lead.updated` với danh sách tên trường đã đổi.
 * [EN] Edits a lead (enrolled leads are locked). A new assignee is notified. Audits `lead.updated` with the changed
 *      field names.
 * @req Q
 */
export async function updateLead(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
  input: LeadInput & { allowDuplicate?: boolean },
): Promise<SaveLeadResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const row = UUID_RE.test(leadId) ? await repo.findLead(deps.db, leadId) : null;
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status === "ENROLLED") return { ok: false, reason: "locked" };
  const parsed = parseLeadInput(input, vnToday(now));
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const data = parsed.value;
  if (data.assigneeId !== row.assigneeId && !(await checkAssignee(deps.db, data))) {
    return { ok: false, reason: "invalid", errors: { assigneeId: "invalid" } };
  }
  const contactChanged = data.phone !== row.phone || data.email !== row.email;
  if (contactChanged && !input.allowDuplicate) {
    const twin = await repo.findLeadByContact(deps.db, data, row.id);
    if (twin) {
      return {
        ok: false,
        reason: "duplicate",
        duplicate: { id: twin.id, code: leadCode(twin.number), fullName: twin.fullName },
      };
    }
  }
  const changed = (Object.keys(data) as (keyof LeadData)[]).filter((key) => data[key] !== row[key]);
  if (changed.length === 0) return { ok: true, leadId: row.id };
  const saved = await deps.transact(async (tx) => {
    if ((await repo.updateLeadFields(tx, row.id, data)) === 0) return false;
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.updated",
      resource: { type: "Lead", id: row.id },
      metadata: { fields: changed.join(",") },
    });
    if (data.assigneeId !== row.assigneeId) {
      await noticeAssignee(tx, session, row, data.assigneeId);
    }
    return true;
  });
  return saved ? { ok: true, leadId: row.id } : { ok: false, reason: "locked" };
}

/** [VI] Kết quả đổi trạng thái. / [EN] Status change outcome. */
export type LeadStatusResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "forbidden"
        | "not_found"
        | "locked"
        | "manual_enroll"
        | "reason_required"
        | "invalid"
        | "conflict";
    };

/**
 * [VI] Đổi trạng thái lead, ghi lần liên hệ cuối (lùi hạn xóa 12 tháng). Ghi lại cùng trạng thái (trừ "Không đăng ký")
 *      chỉ cập nhật lần liên hệ cuối: dùng cho nút "Vừa liên hệ". Audit `lead.statusChanged`.
 * [EN] Changes a lead's status and records the last contact (pushing the 12-month purge back). Saving the same status
 *      (other than "lost") only refreshes the last contact: the "Just contacted" button. Audits `lead.statusChanged`.
 * @req Q, 8.1
 */
export async function changeLeadStatus(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
  input: { status: string; lostReason?: string | null },
): Promise<LeadStatusResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const row = UUID_RE.test(leadId) ? await repo.findLead(deps.db, leadId) : null;
  if (!row) return { ok: false, reason: "not_found" };
  const lostReason = input.lostReason?.trim() || null;
  const move = statusMove(row.status, input.status, lostReason);
  if (move !== "ok" && move !== "same") return { ok: false, reason: move };
  const to = input.status as LeadStatusId;
  const reason = to === "LOST" ? (lostReason as LeadLostReasonId) : null;
  const saved = await deps.transact(async (tx) => {
    const count = await repo.setLeadStatus(tx, row.id, {
      from: row.status,
      to,
      lostReason: reason,
      at: now,
    });
    if (count === 0) return false;
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.statusChanged",
      resource: { type: "Lead", id: row.id },
      metadata: { from: row.status, to, ...(reason ? { lostReason: reason } : {}) },
    });
    return true;
  });
  return saved ? { ok: true } : { ok: false, reason: "conflict" };
}

/** [VI] Số liệu một lượt dọn. / [EN] Figures of one sweep. */
export interface LeadSweepResult {
  deleted: number;
}

/**
 * [VI] Tác vụ hằng ngày: xóa lead chưa đăng ký có lần liên hệ cuối quá 12 tháng (mục 8.1). Audit hệ thống
 *      `lead.purged` với số lượng (không ghi danh tính).
 * [EN] Daily job: deletes non-enrolled leads whose last contact is over 12 months old (section 8.1). Audits a system
 *      `lead.purged` with the count (no identities).
 * @req 8.1, Q
 */
export async function sweepLeads(deps: LeadsDeps): Promise<LeadSweepResult> {
  const now = deps.now();
  const cutoff = retentionCutoff(now);
  return deps.transact(async (tx) => {
    const deleted = await repo.deleteStaleLeads(tx, cutoff);
    if (deleted > 0) {
      await recordAudit(tx, {
        actor: { kind: "system", job: "leads.sweep" },
        action: "lead.purged",
        resource: { type: "Lead" },
        metadata: { count: deleted },
      });
    }
    return { deleted };
  });
}

/**
 * [VI] Số lead "Mới" mình phụ trách, cho thẻ việc trang chủ (0 nếu không có quyền).
 * [EN] New leads assigned to the caller, for the home task card (0 without permission).
 * @req Q, 10
 */
export async function myNewLeadCount(deps: LeadsDeps, session: SessionView): Promise<number> {
  if (!mayManage(session, deps.now())) return 0;
  const rows = await repo.countByStatus(deps.db, session.user.id);
  return rows.find((row) => row.status === "NEW")?.count ?? 0;
}

// ───────────── Cổng cho imports (G2-22) / Port for imports (G2-22) ─────────────

/** [VI] Giá trị cũ để hủy lô. / [EN] Old values for undo. */
export type LeadFieldsSnapshot = repo.LeadFields;

/**
 * [VI] Lead cùng SĐT/email (cho lô nhập). / [EN] A lead sharing the phone/email (for imports).
 * @req I.2, Q
 */
export async function findLeadForImport(
  tx: TxClient,
  contact: { phone: string | null; email: string | null },
): Promise<{ id: string; status: LeadStatusId } | null> {
  return repo.findLeadByContact(tx, contact);
}

/**
 * [VI] Người phụ trách hợp lệ cho lô nhập (đối chiếu theo id). / [EN] Valid assignees for imports (by id).
 * @req I.2, Q
 */
export async function importAssignees(tx: TxClient): Promise<AssigneeOption[]> {
  return assigneeOptions(tx);
}

/**
 * [VI] Thêm lead từ lô nhập (module imports đã kiểm quyền `import.manage`). Đồng ý lưu dữ liệu ghi theo cột của file.
 * [EN] Inserts a lead from an import batch (imports already checked `import.manage`). Consent comes from the file.
 * @req I.2, Q
 */
export async function insertImportedLead(
  tx: TxClient,
  session: SessionView,
  input: { data: LeadData; batchId: string; now: Date },
): Promise<string> {
  const lead = await repo.insertLead(tx, {
    ...input.data,
    consentAt: input.now,
    lastContactAt: input.now,
    createdById: session.user.id,
  });
  await recordAudit(tx, {
    actor: actorOf(session),
    action: "lead.created",
    resource: { type: "Lead", id: lead.id },
    metadata: { source: input.data.source, need: input.data.need, batchId: input.batchId },
  });
  return lead.id;
}

/**
 * [VI] Cập nhật lead từ lô nhập, trả giá trị cũ để hủy lô; null nếu lead đã đăng ký hoặc không còn.
 * [EN] Updates a lead from an import batch, returning the old values for undo; null when enrolled or gone.
 * @req I.2, Q
 */
export async function updateImportedLead(
  tx: TxClient,
  session: SessionView,
  input: { leadId: string; data: LeadData; batchId: string },
): Promise<LeadFieldsSnapshot | null> {
  const row = await repo.findLead(tx, input.leadId);
  if (!row || row.status === "ENROLLED") return null;
  const before: LeadFieldsSnapshot = {
    fullName: row.fullName,
    phone: row.phone,
    email: row.email,
    birthYear: row.birthYear,
    source: row.source,
    need: row.need,
    preferredTime: row.preferredTime,
    note: row.note,
    assigneeId: row.assigneeId,
    consentMethod: row.consentMethod,
  };
  if ((await repo.updateLeadFields(tx, row.id, input.data)) === 0) return null;
  await recordAudit(tx, {
    actor: actorOf(session),
    action: "lead.updated",
    resource: { type: "Lead", id: row.id },
    metadata: { batchId: input.batchId },
  });
  return before;
}

/**
 * [VI] Trả lại giá trị cũ khi hủy lô; false nếu lead đã đăng ký. / [EN] Restores old values on undo; false once enrolled.
 * @req I.2
 */
export async function restoreImportedLead(
  tx: TxClient,
  leadId: string,
  before: LeadFieldsSnapshot,
): Promise<boolean> {
  return (await repo.updateLeadFields(tx, leadId, before)) > 0;
}

/**
 * [VI] Xóa lead đã nhập khi hủy lô. Lead đã được tư vấn tiếp (không còn "Mới") hoặc đã đăng ký thì "in_use".
 * [EN] Deletes an imported lead on undo. Leads already worked on (no longer "new") or enrolled are "in_use".
 * @req I.2
 */
export async function deleteImportedLead(
  tx: TxClient,
  leadId: string,
): Promise<"deleted" | "gone" | "in_use"> {
  const row = await repo.findLead(tx, leadId);
  if (!row) return "gone";
  return (await repo.deleteNewLead(tx, leadId)) > 0 ? "deleted" : "in_use";
}
