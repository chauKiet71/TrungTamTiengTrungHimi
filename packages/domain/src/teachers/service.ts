/**
 * [VI] Use case hồ sơ GV (3C, G2-02). Ba cách nhìn theo vai trò:
 *      - Chủ TT: mọi thứ, kể cả mức lương và file hợp đồng (mỗi lần mở file ghi audit).
 *      - Giáo vụ: hồ sơ, bằng cấp, tình trạng hợp đồng; KHÔNG có mức lương (kiểu trả về không có ô `pay`) và không mở
 *        được file hợp đồng (ma trận mục 7, chốt tạm 19/12/2026).
 *      - GV: hồ sơ của chính mình, kể cả mức lương và hợp đồng của mình.
 *      Tạo tài khoản GV luôn tạo kèm hồ sơ trong cùng transaction. GV nghỉ việc thì vô hiệu tài khoản và đăng xuất
 *      ngay; quay lại thì mở lại (mục 5).
 * [EN] Teacher profile use cases (3C, G2-02). Three role-based views:
 *      - Owner: everything, including pay and contract files (each file opening is audited).
 *      - Staff: profile, qualifications, contract status; NO pay (the return type has no `pay` field) and no contract
 *        files (section 7 matrix, provisional decision 19/12/2026).
 *      - Teacher: their own profile, including their own pay and contracts.
 *      Creating a teacher account always creates the profile in the same transaction. A teacher who leaves has the
 *      account deactivated and is signed out at once; coming back reopens it (section 5).
 * @req 3C, 5, 7
 * @see ADR-0002
 */
