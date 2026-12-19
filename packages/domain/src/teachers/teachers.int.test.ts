/**
 * [VI] Test tích hợp module teachers (G2-02) với Postgres thật: tạo tài khoản GV kèm hồ sơ, Giáo vụ KHÔNG nhận được dữ
 *      liệu lương ở bất kỳ đường nào (danh sách, hồ sơ, đặt lương) và không mở được file hợp đồng, GV chỉ xem hồ sơ
 *      của mình (kể cả lương), hợp đồng bắt buộc điều khoản không lôi kéo HV, mở file ghi audit, nghỉ việc thì đăng
 *      xuất ngay. Mỗi lần chạy tạo dữ liệu riêng rồi xóa (audit chỉ ghi thêm nên giữ lại).
 * [EN] Integration tests for the teachers module (G2-02) against a real Postgres: teacher accounts come with a profile,
 *      staff NEVER receive pay data on any path (list, profile, setting pay) and cannot open contract files, teachers
 *      only see their own profile (pay included), contracts need the no-poaching clause, file openings are audited,
 *      leaving signs the teacher out at once. Each run creates its own data and deletes it (audit rows stay).
 * @req 3C, 7, 1, 5, 9
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  resolveSession,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { createMemoryFileStore, type MemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  addContract,
  addQualification,
  attachTeacherProfile,
  changeTeacherStatus,
  contractFileLink,
  createTeacherAccount,
  listTeachers,
  myTeacherProfile,
  qualificationFileLink,
  removeQualification,
  searchTeachers,
  setPayRate,
  teacherProfile,
  updateTeacherProfile,
  type ContractInput,
  type TeachersDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const PDF = new TextEncoder().encode("%PDF-1.7 hop dong thu");
const iso = (date: Date) => date.toISOString().slice(0, 10);

describe.skipIf(!hasInfra)("teachers (integration)", () => {
  let db: DbClient;
  let deps: TeachersDeps;
  let files: MemoryFileStore;
  let accounts: AccountsDeps;
  let owner: SessionView;
  let staff: SessionView;
  let student: SessionView;
  let branchId: string;
  const users: string[] = [];
  let seq = 0;

  async function sessionAs(role: "OWNER" | "STAFF" | "STUDENT"): Promise<SessionView> {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `t${run}.${String(seq)}`,
        displayName: `Thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    return signInAs(user.username, PASSWORD);
  }

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newTeacher(fullName: string) {
    seq += 1;
    const created = await createTeacherAccount(deps, staff, {
      fullName,
      username: `gv${run}.${String(seq)}`,
      branchId,
    });
    if (!created.ok) throw new Error(`create failed: ${created.reason}`);
    users.push(created.userId);
    return created;
  }

  function contractInput(overrides: Partial<ContractInput> = {}): ContractInput {
    return {
      kind: "PART_TIME",
      startsOn: "2026-01-01",
      endsOn: "",
      nonSolicitation: true,
      note: "",
      ...overrides,
    };
  }

  async function auditFor(teacherId: string) {
    return db.auditLog.findMany({
      where: { resourceType: "Teacher", resourceId: teacherId },
      orderBy: { occurredAt: "asc" },
      select: { action: true, actorId: true, metadata: true },
    });
  }

  beforeAll(async () => {
    db = getDb();
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    files = createMemoryFileStore();
    deps = { db, transact: transactionRunner(db), files, now: () => new Date() };
    owner = await sessionAs("OWNER");
    staff = await sessionAs("STAFF");
    student = await sessionAs("STUDENT");
  });

  afterAll(async () => {
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("creates the account and the profile together, searchable without accents", async () => {
    const created = await newTeacher(`Trần Thị Ngọc Ánh ${run}`);
    const row = await db.teacher.findUniqueOrThrow({
      where: { id: created.teacherId },
      select: { userId: true, branchId: true, searchName: true, fullName: true },
    });
    expect(row).toEqual({
      userId: created.userId,
      branchId,
      searchName: `tran thi ngoc anh ${run}`,
      fullName: `Trần Thị Ngọc Ánh ${run}`,
    });
    const hits = await searchTeachers(deps, staff, `ngoc anh ${run}`);
    expect(hits.map((hit) => hit.id)).toEqual([created.teacherId]);
    expect(await searchTeachers(deps, student, `ngoc anh ${run}`)).toEqual([]);
    expect((await auditFor(created.teacherId)).map((entry) => entry.action)).toEqual([
      "teacher.created",
    ]);
  });

  it("never gives staff any pay data, on any path", async () => {
    const created = await newTeacher(`Lê Văn Bình ${run}`);
    // [VI] Giáo vụ không đặt được lương. / [EN] Staff cannot set pay.
    expect(
      await setPayRate(deps, staff, {
        teacherId: created.teacherId,
        rate: { unit: "HOUR", amount: "200.000", effectiveFrom: "2026-01-01", note: "" },
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
    const set = await setPayRate(deps, owner, {
      teacherId: created.teacherId,
      rate: { unit: "HOUR", amount: "200.000", effectiveFrom: "2026-01-01", note: "" },
    });
    expect(set).toEqual({ ok: true, replaced: false });

    const staffView = await teacherProfile(deps, staff, created.teacherId);
    expect(staffView.ok).toBe(true);
    if (!staffView.ok) return;
    expect(staffView.profile).not.toHaveProperty("pay");
    expect(staffView.profile.can).toMatchObject({ canManage: true, canSetPay: false });
    expect(JSON.stringify(staffView.profile)).not.toContain("200000");

    const staffList = await listTeachers(deps, staff, { search: `binh ${run}` });
    expect(staffList.ok && staffList.showsPay).toBe(false);
    expect(staffList.ok && staffList.rows[0]).not.toHaveProperty("payRate");
    expect(JSON.stringify(staffList)).not.toContain("200000");

    const ownerList = await listTeachers(deps, owner, { search: `binh ${run}` });
    expect(ownerList.ok && ownerList.rows[0]?.payRate).toEqual({ unit: "HOUR", amountVnd: 200000 });
    const ownerView = await teacherProfile(deps, owner, created.teacherId);
    expect(ownerView.ok && ownerView.profile.pay?.current?.amountVnd).toBe(200000);
  });

  it("replaces a rate on the same date and audits old and new amounts", async () => {
    const created = await newTeacher(`Phan Thu Hà ${run}`);
    const rate = { unit: "SESSION", amount: "2.000.000", effectiveFrom: "2026-02-01", note: "" };
    await setPayRate(deps, owner, { teacherId: created.teacherId, rate });
    const fixed = await setPayRate(deps, owner, {
      teacherId: created.teacherId,
      rate: { ...rate, amount: "200.000" },
    });
    expect(fixed).toEqual({ ok: true, replaced: true });
    const view = await teacherProfile(deps, owner, created.teacherId);
    expect(view.ok && view.profile.pay?.history.map((r) => r.amountVnd)).toEqual([200000]);
    const entries = (await auditFor(created.teacherId)).filter(
      (entry) => entry.action === "teacher.payRateSet",
    );
    expect(entries.at(-1)?.metadata).toMatchObject({
      amountVnd: 200000,
      previous: { unit: "SESSION", amountVnd: 2000000 },
    });
  });

  it("shows teachers only their own profile, pay included", async () => {
    const mine = await newTeacher(`Đỗ Minh Khang ${run}`);
    const other = await newTeacher(`Vũ Hải Yến ${run}`);
    await setPayRate(deps, owner, {
      teacherId: mine.teacherId,
      rate: { unit: "HOUR", amount: "250000", effectiveFrom: "2026-01-01", note: "" },
    });
    const teacher = await signInAs(mine.username, mine.temporaryPassword);
    const own = await myTeacherProfile(deps, teacher);
    expect(own?.id).toBe(mine.teacherId);
    expect(own?.pay?.current?.amountVnd).toBe(250000);
    expect(own?.can).toMatchObject({ isSelf: true, canManage: false, canSetPay: false });
    expect(await teacherProfile(deps, teacher, other.teacherId)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await teacherProfile(deps, student, mine.teacherId)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await listTeachers(deps, teacher, {})).toEqual({ ok: false, reason: "forbidden" });
  });

  it("stores contracts only with the clause, opens them for owner and teacher only, audited", async () => {
    const created = await newTeacher(`Hồ Thanh Tâm ${run}`);
    expect(
      await addContract(deps, staff, {
        teacherId: created.teacherId,
        contract: contractInput(),
        file: PDF,
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(
      await addContract(deps, owner, {
        teacherId: created.teacherId,
        contract: contractInput({ nonSolicitation: false }),
        file: PDF,
      }),
    ).toEqual({ ok: false, reason: "invalid", errors: { nonSolicitation: "required" } });
    expect(
      await addContract(deps, owner, {
        teacherId: created.teacherId,
        contract: contractInput(),
        file: new TextEncoder().encode("<html>"),
      }),
    ).toEqual({ ok: false, reason: "file_type" });
    const before = files.objects.size;
    const added = await addContract(deps, owner, {
      teacherId: created.teacherId,
      contract: contractInput(),
      file: PDF,
    });
    if (!added.ok) throw new Error(added.reason);
    expect(files.objects.size).toBe(before + 1);

    // [VI] Giáo vụ thấy tình trạng hợp đồng nhưng không mở được file. / [EN] Staff see the status but not the file.
    const staffView = await teacherProfile(deps, staff, created.teacherId);
    expect(staffView.ok && staffView.profile.currentContract?.state).toBe("active");
    expect(staffView.ok && staffView.profile.can.canOpenContract).toBe(false);
    expect(JSON.stringify(staffView)).not.toContain("teachers/");
    expect(
      await contractFileLink(deps, staff, { teacherId: created.teacherId, contractId: added.id }),
    ).toEqual({ ok: false, reason: "not_found" });

    const ownerLink = await contractFileLink(deps, owner, {
      teacherId: created.teacherId,
      contractId: added.id,
    });
    expect(ownerLink.ok && ownerLink.url).toMatch(/^memory:\/\/teachers\/.+\/contracts\/.+\.pdf$/);
    const teacher = await signInAs(created.username, created.temporaryPassword);
    const teacherLink = await contractFileLink(deps, teacher, {
      teacherId: created.teacherId,
      contractId: added.id,
    });
    expect(teacherLink.ok).toBe(true);

    const actions = (await auditFor(created.teacherId)).map((entry) => entry.action);
    expect(actions.filter((action) => action === "teacher.documentViewed")).toHaveLength(2);
    expect(actions).toContain("teacher.contractAdded");
  });

  it("adds and removes qualifications with optional scans", async () => {
    const created = await newTeacher(`Mai Anh Thư ${run}`);
    const qualification = {
      kind: "HSK",
      title: "HSK 6",
      level: "275/300",
      issuer: "",
      issuedOn: "2022-06-01",
      expiresOn: "",
    };
    const plain = await addQualification(deps, staff, {
      teacherId: created.teacherId,
      qualification,
      file: null,
    });
    const scanned = await addQualification(deps, staff, {
      teacherId: created.teacherId,
      qualification: { ...qualification, kind: "HSKK", title: "HSKK Cao cấp" },
      file: PDF,
    });
    if (!plain.ok || !scanned.ok) throw new Error("add failed");
    const view = await teacherProfile(deps, staff, created.teacherId);
    expect(view.ok && view.profile.qualifications.map((q) => [q.title, q.hasFile])).toEqual([
      ["HSK 6", false],
      ["HSKK Cao cấp", true],
    ]);
    const link = await qualificationFileLink(deps, staff, {
      teacherId: created.teacherId,
      qualificationId: scanned.id,
    });
    expect(link.ok).toBe(true);
    expect(
      await qualificationFileLink(deps, student, {
        teacherId: created.teacherId,
        qualificationId: scanned.id,
      }),
    ).toEqual({ ok: false, reason: "not_found" });

    const size = files.objects.size;
    expect(
      await removeQualification(deps, staff, {
        teacherId: created.teacherId,
        qualificationId: scanned.id,
      }),
    ).toEqual({ ok: true });
    expect(files.objects.size).toBe(size - 1);
  });

  it("edits the profile, renames the account and audits field names only", async () => {
    const created = await newTeacher(`Ngô Bảo Châu ${run}`);
    const invalid = await updateTeacherProfile(deps, staff, {
      teacherId: created.teacherId,
      profile: { fullName: "N", phone: "123", email: "", specialization: "", startedOn: "" },
    });
    expect(invalid).toEqual({
      ok: false,
      reason: "invalid",
      errors: { fullName: "too_short", phone: "invalid" },
    });
    const saved = await updateTeacherProfile(deps, staff, {
      teacherId: created.teacherId,
      profile: {
        fullName: `Ngô Bảo Ngọc ${run}`,
        phone: "0912 345 678",
        email: "",
        specialization: "Luyện nói",
        startedOn: iso(new Date()),
      },
    });
    expect(saved).toEqual({ ok: true });
    const user = await db.user.findUniqueOrThrow({
      where: { id: created.userId },
      select: { displayName: true },
    });
    expect(user.displayName).toBe(`Ngô Bảo Ngọc ${run}`);
    const entry = (await auditFor(created.teacherId)).find((e) => e.action === "teacher.updated");
    expect(entry?.metadata).toEqual({
      fields: ["fullName", "phone", "specialization", "startedOn"],
    });
    expect(JSON.stringify(entry)).not.toContain("0912345678");
  });

  it("signs a teacher out at once when they leave, and reopens the account on return", async () => {
    const created = await newTeacher(`Tạ Quang Huy ${run}`);
    const signedIn = await signIn(accounts, {
      username: created.username,
      password: created.temporaryPassword,
    });
    if (!signedIn.ok) throw new Error(signedIn.reason);
    const left = await changeTeacherStatus(deps, staff, {
      teacherId: created.teacherId,
      to: "LEFT",
    });
    expect(left).toEqual({ ok: true, accountChange: "deactivated" });
    const ended = await resolveSession(accounts, signedIn.token, { touch: false });
    expect(ended).toMatchObject({ status: "ended", reason: "ACCOUNT_DEACTIVATED" });
    const row = await db.teacher.findUniqueOrThrow({
      where: { id: created.teacherId },
      select: { status: true, leftAt: true },
    });
    expect(row.status).toBe("LEFT");
    expect(row.leftAt).not.toBeNull();

    expect(
      await changeTeacherStatus(deps, staff, { teacherId: created.teacherId, to: "LEFT" }),
    ).toEqual({ ok: false, reason: "same_status" });
    expect(
      await changeTeacherStatus(deps, staff, { teacherId: created.teacherId, to: "ACTIVE" }),
    ).toEqual({ ok: true, accountChange: "reactivated" });
    await expect(signInAs(created.username, created.temporaryPassword)).resolves.toBeTruthy();
  });

  it("adds a profile to a teacher account made before G2-02", async () => {
    seq += 1;
    const legacy = await db.user.create({
      data: {
        username: `cu${run}.${String(seq)}`,
        displayName: `GV cũ ${run}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "TEACHER", branchId } },
      },
    });
    users.push(legacy.id);
    const list = await listTeachers(deps, staff, {});
    expect(list.ok && list.withoutProfile.some((account) => account.id === legacy.id)).toBe(true);
    const attached = await attachTeacherProfile(deps, staff, { userId: legacy.id });
    expect(attached.ok).toBe(true);
    expect(await attachTeacherProfile(deps, staff, { userId: legacy.id })).toEqual({
      ok: false,
      reason: "already_exists",
    });
    expect(await attachTeacherProfile(deps, staff, { userId: staff.user.id })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});
