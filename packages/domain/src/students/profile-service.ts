/**
 * [VI] Use case hồ sơ HV (3B, 3M, G2-01). Ba cách nhìn theo vai trò:
 *      - Chủ TT, Giáo vụ (`student.manage`): danh sách, hồ sơ, lịch sử trạng thái và lớp, sửa hồ sơ, đổi trạng thái.
 *        Liên lạc (SĐT, email, địa chỉ, phụ huynh) không nằm trong hồ sơ: phải bấm "Xem liên lạc" hoặc mở trang sửa,
 *        và mỗi lần như vậy ghi audit `student.contactViewed` (3M).
 *      - GV (`student.viewMinimal` + đang dạy HV): chỉ họ tên, trình độ, trạng thái. Kiểu trả về không có ô liên lạc.
 *      - HV: hồ sơ của chính mình.
 *      Nghỉ học hoặc hoàn thành thì vô hiệu tài khoản và đăng xuất HV ngay; học lại thì mở lại (mục 5).
 * [EN] Student profile use cases (3B, 3M, G2-01). Three role-based views:
 *      - Owner, staff (`student.manage`): list, profile, status and class history, edit, status change. Contacts
 *        (phone, email, address, guardians) are not part of the profile: the user must press "Show contacts" or open
 *        the edit page, and each time an audit entry `student.contactViewed` is written (3M).
 *      - Teacher (`student.viewMinimal` + teaches the student): name, level and status only. The return type has no
 *        contact field.
 *      - Student: their own profile.
 *      Dropping out or completing deactivates the account and signs the student out at once; coming back reopens it
 *      (section 5).
 * @req 3B, 3M, 5, 7
 * @see ADR-0002
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toSearchText, type Role } from "@ttt/shared";
import { z } from "zod";
import {
  accountSummaries,
  deactivateMemberAccount,
  reactivateMemberAccount,
  renameAccount,
  toActor,
  type SessionView,
} from "../accounts";
import { NO_CLASS_DIRECTORY, type ClassHistoryEntry } from "./class-directory";
import {
  canChangeStatus,
  CHINESE_LEVELS,
  isEndedStatus,
  MAX_STATUS_REASON,
  parseStudentProfile,
  STUDENT_STATUSES,
  STUDENTS_PAGE_SIZE,
  statusNeedsReason,
  type ChineseLevelId,
  type FieldIssue,
  type GuardianEditInput,
  type StudentProfileInput,
  type StudentStatusId,
} from "./profile-rules";
import type { TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import { ADULT_AGE, ageOn, maskPhone, vnToday } from "./rules";
import type { StudentsDeps } from "./service";

/** [VI] Một dòng danh sách HV (không có liên lạc). / [EN] One student list row (no contacts). */
export interface StudentRow {
  id: string;
  code: string;
  fullName: string;
  age: number;
  level: ChineseLevelId | null;
  status: StudentStatusId;
  statusChangedAt: Date;
  account: { username: string; status: string } | null;
}

/** [VI] Kết quả danh sách. / [EN] List outcome. */
export type StudentListResult =
  | {
      ok: true;
      rows: StudentRow[];
      total: number;
      page: number;
      pageCount: number;
      countByStatus: Record<StudentStatusId, number>;
    }
  | { ok: false; reason: "forbidden" };

/** [VI] Một lần đổi trạng thái. / [EN] One status change. */
export interface StatusChangeView {
  id: string;
  from: StudentStatusId | null;
  to: StudentStatusId;
  reason: string | null;
  changedBy: string | null;
  changedAt: Date;
}

/** [VI] Hồ sơ cho admin, không có liên lạc. / [EN] Admin profile, without contacts. */
export interface StudentProfileView {
  id: string;
  code: string;
  fullName: string;
  dateOfBirth: Date;
  age: number;
  minor: boolean;
  level: ChineseLevelId | null;
  note: string | null;
  status: StudentStatusId;
  statusChangedAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  account: { id: string; username: string; status: string } | null;
  guardianCount: number;
  consentInForce: boolean;
  statusHistory: StatusChangeView[];
  classHistory: ClassHistoryEntry[];
  nextStatuses: StudentStatusId[];
}

/** [VI] Liên lạc của HV (chỉ trả sau khi ghi audit). / [EN] A student's contacts (returned only after auditing). */
export interface StudentContactView {
  phone: string | null;
  email: string | null;
  address: string | null;
  guardians: { id: string; fullName: string; relationship: string; phone: string }[];
}