import { recordAudit } from "@ttt/audit";
import { can, type Action } from "@ttt/policy";
import { toSearchText, type Role } from "@ttt/shared";
import { z } from "zod";
import {
  accountSummaries,
  accountsWithRole,
  deactivateMemberAccount,
  insertPreparedAccount,
  prepareAccount,
  reactivateMemberAccount,
  renameAccount,
  toActor,
  type PrepareAccountFailure,
  type RoleAccountSummary,
  type SessionView,
} from "../accounts";
import type { FileStore } from "../kernel/file-store";
import {
  NO_TEACHER_CLASSES,
  type TeacherClassDirectory,
  type TeacherClassEntry,
} from "./class-directory";
import { isUniqueViolation, type DbClient, type Transact } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import * as repo from "./repo";
import {
  contractState,
  currentContract,
  isQualificationExpired,
  parseTeacherProfile,
  payRatesOn,
  TEACHER_STATUSES,
  TEACHERS_PAGE_SIZE,
  type ContractKindId,
  type ContractState,
  type FieldIssue,
  type PayUnitId,
  type QualificationKindId,
  type TeacherProfileInput,
  type TeacherStatusId,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface TeachersDeps {
  db: DbClient;
  transact: Transact;
  files: FileStore;
  now: () => Date;
  /**
   * [VI] Lớp của GV (G2-03); không truyền thì coi như chưa dạy lớp nào. App nối bản thật từ module classes.
   * [EN] The teacher's classes (G2-03); absent means none yet. The app wires the real one from the classes module.
   */
  classes?: TeacherClassDirectory;
}

/** [VI] Một bằng cấp. / [EN] One qualification. */
export interface QualificationView {
  id: string;
  kind: QualificationKindId;
  title: string;
  level: string | null;
  issuer: string | null;
  issuedOn: Date | null;
  expiresOn: Date | null;
  expired: boolean;
  hasFile: boolean;
}

/** [VI] Một hợp đồng (không có file). / [EN] One contract (no file). */
export interface ContractView {
  id: string;
  kind: ContractKindId;
  startsOn: Date;
  endsOn: Date | null;
  state: ContractState;
  nonSolicitation: boolean;
  note: string | null;
  createdAt: Date;
}

/** [VI] Một mức lương. / [EN] One pay rate. */
export interface PayRateView {
  id: string;
  unit: PayUnitId;
  amountVnd: number;
  effectiveFrom: Date;
  note: string | null;
  updatedAt: Date;
}

/** [VI] Lương của GV, chỉ có khi người xem được xem. / [EN] Teacher pay, present only for viewers allowed to see it. */
export interface PayView {
  current: PayRateView | null;
  next: PayRateView | null;
  history: PayRateView[];
}

/** [VI] Việc người xem làm được trên hồ sơ. / [EN] What the viewer may do on the profile. */
export interface TeacherPermissions {
  isSelf: boolean;
  canManage: boolean;
  canManageContract: boolean;
  canOpenContract: boolean;
  canSetPay: boolean;
}

/**
 * [VI] Hồ sơ GV. `pay` chỉ có khi người xem là Chủ TT hoặc chính GV đó.
 * [EN] Teacher profile. `pay` is present only when the viewer is an owner or the teacher themself.
 */
export interface TeacherProfileView {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  specialization: string | null;
  startedOn: Date | null;
  status: TeacherStatusId;
  leftAt: Date | null;
  createdAt: Date;
  account: { id: string; username: string; status: string } | null;
  qualifications: QualificationView[];
  contracts: ContractView[];
  currentContract: ContractView | null;
  /** [VI] Lớp đã/đang phụ trách (G2-03). / [EN] Classes taught (G2-03). */
  classes: TeacherClassEntry[];
  pay?: PayView;
  can: TeacherPermissions;
}

/** [VI] Một dòng danh sách GV. / [EN] One teacher list row. */
export interface TeacherRow {
  id: string;
  fullName: string;
  specialization: string | null;
  status: TeacherStatusId;
  startedOn: Date | null;
  qualificationCount: number;
  contract: { state: ContractState; endsOn: Date | null } | null;
  /** [VI] Chỉ có với Chủ TT. / [EN] Owners only. */
  payRate?: { unit: PayUnitId; amountVnd: number } | null;
  account: { username: string; status: string } | null;
}

/** [VI] Kết quả danh sách. / [EN] List outcome. */
export type TeacherListResult =
  | {
      ok: true;
      rows: TeacherRow[];
      total: number;
      page: number;
      pageCount: number;
      countByStatus: Record<TeacherStatusId, number>;
      showsPay: boolean;
      /** [VI] Tài khoản GV chưa có hồ sơ. / [EN] Teacher accounts without a profile. */
      withoutProfile: RoleAccountSummary[];
    }
  | { ok: false; reason: "forbidden" };

const TeacherId = z.uuid();

/** [VI] Vai trò chính để ghi audit. / [EN] Primary role for audit entries. */
export function primaryRole(session: SessionView): Role {
  const role = session.user.roles[0];
  if (!role) throw new Error("[teachers] phiên không có vai trò / session without a role");
  return role;
}

/** [VI] Người đang thao tác có làm được hành động không. / [EN] Whether the acting user may perform an action. */
export function allows(
  deps: Pick<TeachersDeps, "now">,
  session: SessionView,
  action: Action,
  ownerUserId?: string,
): boolean {
  return can(toActor(session, deps.now()), action, ownerUserId ? { ownerUserId } : {}).allowed;
}

/** [VI] Người thao tác cho audit. / [EN] Audit actor. */
export function auditActor(session: SessionView) {
  return { kind: "user" as const, userId: session.user.id, role: primaryRole(session) };
}

const toContractView = (
  row: {
    id: string;
    kind: ContractKindId;
    startsOn: Date;
    endsOn: Date | null;
    nonSolicitation: boolean;
    note: string | null;
    createdAt: Date;
  },
  today: Date,
): ContractView => ({ ...row, state: contractState(row, today) });

/**
 * [VI] Danh sách GV cho Chủ TT và Giáo vụ: lọc trạng thái, tìm không dấu, tình trạng hợp đồng. Chỉ Chủ TT có cột mức
 *      lương đang áp dụng. Kèm danh sách tài khoản GV chưa có hồ sơ để tạo bù.
 * [EN] Teacher list for owners and staff: status filter, accent-free search, contract status. Only owners get the
 *      current pay column. Also lists teacher accounts without a profile so one can be added.
 * @req 3C, 7
 */
export async function listTeachers(
  deps: TeachersDeps,
  session: SessionView,
  filter: { status?: string; search?: string; page?: number },
): Promise<TeacherListResult> {
  if (!allows(deps, session, "teacher.manage")) return { ok: false, reason: "forbidden" };
  const showsPay = allows(deps, session, "teacher.viewPayRate");
  const status = TEACHER_STATUSES.find((item) => item === filter.status);
  const search = toSearchText(filter.search ?? "").slice(0, 80) || undefined;
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const today = vnToday(deps.now());

  const [[rows, total], counts, userIds] = await Promise.all([
    repo.listTeachers(deps.db, {
      status,
      search,
      skip: (page - 1) * TEACHERS_PAGE_SIZE,
      take: TEACHERS_PAGE_SIZE,
    }),
    repo.countTeachersByStatus(deps.db),
    repo.teacherUserIds(deps.db),
  ]);
  const [accounts, withoutProfile, rates] = await Promise.all([
    accountSummaries(
      deps.db,
      rows.map((row) => row.userId),
    ),
    accountsWithRole(deps.db, "TEACHER", userIds),
    showsPay
      ? repo.listPayRatesFor(
          deps.db,
          rows.map((row) => row.id),
          today,
        )
      : Promise.resolve([]),
  ]);
  const currentRate = new Map<string, { unit: PayUnitId; amountVnd: number }>();
  for (const rate of rates) {
    // [VI] Đã sắp mới nhất trước: giữ mức đầu tiên của mỗi GV. / [EN] Newest first: keep each teacher's first rate.
    if (!currentRate.has(rate.teacherId)) {
      currentRate.set(rate.teacherId, { unit: rate.unit, amountVnd: rate.amountVnd });
    }
  }

  const countByStatus: Record<TeacherStatusId, number> = { ACTIVE: 0, LEFT: 0 };
  for (const row of counts) countByStatus[row.status] = row._count._all;

  return {
    ok: true,
    rows: rows.map((row) => {
      const contract = currentContract(row.contracts, today);
      const account = accounts.get(row.userId);
      return {
        id: row.id,
        fullName: row.fullName,
        specialization: row.specialization,
        status: row.status,
        startedOn: row.startedOn,
        qualificationCount: row._count.qualifications,
        contract: contract
          ? { state: contractState(contract, today), endsOn: contract.endsOn }
          : null,
        ...(showsPay ? { payRate: currentRate.get(row.id) ?? null } : {}),
        account: account ? { username: account.username, status: account.status } : null,
      };
    }),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / TEACHERS_PAGE_SIZE)),
    countByStatus,
    showsPay,
    withoutProfile,
  };
}

