/**
 * [VI] Test tích hợp hồ sơ HV (G2-01) với Postgres và Redis thật: tìm không dấu qua cột do trigger điền, xem liên lạc
 *      ghi audit, GV không thấy liên lạc và chỉ xem được HV mình dạy, sửa hồ sơ và phụ huynh, đổi trạng thái kèm vô
 *      hiệu/mở lại tài khoản. Mỗi lần chạy tạo dữ liệu riêng rồi xóa (audit chỉ ghi thêm nên giữ lại).
 * [EN] Integration tests for student profiles (G2-01) against a real Postgres and Redis: accent-free search through the
 *      trigger-filled column, audited contact views, teachers never see contacts and only see students they teach,
 *      profile and guardian edits, status changes that deactivate/reopen the account. Each run creates its own data
 *      and deletes it (audit rows are append-only and stay).
 * @req 3B, 3M, 5
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  listAccountsForAdmin,
  resolveSession,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, getRedis, transactionRunner, type DbClient } from "../kernel/runtime";
import { createMemorySmsSender } from "../kernel/sms";
import {
  changeStudentStatus,
  createRedisConsentOtpStore,
  createStudentAccount,
  listStudents,
  myStudentProfile,
  revealStudentContact,
  searchStudents,
  studentForEdit,
  studentForTeacher,
  studentProfile,
  updateStudentProfile,
  type StudentProfileInput,
  type StudentsDeps,
} from "./index";
import { vnToday } from "./rules";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");

describe.skipIf(!hasInfra)("student profiles (integration)", () => {
  let db: DbClient;
  let deps: StudentsDeps;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let teacher: SessionView;
  let otherTeacher: SessionView;
  let branchId: string;
  const users: string[] = [];
  let seq = 0;
  /** [VI] HV mà `teacher` đang dạy (cổng lớp giả). / [EN] Students `teacher` teaches (fake class port). */
  const taught = new Set<string>();

  function bornYearsAgo(age: number): string {
    const today = vnToday(new Date());
    return new Date(
      Date.UTC(today.getUTCFullYear() - age, today.getUTCMonth(), today.getUTCDate() - 1),
    )
      .toISOString()
      .slice(0, 10);
  }

  async function sessionAs(role: "STAFF" | "TEACHER"): Promise<SessionView> {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `p${run}.${String(seq)}`,
        displayName: `Thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newStudent(fullName: string, age: number) {
    seq += 1;
    const username = `hv${run}.${String(seq)}`;
    const result = await createStudentAccount(deps, staff, {
      fullName,
      username,
      dateOfBirth: bornYearsAgo(age),
      branchId,
      guardian:
        age < 18 ? { fullName: "Phạm Thị Hoa", relationship: "Mẹ", phone: "0912345678" } : null,
    });
    if (!result.ok) throw new Error(`create failed: ${result.reason}`);
    users.push(result.userId);
    return result;
  }

  function profileInput(overrides: Partial<StudentProfileInput> = {}): StudentProfileInput {
    return {
      fullName: "Võ Thị Ánh",
      dateOfBirth: bornYearsAgo(20),
      phone: "0987 654 321",
      email: "anh@example.com",
      address: "12 Lê Lợi, Huế",
      level: "HSK2",
      note: "",
      ...overrides,
    };
  }

  async function auditFor(studentId: string) {
    return db.auditLog.findMany({
      where: { resourceType: "Student", resourceId: studentId },
      orderBy: { occurredAt: "asc" },
      select: { action: true, actorId: true, metadata: true },
    });
  }

  beforeAll(async () => {
    db = getDb();
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    deps = {
      db,
      transact: transactionRunner(db),
      files: createMemoryFileStore(),
      sms: createMemorySmsSender(),
      otp: createRedisConsentOtpStore(await getRedis()),
      appUrl: "http://localhost:3000",
      now: () => new Date(),
      classes: {
        historyOf: () => Promise.resolve([]),
        teacherTeaches: (teacherUserId, studentId) =>
          Promise.resolve(teacherUserId === teacher.user.id && taught.has(studentId)),
      },
    };
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    staff = await sessionAs("STAFF");
    teacher = await sessionAs("TEACHER");
    otherTeacher = await sessionAs("TEACHER");
  });

  afterAll(async () => {
    await db.student.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("fills the accent-free search column through the trigger, as the app role", async () => {
    const created = await newStudent(`Nguyễn Thị Ánh Tuyết ${run}`, 20);
    const row = await db.student.findUniqueOrThrow({
      where: { id: created.studentId },
      select: { searchName: true },
    });
    expect(row.searchName).toBe(`nguyen thi anh tuyet ${run}`);
    const user = await db.user.findUniqueOrThrow({
      where: { id: created.userId },
      select: { searchName: true },
    });
    expect(user.searchName).toBe(`nguyen thi anh tuyet ${run}`);

    const list = await listStudents(deps, staff, { search: ` NGUYEN thi  anh TUYET ${run}` });
    expect(list.ok && list.rows.map((r) => r.id)).toEqual([created.studentId]);
    const byCode = await listStudents(deps, staff, { search: created.studentCode.toLowerCase() });
    expect(byCode.ok && byCode.rows.some((r) => r.id === created.studentId)).toBe(true);
    const hits = await searchStudents(deps, staff, `tuyết ${run}`);
    expect(hits).toEqual([
      {
        id: created.studentId,
        code: created.studentCode,
        fullName: `Nguyễn Thị Ánh Tuyết ${run}`,
        status: "STUDYING",
      },
    ]);
    // [VI] Tài khoản cũng tìm không dấu. / [EN] Accounts are searched without accents too.
    const accountsFound = await listAccountsForAdmin(accounts, staff, { search: `tuyet ${run}` });
    expect(accountsFound.ok && accountsFound.rows.map((r) => r.id)).toEqual([created.userId]);
  });

  it("keeps contacts out of the profile and audits every contact view", async () => {
    const created = await newStudent(`Lý Gia Hân ${run}`, 15);
    const profile = await studentProfile(deps, staff, created.studentId);
    expect(profile.ok).toBe(true);
    if (!profile.ok) return;
    expect(profile.profile).not.toHaveProperty("phone");
    expect(profile.profile).not.toHaveProperty("guardians");
    expect(profile.profile.minor).toBe(true);
    expect(profile.profile.nextStatuses).toEqual(["RESERVED", "DROPPED", "COMPLETED"]);
    expect(profile.profile.statusHistory).toHaveLength(1);
    expect(await auditFor(created.studentId)).toHaveLength(1); // student.created only

    const contact = await revealStudentContact(deps, staff, created.studentId, "127.0.0.1");
    expect(contact.ok && contact.contact.guardians.map((g) => g.phone)).toEqual(["0912345678"]);
    const edit = await studentForEdit(deps, staff, created.studentId);
    expect(edit.ok).toBe(true);
    const audit = await auditFor(created.studentId);
    expect(
      audit.map((row) => [row.action, (row.metadata as { purpose?: string }).purpose]),
    ).toEqual([
      ["student.created", undefined],
      ["student.contactViewed", "view"],
      ["student.contactViewed", "edit"],
    ]);
    expect(audit[1]?.actorId).toBe(staff.user.id);
  });

  it("refuses admin screens to teachers and students", async () => {
    const created = await newStudent(`Tạ Minh Khôi ${run}`, 19);
    expect(await listStudents(deps, teacher, {})).toEqual({ ok: false, reason: "forbidden" });
    expect(await studentProfile(deps, teacher, created.studentId)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await revealStudentContact(deps, teacher, created.studentId)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await searchStudents(deps, teacher, "khoi")).toEqual([]);
    const result = await updateStudentProfile(deps, teacher, {
      studentId: created.studentId,
      profile: profileInput(),
      guardians: [],
    });
    expect(result).toEqual({ ok: false, reason: "forbidden" });
  });

  it("gives teachers only name, level and status, and only for students they teach", async () => {
    const created = await newStudent(`Hồ Ngọc Lan ${run}`, 16);
    expect(await studentForTeacher(deps, teacher, created.studentId)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    taught.add(created.studentId);
    const seen = await studentForTeacher(deps, teacher, created.studentId);
    expect(seen.ok).toBe(true);
    if (!seen.ok) return;
    expect(Object.keys(seen.student).sort()).toEqual(["fullName", "id", "level", "status"]);
    expect(await studentForTeacher(deps, otherTeacher, created.studentId)).toEqual({
      ok: false,
      reason: "forbidden",
    });
  });

  it("saves profile and guardian edits in one go and audits field names only", async () => {
    const created = await newStudent(`Đỗ Quang Huy ${run}`, 15);
    const before = await studentForEdit(deps, staff, created.studentId);
    if (!before.ok) throw new Error("no edit data");
    const guardianId = before.data.contact.guardians[0]?.id ?? "";

    const invalid = await updateStudentProfile(deps, staff, {
      studentId: created.studentId,
      profile: profileInput({ phone: "12", dateOfBirth: bornYearsAgo(15) }),
      guardians: [],
    });
    expect(invalid).toEqual({ ok: false, reason: "invalid", errors: { phone: "invalid" } });

    // [VI] HV 15 tuổi không được bỏ phụ huynh cuối cùng. / [EN] A 15-year-old cannot lose the last guardian.
    const orphan = await updateStudentProfile(deps, staff, {
      studentId: created.studentId,
      profile: profileInput({ dateOfBirth: bornYearsAgo(15) }),
      guardians: [{ id: guardianId, fullName: "", relationship: "", phone: "", remove: true }],
    });
    expect(orphan).toEqual({ ok: false, reason: "guardian_required" });

    const saved = await updateStudentProfile(deps, staff, {
      studentId: created.studentId,
      profile: profileInput({ fullName: `Đỗ Quang Huy Mới ${run}`, dateOfBirth: bornYearsAgo(15) }),
      guardians: [
        { id: guardianId, fullName: "Phạm Thị Hoa", relationship: "Mẹ", phone: "0912 000 111" },
        { fullName: "Đỗ Văn Nam", relationship: "Bố", phone: "0903111222" },
      ],
    });
    expect(saved).toEqual({
      ok: true,
      changedFields: ["fullName", "phone", "email", "address", "level", "guardians"],
    });
    const after = await db.student.findUniqueOrThrow({
      where: { id: created.studentId },
      select: {
        phone: true,
        level: true,
        searchName: true,
        guardians: { select: { phone: true } },
      },
    });
    expect(after.phone).toBe("0987654321");
    expect(after.level).toBe("HSK2");
    expect(after.searchName).toBe(`do quang huy moi ${run}`);
    expect(after.guardians.map((g) => g.phone).sort()).toEqual(["0903111222", "0912000111"]);
    const user = await db.user.findUniqueOrThrow({
      where: { id: created.userId },
      select: { displayName: true },
    });
    expect(user.displayName).toBe(`Đỗ Quang Huy Mới ${run}`);
    const updated = (await auditFor(created.studentId)).find(
      (row) => row.action === "student.updated",
    );
    expect(updated?.metadata).toEqual({
      fields: ["fullName", "phone", "email", "address", "level", "guardians"],
      guardiansAdded: 1,
      guardiansUpdated: 1,
      guardiansRemoved: 0,
    });
    expect(JSON.stringify(updated?.metadata)).not.toContain("0987654321");

    // [VI] Phụ huynh của HV khác thì không sửa được. / [EN] Another student's guardian cannot be edited.
    const other = await newStudent(`Mai Anh Thư ${run}`, 14);
    const foreign = await updateStudentProfile(deps, staff, {
      studentId: other.studentId,
      profile: profileInput({ fullName: `Mai Anh Thư ${run}`, dateOfBirth: bornYearsAgo(14) }),
      guardians: [{ id: guardianId, fullName: "Kẻ Lạ", relationship: "Bố", phone: "0903111222" }],
    });
    expect(foreign).toEqual({ ok: false, reason: "not_found" });
  });

  it("deactivates the account on dropping out and reopens it on return", async () => {
    const created = await newStudent(`Bùi Thanh Tâm ${run}`, 20);
    const student = await signIn(accounts, {
      username: created.username,
      password: created.temporaryPassword,
    });
    expect(student.ok).toBe(true);
    if (!student.ok) return;

    expect(
      await changeStudentStatus(deps, staff, {
        studentId: created.studentId,
        to: "DROPPED",
        reason: " ",
      }),
    ).toEqual({ ok: false, reason: "reason_required" });
    expect(
      await changeStudentStatus(deps, staff, {
        studentId: created.studentId,
        to: "STUDYING",
        reason: "",
      }),
    ).toEqual({ ok: false, reason: "not_allowed" });

    const dropped = await changeStudentStatus(deps, staff, {
      studentId: created.studentId,
      to: "DROPPED",
      reason: "Chuyển nhà",
    });
    expect(dropped).toEqual({ ok: true, accountChange: "deactivated" });
    const ended = await db.student.findUniqueOrThrow({
      where: { id: created.studentId },
      select: { status: true, endedAt: true, user: { select: { status: true } } },
    });
    expect(ended.status).toBe("DROPPED");
    expect(ended.endedAt).not.toBeNull();
    expect(ended.user?.status).toBe("DEACTIVATED");
    // [VI] Phiên đang mở bị thu hồi ngay. / [EN] The open session is revoked at once.
    expect(await resolveSession(accounts, student.token, { touch: false })).toEqual({
      status: "ended",
      reason: "ACCOUNT_DEACTIVATED",
    });

    const back = await changeStudentStatus(deps, staff, {
      studentId: created.studentId,
      to: "STUDYING",
      reason: "",
    });
    expect(back).toEqual({ ok: true, accountChange: "reactivated" });
    const reopened = await db.student.findUniqueOrThrow({
      where: { id: created.studentId },
      select: {
        endedAt: true,
        user: { select: { status: true } },
        statusChanges: { select: { toStatus: true, reason: true }, orderBy: { changedAt: "asc" } },
      },
    });
    expect(reopened.endedAt).toBeNull();
    expect(reopened.user?.status).toBe("ACTIVE");
    expect(reopened.statusChanges).toEqual([
      { toStatus: "STUDYING", reason: null },
      { toStatus: "DROPPED", reason: "Chuyển nhà" },
      { toStatus: "STUDYING", reason: null },
    ]);
    const audit = (await auditFor(created.studentId)).filter(
      (row) => row.action === "student.statusChanged",
    );
    expect(audit.map((row) => row.metadata)).toEqual([
      { from: "STUDYING", to: "DROPPED", withReason: true, accountChange: "deactivated" },
      { from: "DROPPED", to: "STUDYING", withReason: false, accountChange: "reactivated" },
    ]);
  });

  it("returns a minor without consent to awaiting consent, not active", async () => {
    const created = await newStudent(`Kim Bảo Ngọc ${run}`, 12);
    await changeStudentStatus(deps, staff, {
      studentId: created.studentId,
      to: "COMPLETED",
      reason: "",
    });
    const back = await changeStudentStatus(deps, staff, {
      studentId: created.studentId,
      to: "STUDYING",
      reason: "",
    });
    expect(back).toEqual({ ok: true, accountChange: "reactivated" });
    const user = await db.user.findUniqueOrThrow({
      where: { id: created.userId },
      select: { status: true },
    });
    expect(user.status).toBe("PENDING_CONSENT");
  });

  it("shows the student their own profile", async () => {
    const created = await newStudent(`Châu Mỹ Linh ${run}`, 20);
    const signed = await signIn(accounts, {
      username: created.username,
      password: created.temporaryPassword,
    });
    if (!signed.ok) throw new Error("sign-in failed");
    const mine = await myStudentProfile(deps, signed.session);
    expect(mine?.id).toBe(created.studentId);
    expect(mine?.code).toBe(created.studentCode);
    expect(await myStudentProfile(deps, staff)).toBeNull();
  });
});