/**
 * [VI] Hồ sơ tối thiểu cho GV. Cố ý không có SĐT, email, địa chỉ, phụ huynh (3B).
 * [EN] The minimal profile for teachers. Deliberately has no phone, email, address or guardians (3B).
 */
export interface StudentMinimalView {
  id: string;
  fullName: string;
  level: ChineseLevelId | null;
  status: StudentStatusId;
}

/** [VI] Hồ sơ của chính HV. / [EN] The student's own profile. */
export interface MyStudentProfileView extends StudentMinimalView, StudentContactView {
  code: string;
  dateOfBirth: Date;
}

/** [VI] Dữ liệu cho trang sửa (đã ghi audit vì có liên lạc). / [EN] Edit page data (audited, it holds contacts). */
export interface StudentEditView {
  profile: StudentProfileView;
  contact: StudentContactView;
}

type Forbidden = { ok: false; reason: "forbidden" };
type NotFound = { ok: false; reason: "not_found" };

/** [VI] Kết quả lưu hồ sơ. / [EN] Profile save outcome. */
export type UpdateStudentResult =
  | { ok: true; changedFields: string[] }
  | Forbidden
  | NotFound
  | { ok: false; reason: "invalid"; errors: Record<string, FieldIssue> }
  | { ok: false; reason: "guardian_required" | "guardian_has_consent" };

/** [VI] Kết quả đổi trạng thái. / [EN] Status change outcome. */
export type ChangeStatusResult =
  | { ok: true; accountChange: "deactivated" | "reactivated" | "none" }
  | Forbidden
  | NotFound
  | { ok: false; reason: "invalid_status" | "not_allowed" | "reason_required" | "reason_too_long" }
  | { ok: false; reason: "conflict" };

/** [VI] Một kết quả tìm nhanh. / [EN] One quick search hit. */
export interface StudentSearchHit {
  id: string;
  code: string;
  fullName: string;
  status: StudentStatusId;
}

const StudentId = z.uuid();

function roleOf(session: SessionView): Role {
  const role = session.user.roles[0];
  if (!role) throw new Error("[students] phiên không có vai trò / session without a role");
  return role;
}

function mayManage(deps: StudentsDeps, session: SessionView): boolean {
  return can(toActor(session, deps.now()), "student.manage").allowed;
}

function classesOf(deps: StudentsDeps) {
  return deps.classes ?? NO_CLASS_DIRECTORY;
}

/**
 * [VI] Danh sách HV cho admin: tìm không dấu theo họ tên hoặc mã HV, lọc trạng thái và trình độ, 25 HV mỗi trang.
 * [EN] Student list for admins: accent-free search by name or code, status and level filters, 25 per page.
 * @req 3B, 10
 */
export async function listStudents(
  deps: StudentsDeps,
  session: SessionView,
  query: { search?: string; status?: string; level?: string; page?: number },
): Promise<StudentListResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  const status = (STUDENT_STATUSES as readonly string[]).includes(query.status ?? "")
    ? (query.status as StudentStatusId)
    : undefined;
  const level = (CHINESE_LEVELS as readonly string[]).includes(query.level ?? "")
    ? (query.level as ChineseLevelId)
    : undefined;
  const page = Math.max(1, Math.floor(Number.isFinite(query.page) ? (query.page ?? 1) : 1));
  const search = toSearchText(query.search?.slice(0, 64) ?? "");
  const [{ rows, total }, counts] = await Promise.all([
    repo.listStudents(deps.db, {
      search: search || undefined,
      status,
      level,
      skip: (page - 1) * STUDENTS_PAGE_SIZE,
      take: STUDENTS_PAGE_SIZE,
    }),
    repo.countStudentsByStatus(deps.db),
  ]);
  const accounts = await accountSummaries(
    deps.db,
    rows.flatMap((row) => (row.userId ? [row.userId] : [])),
  );
  const today = vnToday(deps.now());
  const countByStatus = Object.fromEntries(STUDENT_STATUSES.map((id) => [id, 0])) as Record<
    StudentStatusId,
    number
  >;
  for (const group of counts) countByStatus[group.status] = group._count._all;
  return {
    ok: true,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / STUDENTS_PAGE_SIZE)),
    countByStatus,
    rows: rows.map((row) => {
      const account = row.userId ? accounts.get(row.userId) : undefined;
      return {
        id: row.id,
        code: row.code,
        fullName: row.fullName,
        age: ageOn(row.dateOfBirth, today),
        level: row.level,
        status: row.status,
        statusChangedAt: row.statusChangedAt,
        account: account ? { username: account.username, status: account.status } : null,
      };
    }),
  };
}