/** [VI] Một kết quả tìm nhanh. / [EN] One quick search hit. */
export interface TeacherSearchHit {
  id: string;
  fullName: string;
  specialization: string | null;
  status: TeacherStatusId;
}

/**
 * [VI] Tìm GV cho ô `Ctrl+K` (chỉ admin). / [EN] Teacher search for `Ctrl+K` (admins only).
 * @req 3C, 10
 */
export async function searchTeachers(
  deps: TeachersDeps,
  session: SessionView,
  query: string,
): Promise<TeacherSearchHit[]> {
  if (!allows(deps, session, "teacher.manage")) return [];
  const search = toSearchText(query).slice(0, 80);
  if (search.length < 2) return [];
  return repo.searchTeachers(deps.db, search, 5);
}

type ProfileRow = NonNullable<Awaited<ReturnType<typeof repo.findTeacherProfile>>>;

/** [VI] Dựng hồ sơ theo quyền người xem. / [EN] Builds the profile for the viewer's permissions. */
async function buildProfile(
  deps: TeachersDeps,
  session: SessionView,
  row: ProfileRow,
): Promise<TeacherProfileView> {
  const today = vnToday(deps.now());
  const isSelf = row.userId === session.user.id;
  const showsPay = allows(deps, session, "teacher.viewPayRate", row.userId);
  const [accounts, rates, classes] = await Promise.all([
    accountSummaries(deps.db, [row.userId]),
    // [VI] Không được xem lương thì không đọc bảng lương. / [EN] No pay permission, no pay query.
    showsPay ? repo.listPayRates(deps.db, row.id) : Promise.resolve(null),
    (deps.classes ?? NO_TEACHER_CLASSES).classesOf(row.id),
  ]);
  const account = accounts.get(row.userId);
  const contracts = row.contracts.map((contract) => toContractView(contract, today));
  const view: TeacherProfileView = {
    id: row.id,
    fullName: row.fullName,
    phone: row.phone,
    email: row.email,
    specialization: row.specialization,
    startedOn: row.startedOn,
    status: row.status,
    leftAt: row.leftAt,
    createdAt: row.createdAt,
    account: account
      ? { id: account.id, username: account.username, status: account.status }
      : null,
    qualifications: row.qualifications.map(({ fileKey, ...qualification }) => ({
      ...qualification,
      expired: isQualificationExpired(qualification.expiresOn, today),
      hasFile: fileKey !== null,
    })),
    contracts,
    currentContract: currentContract(contracts, today),
    classes,
    can: {
      isSelf,
      canManage: allows(deps, session, "teacher.manage"),
      canManageContract: allows(deps, session, "teacher.manageContract", row.userId),
      canOpenContract: allows(deps, session, "teacher.viewContract", row.userId),
      canSetPay: allows(deps, session, "teacher.setPayRate", row.userId),
    },
  };
  if (rates) {
    const history = rates.map(({ createdAt: _created, ...rate }) => rate);
    const { current, next } = payRatesOn(history, today);
    view.pay = { current, next, history };
  }
  return view;
}

/** [VI] Kết quả xem hồ sơ. / [EN] Profile outcome. */
export type TeacherProfileResult =
  { ok: true; profile: TeacherProfileView } | { ok: false; reason: "forbidden" | "not_found" };

/**
 * [VI] Hồ sơ một GV: Chủ TT, Giáo vụ, hoặc chính GV đó. Người khác (và id sai) nhận "not_found" để không lộ GV nào có.
 * [EN] One teacher's profile: owners, staff, or the teacher themself. Anyone else (and bad ids) get "not_found" so the
 *      list of teachers does not leak.
 * @req 3C, 7
 */
export async function teacherProfile(
  deps: TeachersDeps,
  session: SessionView,
  teacherId: string,
): Promise<TeacherProfileResult> {
  if (!TeacherId.safeParse(teacherId).success) return { ok: false, reason: "not_found" };
  const row = await repo.findTeacherProfile(deps.db, { id: teacherId });
  if (!row || !allows(deps, session, "teacher.viewProfile", row.userId)) {
    return { ok: false, reason: "not_found" };
  }
  return { ok: true, profile: await buildProfile(deps, session, row) };
}

/**
 * [VI] Hồ sơ GV của người đang đăng nhập (trang "Tôi"), null nếu không phải GV có hồ sơ.
 * [EN] The signed-in user's teacher profile (the "Me" page); null if they are not a teacher with a profile.
 * @req 3C
 */
export async function myTeacherProfile(
  deps: TeachersDeps,
  session: SessionView,
): Promise<TeacherProfileView | null> {
  if (!session.user.roles.includes("TEACHER")) return null;
  const row = await repo.findTeacherProfile(deps.db, { userId: session.user.id });
  return row ? buildProfile(deps, session, row) : null;
}

/** [VI] Hồ sơ để sửa. / [EN] Profile for editing. */
export type TeacherEditResult =
  { ok: true; profile: TeacherProfileView } | { ok: false; reason: "forbidden" | "not_found" };

/**
 * [VI] Hồ sơ GV cho trang sửa (chỉ admin). / [EN] Teacher profile for the edit page (admins only).
 * @req 3C
 */
export async function teacherForEdit(
  deps: TeachersDeps,
  session: SessionView,
  teacherId: string,
): Promise<TeacherEditResult> {
  if (!allows(deps, session, "teacher.manage")) return { ok: false, reason: "forbidden" };
  return teacherProfile(deps, session, teacherId);
}

/** [VI] Kết quả sửa hồ sơ. / [EN] Profile update outcome. */
export type UpdateTeacherResult =
  | { ok: true }
  | { ok: false; reason: "forbidden" | "not_found" }
  | { ok: false; reason: "invalid"; errors: Record<string, FieldIssue> };