/**
 * [VI] Tìm nhanh HV cho ô `Ctrl+K` (tối đa 6, không có liên lạc). / [EN] Quick student search for `Ctrl+K` (at most 6,
 *      no contacts).
 * @req 3B, 10
 */
export async function searchStudents(
  deps: StudentsDeps,
  session: SessionView,
  text: string,
): Promise<StudentSearchHit[]> {
  if (!mayManage(deps, session)) return [];
  const search = toSearchText(text.slice(0, 64));
  if (search.length < 2) return [];
  const { rows } = await repo.listStudents(deps.db, { search, skip: 0, take: 6 });
  return rows.map(({ id, code, fullName, status }) => ({ id, code, fullName, status }));
}

async function loadProfile(
  deps: StudentsDeps,
  studentId: string,
): Promise<StudentProfileView | null> {
  if (!StudentId.safeParse(studentId).success) return null;
  const row = await repo.findStudentProfile(deps.db, studentId);
  if (!row) return null;
  const userIds = [
    ...(row.userId ? [row.userId] : []),
    ...row.statusChanges.flatMap((change) => (change.changedById ? [change.changedById] : [])),
  ];
  const [accounts, classHistory] = await Promise.all([
    accountSummaries(deps.db, [...new Set(userIds)]),
    classesOf(deps).historyOf(row.id),
  ]);
  const account = row.userId ? accounts.get(row.userId) : undefined;
  const today = vnToday(deps.now());
  const age = ageOn(row.dateOfBirth, today);
  return {
    id: row.id,
    code: row.code,
    fullName: row.fullName,
    dateOfBirth: row.dateOfBirth,
    age,
    minor: age < ADULT_AGE,
    level: row.level,
    note: row.note,
    status: row.status,
    statusChangedAt: row.statusChangedAt,
    endedAt: row.endedAt,
    createdAt: row.createdAt,
    account: account
      ? { id: account.id, username: account.username, status: account.status }
      : null,
    guardianCount: row._count.guardians,
    consentInForce: row._count.consents > 0,
    statusHistory: row.statusChanges.map((change) => ({
      id: change.id,
      from: change.fromStatus,
      to: change.toStatus,
      reason: change.reason,
      changedBy: change.changedById
        ? (accounts.get(change.changedById)?.displayName ?? null)
        : null,
      changedAt: change.changedAt,
    })),
    classHistory,
    nextStatuses: STUDENT_STATUSES.filter((to) => canChangeStatus(row.status, to)),
  };
}

/**
 * [VI] Hồ sơ HV cho admin, không kèm liên lạc (mở trang không ghi audit; xem liên lạc mới ghi).
 * [EN] The admin profile without contacts (opening the page is not audited; viewing contacts is).
 * @req 3B, 3M
 */
export async function studentProfile(
  deps: StudentsDeps,
  session: SessionView,
  studentId: string,
): Promise<{ ok: true; profile: StudentProfileView } | Forbidden | NotFound> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  const profile = await loadProfile(deps, studentId);
  return profile ? { ok: true, profile } : { ok: false, reason: "not_found" };
}

async function readContact(
  deps: StudentsDeps,
  session: SessionView,
  studentId: string,
  purpose: "view" | "edit",
  ipAddress?: string,
): Promise<StudentContactView | null> {
  const row = await repo.findStudentContact(deps.db, studentId);
  if (!row) return null;
  // [VI] Ghi audit trước khi trả dữ liệu: audit lỗi thì không lộ liên lạc. / [EN] Audit before returning: if the audit
  //      write fails, no contact leaks.
  await recordAudit(deps.db, {
    actor: { kind: "user", userId: session.user.id, role: roleOf(session) },
    action: "student.contactViewed",
    resource: { type: "Student", id: row.id },
    ip: ipAddress,
    metadata: { purpose, guardianCount: row.guardians.length },
  });
  return { phone: row.phone, email: row.email, address: row.address, guardians: row.guardians };
}