/**
 * [VI] Sửa hồ sơ GV (Chủ TT, Giáo vụ). Đổi họ tên thì đổi luôn tên hiển thị của tài khoản. Ghi audit các ô đã đổi
 *      (tên ô, không ghi giá trị).
 * [EN] Edits a teacher profile (owner, staff). A new full name also renames the account. Audits which fields changed
 *      (field names, never values).
 * @req 3C, 3M
 */
export async function updateTeacherProfile(
  deps: TeachersDeps,
  session: SessionView,
  input: { teacherId: string; profile: TeacherProfileInput; ipAddress?: string },
): Promise<UpdateTeacherResult> {
  if (!allows(deps, session, "teacher.manage")) return { ok: false, reason: "forbidden" };
  if (!TeacherId.safeParse(input.teacherId).success) return { ok: false, reason: "not_found" };
  const parsed = parseTeacherProfile(input.profile, vnToday(deps.now()));
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const current = await repo.findTeacherProfile(deps.db, { id: input.teacherId });
  if (!current) return { ok: false, reason: "not_found" };

  const next = parsed.value;
  const fields = (["fullName", "phone", "email", "specialization", "startedOn"] as const).filter(
    (key) => {
      const plain = (value: string | Date | null) =>
        value instanceof Date ? value.getTime() : value;
      return plain(current[key]) !== plain(next[key]);
    },
  );
  if (fields.length === 0) return { ok: true };

  await deps.transact(async (tx) => {
    await repo.updateTeacher(tx, current.id, next);
    if (fields.includes("fullName")) await renameAccount(tx, current.userId, next.fullName);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "teacher.updated",
      resource: { type: "Teacher", id: current.id },
      ip: input.ipAddress,
      metadata: { fields },
    });
  });
  return { ok: true };
}

/** [VI] Kết quả đổi trạng thái. / [EN] Status change outcome. */
export type ChangeTeacherStatusResult =
  | { ok: true; accountChange: "deactivated" | "reactivated" | "none" }
  | { ok: false; reason: "forbidden" | "not_found" | "same_status" | "self" | "conflict" };

/**
 * [VI] GV nghỉ việc hoặc quay lại. Nghỉ việc: ghi `leftAt` (mốc 12 tháng ẩn danh hóa, mục 8.1), vô hiệu tài khoản và
 *      đăng xuất ngay. Quay lại: xóa `leftAt`, mở lại tài khoản. Không tự đổi trạng thái của mình.
 * [EN] A teacher leaves or comes back. Leaving sets `leftAt` (the 12-month anonymisation clock, 8.1), deactivates the
 *      account and signs them out at once. Coming back clears `leftAt` and reopens the account. Nobody changes their
 *      own status.
 * @req 3C, 5, 8.1
 */
export async function changeTeacherStatus(
  deps: TeachersDeps,
  session: SessionView,
  input: { teacherId: string; to: string; ipAddress?: string },
): Promise<ChangeTeacherStatusResult> {
  if (!allows(deps, session, "teacher.manage")) return { ok: false, reason: "forbidden" };
  if (!TeacherId.safeParse(input.teacherId).success) return { ok: false, reason: "not_found" };
  const to = TEACHER_STATUSES.find((status) => status === input.to);
  if (!to) return { ok: false, reason: "not_found" };
  const current = await repo.findTeacherMinimal(deps.db, input.teacherId);
  if (!current) return { ok: false, reason: "not_found" };
  if (current.userId === session.user.id) return { ok: false, reason: "self" };
  if (current.status === to) return { ok: false, reason: "same_status" };

  const now = deps.now();
  const outcome = await deps.transact(async (tx) => {
    const changed = await repo.changeTeacherStatus(tx, {
      id: current.id,
      from: current.status,
      to,
      now,
    });
    if (!changed) return null;
    let accountChange: "deactivated" | "reactivated" | "none" = "none";
    if (to === "LEFT") {
      if (await deactivateMemberAccount(tx, current.userId, now)) accountChange = "deactivated";
    } else if (await reactivateMemberAccount(tx, current.userId, false)) {
      accountChange = "reactivated";
    }
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "teacher.statusChanged",
      resource: { type: "Teacher", id: current.id },
      ip: input.ipAddress,
      metadata: { from: current.status, to, accountChange },
    });
    return accountChange;
  });
  return outcome === null
    ? { ok: false, reason: "conflict" }
    : { ok: true, accountChange: outcome };
}

/** [VI] Kết quả tạo tài khoản GV. / [EN] Teacher account creation outcome. */
export type CreateTeacherAccountResult =
  | { ok: true; userId: string; username: string; teacherId: string; temporaryPassword: string }
  | PrepareAccountFailure;

/**
 * [VI] Tạo tài khoản GV kèm hồ sơ GV trong cùng một transaction (G2-02), để không còn GV nào thiếu hồ sơ. Giáo vụ và
 *      Chủ TT đều tạo được (G1-11). Hồ sơ lấy họ tên và cơ sở từ tài khoản; phần còn lại admin điền sau.
 * [EN] Creates a teacher account and its teacher profile in one transaction (G2-02), so no teacher lacks a profile.
 *      Staff and owners can both do it (G1-11). The profile takes the name and branch from the account; admins fill in
 *      the rest later.
 * @req 3A, 3C
 */
export async function createTeacherAccount(
  deps: TeachersDeps,
  session: SessionView,
  input: { fullName: string; username: string; branchId?: string | null; ipAddress?: string },
): Promise<CreateTeacherAccountResult> {
  const prepared = await prepareAccount(deps, session, {
    role: "TEACHER",
    displayName: input.fullName,
    username: input.username,
    branchId: input.branchId,
  });
  if (!prepared.ok) return prepared;
  const { draft } = prepared;
  const branchId = draft.branchId;
  if (!branchId) return { ok: false, reason: "invalid_branch" };
  try {
    const created = await deps.transact(async (tx) => {
      const account = await insertPreparedAccount(tx, draft, {
        status: "ACTIVE",
        ipAddress: input.ipAddress,
        now: deps.now(),
      });
      const teacher = await repo.insertTeacher(tx, {
        userId: account.userId,
        branchId,
        fullName: draft.displayName,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "teacher.created",
        resource: { type: "Teacher", id: teacher.id },
        ip: input.ipAddress,
        metadata: { withAccount: true },
      });
      return { ...account, teacherId: teacher.id };
    });
    return { ok: true, ...created, temporaryPassword: draft.temporaryPassword };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, reason: "username_taken", suggestion: `${draft.username}2` };
    }
    throw error;
  }
}

/** [VI] Kết quả tạo hồ sơ cho tài khoản sẵn có. / [EN] Outcome of adding a profile to an existing account. */
export type AttachTeacherResult =
  | { ok: true; teacherId: string }
  | { ok: false; reason: "forbidden" | "not_found" | "already_exists" };

/**
 * [VI] Tạo hồ sơ cho tài khoản GV đã có từ trước G2-02 (hoặc tạo bằng lệnh). / [EN] Adds a profile to a teacher account
 *      that predates G2-02 (or was made by a script).
 * @req 3C
 */
export async function attachTeacherProfile(
  deps: TeachersDeps,
  session: SessionView,
  input: { userId: string; ipAddress?: string },
): Promise<AttachTeacherResult> {
  if (!allows(deps, session, "teacher.manage")) return { ok: false, reason: "forbidden" };
  if (!z.uuid().safeParse(input.userId).success) return { ok: false, reason: "not_found" };
  if (await repo.findTeacherByUser(deps.db, input.userId)) {
    return { ok: false, reason: "already_exists" };
  }
  const account = (await accountsWithRole(deps.db, "TEACHER", [])).find(
    (row) => row.id === input.userId,
  );
  if (!account?.branchId) return { ok: false, reason: "not_found" };
  const branchId = account.branchId;
  try {
    const teacherId = await deps.transact(async (tx) => {
      const teacher = await repo.insertTeacher(tx, {
        userId: account.id,
        branchId,
        fullName: account.displayName,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "teacher.created",
        resource: { type: "Teacher", id: teacher.id },
        ip: input.ipAddress,
        metadata: { withAccount: false },
      });
      return teacher.id;
    });
    return { ok: true, teacherId };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "already_exists" };
    throw error;
  }
}