/**
 * [VI] Xem liên lạc của HV (SĐT, email, địa chỉ, phụ huynh). Chỉ Chủ TT và Giáo vụ, mỗi lần ghi audit (3B, 3M).
 * [EN] Shows a student's contacts (phone, email, address, guardians). Owner and staff only, audited every time (3B, 3M).
 * @req 3B, 3M
 */
export async function revealStudentContact(
  deps: StudentsDeps,
  session: SessionView,
  studentId: string,
  ipAddress?: string,
): Promise<{ ok: true; contact: StudentContactView } | Forbidden | NotFound> {
  // [VI] Ở đây chỉ admin (HV xem của mình qua `myStudentProfile`). / [EN] Admins only here (students use `myStudentProfile`).
  const decision = can(toActor(session, deps.now()), "student.viewFull");
  if (!decision.allowed || !mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!StudentId.safeParse(studentId).success) return { ok: false, reason: "not_found" };
  const contact = await readContact(deps, session, studentId, "view", ipAddress);
  return contact ? { ok: true, contact } : { ok: false, reason: "not_found" };
}

/**
 * [VI] Dữ liệu cho trang sửa hồ sơ. Trang sửa hiện liên lạc nên cũng ghi audit (mục đích "edit").
 * [EN] Data for the edit page. The edit page shows contacts, so it is audited too (purpose "edit").
 * @req 3B, 3M
 */
export async function studentForEdit(
  deps: StudentsDeps,
  session: SessionView,
  studentId: string,
  ipAddress?: string,
): Promise<{ ok: true; data: StudentEditView } | Forbidden | NotFound> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  const profile = await loadProfile(deps, studentId);
  if (!profile) return { ok: false, reason: "not_found" };
  const contact = await readContact(deps, session, profile.id, "edit", ipAddress);
  if (!contact) return { ok: false, reason: "not_found" };
  return { ok: true, data: { profile, contact } };
}

/**
 * [VI] Lưu hồ sơ HV và phụ huynh trong một transaction. HV dưới 18 phải còn ít nhất một phụ huynh. Không xóa được phụ
 *      huynh đã ký đồng ý. Đổi họ tên thì đổi luôn tên hiển thị của tài khoản. Audit chỉ ghi tên các ô đã đổi, không
 *      ghi giá trị.
 * [EN] Saves the profile and guardians in one transaction. A minor must keep at least one guardian. A guardian who gave
 *      consent cannot be removed. A name change also renames the account. The audit entry lists changed field names
 *      only, never values.
 * @req 3B, 3M, 8.2
 */
export async function updateStudentProfile(
  deps: StudentsDeps,
  session: SessionView,
  input: {
    studentId: string;
    profile: StudentProfileInput;
    guardians: GuardianEditInput[];
    ipAddress?: string;
  },
): Promise<UpdateStudentResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!StudentId.safeParse(input.studentId).success) return { ok: false, reason: "not_found" };
  const today = vnToday(deps.now());
  const parsed = parseStudentProfile(input.profile, input.guardians, today);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const { profile, guardians } = parsed;

  class Abort extends Error {
    constructor(readonly result: UpdateStudentResult) {
      super(result.ok ? "ok" : result.reason);
    }
  }
  try {
    return await deps.transact(async (tx) => {
      const before = await repo.findStudentContact(tx, input.studentId);
      const current = await repo.findStudentProfile(tx, input.studentId);
      if (!before || !current) throw new Abort({ ok: false, reason: "not_found" });

      const changed: string[] = [];
      const compare: [string, unknown, unknown][] = [
        ["fullName", current.fullName, profile.fullName],
        ["dateOfBirth", current.dateOfBirth.getTime(), profile.dateOfBirth.getTime()],
        ["phone", before.phone, profile.phone],
        ["email", before.email, profile.email],
        ["address", before.address, profile.address],
        ["level", current.level, profile.level],
        ["note", current.note, profile.note],
      ];
      for (const [field, oldValue, newValue] of compare) {
        if (oldValue !== newValue) changed.push(field);
      }
      if (changed.length > 0) await repo.updateStudentFields(tx, current.id, profile);
      if (changed.includes("fullName") && current.userId) {
        await renameAccount(tx, current.userId, profile.fullName);
      }

      const own = new Map(before.guardians.map((guardian) => [guardian.id, guardian]));
      let added = 0;
      let updated = 0;
      let removed = 0;
      for (const edit of guardians) {
        if (edit.id !== null && !own.has(edit.id))
          throw new Abort({ ok: false, reason: "not_found" });
        if (edit.remove && edit.id) {
          if (!(await repo.deleteGuardian(tx, current.id, edit.id))) {
            throw new Abort({ ok: false, reason: "guardian_has_consent" });
          }
          removed += 1;
        } else if (edit.id) {
          const old = own.get(edit.id);
          const data = {
            fullName: edit.fullName,
            relationship: edit.relationship,
            phone: edit.phone,
          };
          if (
            old &&
            (old.fullName !== data.fullName ||
              old.relationship !== data.relationship ||
              old.phone !== data.phone)
          ) {
            await repo.updateGuardian(tx, current.id, edit.id, data);
            updated += 1;
          }
        } else {
          await repo.insertGuardian(tx, current.id, {
            fullName: edit.fullName,
            relationship: edit.relationship,
            phone: edit.phone,
          });
          added += 1;
        }
      }
      const minor = ageOn(profile.dateOfBirth, today) < ADULT_AGE;
      if (minor && (await repo.countGuardians(tx, current.id)) === 0) {
        throw new Abort({ ok: false, reason: "guardian_required" });
      }
      if (added + updated + removed > 0) changed.push("guardians");
      if (changed.length > 0) {
        await recordAudit(tx, {
          actor: { kind: "user", userId: session.user.id, role: roleOf(session) },
          action: "student.updated",
          resource: { type: "Student", id: current.id },
          ip: input.ipAddress,
          metadata: {
            fields: changed,
            guardiansAdded: added,
            guardiansUpdated: updated,
            guardiansRemoved: removed,
          },
        });
      }
      return { ok: true, changedFields: changed } as const;
    });
  } catch (error) {
    if (error instanceof Abort) return error.result;
    throw error;
  }
}

/**
 * [VI] Đổi trạng thái HV (đang học, bảo lưu, đã nghỉ, đã hoàn thành). Bảo lưu và nghỉ học bắt buộc ghi lý do. Nghỉ
 *      hoặc hoàn thành: đặt `endedAt` (mốc 12 tháng ẩn danh), vô hiệu tài khoản, thu hồi phiên. Quay lại học: xóa
 *      `endedAt`, mở lại tài khoản (HV dưới 18 chưa có đồng ý thì về "chờ đồng ý"). Một transaction, có audit.
 * [EN] Changes a student's status (studying, reserved, dropped, completed). Reserving and dropping need a reason.
 *      Dropped or completed: sets `endedAt` (the 12-month anonymisation clock), deactivates the account, revokes its
 *      sessions. Coming back: clears `endedAt`, reopens the account (a minor without consent returns to "awaiting
 *      consent"). One transaction, audited.
 * @req 3B, 5, 8.1
 */
export async function changeStudentStatus(
  deps: StudentsDeps,
  session: SessionView,
  input: { studentId: string; to: string; reason: string; ipAddress?: string },
): Promise<ChangeStatusResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!StudentId.safeParse(input.studentId).success) return { ok: false, reason: "not_found" };
  if (!(STUDENT_STATUSES as readonly string[]).includes(input.to)) {
    return { ok: false, reason: "invalid_status" };
  }
  const to = input.to as StudentStatusId;
  const reason = input.reason.trim().replace(/\s+/g, " ");
  if (statusNeedsReason(to) && reason === "") return { ok: false, reason: "reason_required" };
  if (reason.length > MAX_STATUS_REASON) return { ok: false, reason: "reason_too_long" };

  const current = await repo.findStudentProfile(deps.db, input.studentId);
  if (!current) return { ok: false, reason: "not_found" };
  if (!canChangeStatus(current.status, to)) return { ok: false, reason: "not_allowed" };
  const from = current.status;
  const now = deps.now();
  const minor = ageOn(current.dateOfBirth, vnToday(now)) < ADULT_AGE;

  return deps.transact(async (tx) => {
    const moved = await repo.changeStudentStatus(tx, {
      studentId: current.id,
      from,
      to,
      reason: reason === "" ? null : reason,
      byId: session.user.id,
      endedAt: isEndedStatus(to) ? now : null,
      now,
    });
    if (!moved) return { ok: false, reason: "conflict" } as const;
    let accountChange: "deactivated" | "reactivated" | "none" = "none";
    if (current.userId && isEndedStatus(to)) {
      if (await deactivateMemberAccount(tx, current.userId, now)) accountChange = "deactivated";
    } else if (current.userId && isEndedStatus(from)) {
      const awaitingConsent = minor && current._count.consents === 0;
      if (await reactivateMemberAccount(tx, current.userId, awaitingConsent)) {
        accountChange = "reactivated";
      }
    }
    await recordAudit(tx, {
      actor: { kind: "user", userId: session.user.id, role: roleOf(session) },
      action: "student.statusChanged",
      resource: { type: "Student", id: current.id },
      ip: input.ipAddress,
      metadata: { from, to, withReason: reason !== "", accountChange },
    });
    return { ok: true, accountChange } as const;
  });
}

/**
 * [VI] Hồ sơ HV cho GV: chỉ khi GV đang dạy một lớp của HV. Chỉ họ tên, trình độ, trạng thái; không có liên lạc (3B).
 *      Admin gọi cũng được (cùng dữ liệu tối thiểu).
 * [EN] The student profile for a teacher: only if the teacher teaches one of the student's classes. Name, level and
 *      status only; no contacts (3B). Admins may call it too (same minimal data).
 * @req 3B, 7
 */
export async function studentForTeacher(
  deps: StudentsDeps,
  session: SessionView,
  studentId: string,
): Promise<{ ok: true; student: StudentMinimalView } | Forbidden | NotFound> {
  if (!StudentId.safeParse(studentId).success) return { ok: false, reason: "not_found" };
  const actor = toActor(session, deps.now());
  const teaches = session.user.roles.includes("TEACHER")
    ? await classesOf(deps).teacherTeaches(session.user.id, studentId)
    : false;
  if (!can(actor, "student.viewMinimal", { teachesClass: teaches }).allowed) {
    return { ok: false, reason: "forbidden" };
  }
  const row = await repo.findStudentMinimal(deps.db, studentId);
  if (!row) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    student: { id: row.id, fullName: row.fullName, level: row.level, status: row.status },
  };
}

/**
 * [VI] Hồ sơ của chính HV đang đăng nhập (xem liên lạc của mình không ghi audit). Không phải HV thì trả null.
 * [EN] The signed-in student's own profile (seeing one's own contacts is not audited). Null for non-students.
 * @req 3B
 */
export async function myStudentProfile(
  deps: StudentsDeps,
  session: SessionView,
): Promise<MyStudentProfileView | null> {
  if (!session.user.roles.includes("STUDENT")) return null;
  const row = await repo.findStudentByUser(deps.db, session.user.id);
  if (!row) return null;
  const decision = can(toActor(session, deps.now()), "student.viewFull", {
    ownerUserId: row.userId ?? undefined,
  });
  if (!decision.allowed) return null;
  return {
    id: row.id,
    code: row.code,
    fullName: row.fullName,
    dateOfBirth: row.dateOfBirth,
    level: row.level,
    status: row.status,
    phone: row.phone,
    email: row.email,
    address: row.address,
    guardians: row.guardians.map((guardian) => ({
      ...guardian,
      phone: maskPhone(guardian.phone),
    })),
  };
}

/**
 * [VI] Cổng cho academic (G2-21): đổi "Đang học" ↔ "Bảo lưu" trong transaction của người gọi, ghi lịch sử trạng thái và
 *      audit. Không đụng tài khoản (hai trạng thái này đều còn học). Trạng thái hiện tại khác `from` thì false.
 * [EN] Port for academic (G2-21): switches studying ↔ reserved inside the caller's transaction, with status history and
 *      audit. Accounts are untouched (both states keep studying). False when the current status is not `from`.
 * @req R, 3B
 */
export async function switchReservedStatus(
  tx: TxClient,
  input: {
    studentId: string;
    to: "RESERVED" | "STUDYING";
    reason: string;
    by: { userId: string; role: Role };
    now: Date;
  },
): Promise<boolean> {
  const from = input.to === "RESERVED" ? "STUDYING" : "RESERVED";
  const moved = await repo.changeStudentStatus(tx, {
    studentId: input.studentId,
    from,
    to: input.to,
    reason: input.reason,
    byId: input.by.userId,
    endedAt: null,
    now: input.now,
  });
  if (!moved) return false;
  await recordAudit(tx, {
    actor: { kind: "user", userId: input.by.userId, role: input.by.role },
    action: "student.statusChanged",
    resource: { type: "Student", id: input.studentId },
    metadata: { from, to: input.to, withReason: true, accountChange: "none" },
  });
  return true;
}
