/**
 * [VI] Test tích hợp đăng ký học và danh sách chờ (G2B-05) với Postgres + Redis thật: GV bị chặn; một thao tác tạo hồ sơ
 *      HV (họ tên, SĐT, email từ lead, trình độ từ lần test), tài khoản, xếp vào lớp còn chỗ, đánh dấu lead "Đã đăng ký"
 *      và gắn HV; chuyển lần hai bị chặn; lớp đã đầy thì vào danh sách chờ (dòng chờ của lead chuyển sang HV, không
 *      trùng); lớp còn chỗ không nhận danh sách chờ; HV rời lớp thì người đưa vào danh sách được báo (không tên người);
 *      xếp người chờ vào lớp; HV dưới 18 tuổi thiếu phụ huynh bị từ chối. Dữ liệu riêng, dọn sạch.
 * [EN] Enrolment and waiting-list integration tests (G2B-05) against real Postgres + Redis: teachers are blocked; one
 *      action creates the student profile (name, phone, email from the lead, level from the test), the account, the
 *      class seat, marks the lead enrolled and links it; a second conversion is refused; a full class waitlists (the
 *      lead's waiting row moves to the student without duplicates); a class with seats refuses waitlisting; when a
 *      student leaves, whoever listed people is told (no names); a waiting student is admitted; an under-18 student
 *      without a guardian is refused. Own data, cleaned up.
 * @req Q, 3A, 3D
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, getRedis, transactionRunner, type DbClient } from "../kernel/runtime";
import { createMemorySmsSender } from "../kernel/sms";
import { createRedisConsentOtpStore } from "../students";
import {
  admitFromWaitlist,
  classWaitlist,
  convertLead,
  enrolOverview,
  LEADS_CONSUMERS,
  waitlistLead,
  type EnrolDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!hasInfra)("lead enrolment and waiting list (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: EnrolDeps;
  let staff: SessionView;
  let teacher: SessionView;
  const users: string[] = [];
  const studentUsers: string[] = [];
  let courseId = "";
  const classes = { open: "", full: "" };
  const leads = { first: "", second: "", minor: "" };
  const phone = `09${String(randomInt(10_000_000, 99_999_999))}`;
  let seq = 0;

  async function newUser(role: "STAFF" | "TEACHER") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `dk${run}.${String(seq)}`,
        displayName: `Người thử đăng ký ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newClass(name: string, max: number, enrolled: number) {
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const now = Date.now();
    return (
      await db.class.create({
        data: {
          branchId,
          courseId,
          name: `${name} ${run}`,
          mode: "ONLINE",
          startsOn: new Date(now + 10 * DAY_MS),
          endsOn: new Date(now + 100 * DAY_MS),
          minStudents: 1,
          maxStudents: max,
          enrolledCount: enrolled,
          tuitionVnd: 3_000_000,
          createdById: staff.user.id,
        },
      })
    ).id;
  }

  async function newLead(fullName: string, extra: { phone?: string; email?: string } = {}) {
    const now = new Date();
    return (
      await db.lead.create({
        data: {
          fullName,
          phone: extra.phone ?? null,
          email: extra.email ?? null,
          source: "WEBSITE",
          need: "HSK",
          status: "TRIED",
          consentAt: now,
          consentMethod: "ONLINE_FORM",
          lastContactAt: now,
          createdById: staff.user.id,
        },
      })
    ).id;
  }

  const input = (username: string, dateOfBirth = "2000-03-15") => ({
    dateOfBirth,
    username,
    classId: "",
    guardianName: "",
    guardianRelationship: "",
    guardianPhone: "",
  });

  beforeAll(async () => {
    db = getDb();
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const base = { db, transact: transactionRunner(db), now: () => new Date() };
    deps = {
      leads: base,
      classes: base,
      students: {
        ...base,
        files: createMemoryFileStore(),
        sms: createMemorySmsSender(),
        otp: createRedisConsentOtpStore(await getRedis()),
        appUrl: "http://localhost:3000",
      },
    };
    staff = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    courseId = (
      await db.course.create({
        data: {
          code: `DK${String(randomInt(1000, 9999))}`,
          name: `Khóa đăng ký ${run}`,
          level: "HSK2",
          sessionCount: 24,
          sessionMinutes: 90,
          createdById: staff.user.id,
        },
      })
    ).id;
    classes.open = await newClass("Lớp còn chỗ", 3, 0);
    classes.full = await newClass("Lớp đã đầy", 1, 1);
    leads.first = await newLead(`Lê Đăng Ký ${run}`, {
      phone,
      email: `dang.ky.${run}@example.com`,
    });
    leads.second = await newLead(`Mai Chờ Lớp ${run}`, { email: `cho.lop.${run}@example.com` });
    leads.minor = await newLead(`Bé Nhỏ Tuổi ${run}`, { email: `nho.tuoi.${run}@example.com` });
    await db.placementTest.create({
      data: {
        leadId: leads.first,
        listening: 30,
        recommendedLevel: "HSK2",
        testedAt: new Date(),
        testerId: staff.user.id,
      },
    });
  });

  afterAll(async () => {
    const classIds = Object.values(classes).filter(Boolean);
    const enrollments = await db.enrollment.findMany({
      where: { classId: { in: classIds } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [...classIds, ...enrollments.map((row) => row.id)] } },
    });
    await db.enrollment.deleteMany({ where: { classId: { in: classIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.lead.deleteMany({ where: { createdById: { in: users } } });
    await db.notification.deleteMany({ where: { userId: { in: users } } });
    await db.guardian.deleteMany({ where: { student: { userId: { in: studentUsers } } } });
    await db.student.deleteMany({ where: { userId: { in: studentUsers } } });
    await db.user.deleteMany({ where: { id: { in: [...studentUsers, ...users] } } });
  });

  it("blocks teachers", async () => {
    expect(await convertLead(deps, teacher, leads.first, input("x"))).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await enrolOverview(deps.leads, teacher, leads.first)).toBeNull();
  });

  it("offers classes, matching level first, and a free username", async () => {
    const overview = await enrolOverview(deps.leads, staff, leads.first);
    expect(overview?.convertible).toBe(true);
    expect(overview?.suggestedUsername).toMatch(/^[a-z0-9.]+$/);
    const ours = overview?.classes.filter((row) => Object.values(classes).includes(row.classId));
    expect(ours?.map((row) => [row.levelMatch, row.seatsLeft])).toEqual(
      expect.arrayContaining([
        [true, 3],
        [true, 0],
      ]),
    );
  });

  it("refuses waitlisting into a class with seats, accepts a full one once", async () => {
    expect(await waitlistLead(deps.leads, staff, leads.second, classes.open)).toEqual({
      ok: false,
      reason: "has_seats",
    });
    const joined = await waitlistLead(deps.leads, staff, leads.second, classes.full);
    expect(joined.ok).toBe(true);
    expect(await waitlistLead(deps.leads, staff, leads.second, classes.full)).toEqual({
      ok: false,
      reason: "duplicate",
    });
  });

  it("converts a lead in one action: profile, account, class, link", async () => {
    const overview = await enrolOverview(deps.leads, staff, leads.first);
    const result = await convertLead(deps, staff, leads.first, {
      ...input(overview?.suggestedUsername ?? ""),
      classId: classes.open,
    });
    if (!result.ok) throw new Error(JSON.stringify(result));
    expect(result).toMatchObject({
      placement: "enrolled",
      recruiting: true,
      pendingConsent: false,
      classFailure: null,
    });
    expect(result.temporaryPassword.length).toBeGreaterThan(8);
    const student = await db.student.findUniqueOrThrow({ where: { id: result.studentId } });
    if (student.userId) studentUsers.push(student.userId);
    expect(student).toMatchObject({
      fullName: `Lê Đăng Ký ${run}`,
      phone,
      email: `dang.ky.${run}@example.com`,
      level: "HSK2",
    });
    const lead = await db.lead.findUniqueOrThrow({ where: { id: leads.first } });
    expect(lead).toMatchObject({ status: "ENROLLED", studentId: result.studentId });
    expect(
      await db.enrollment.count({ where: { classId: classes.open, studentId: result.studentId } }),
    ).toBe(1);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "lead.converted", resourceId: leads.first },
    });
    expect(audit.metadata).toEqual({
      studentId: result.studentId,
      classId: classes.open,
      placement: "enrolled",
    });
    expect(await convertLead(deps, staff, leads.first, input("khac"))).toEqual({
      ok: false,
      reason: "already_enrolled",
    });
  });

  it("waitlists a full class and moves the lead's waiting row to the student", async () => {
    const overview = await enrolOverview(deps.leads, staff, leads.second);
    const result = await convertLead(deps, staff, leads.second, {
      ...input(overview?.suggestedUsername ?? ""),
      classId: classes.full,
    });
    if (!result.ok) throw new Error(JSON.stringify(result));
    const student = await db.student.findUniqueOrThrow({ where: { id: result.studentId } });
    if (student.userId) studentUsers.push(student.userId);
    expect(result.placement).toBe("waitlisted");
    const view = await classWaitlist(deps.leads, staff, classes.full);
    expect(view?.items).toHaveLength(1);
    expect(view?.items[0]).toMatchObject({
      kind: "student",
      studentId: result.studentId,
      name: `Mai Chờ Lớp ${run}`,
    });
  });

  it("tells staff when a seat frees, then admits the waiting student", async () => {
    await db.class.update({ where: { id: classes.full }, data: { enrolledCount: 0 } });
    const consumer = LEADS_CONSUMERS[0];
    const eventId = crypto.randomUUID();
    await db.$transaction((tx) =>
      consumer.handle(tx, {
        eventId,
        type: "enrollment.removed",
        version: 1,
        aggregateId: crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        actor: { kind: "user", id: staff.user.id },
        correlationId: eventId,
        payload: {
          enrollmentId: crypto.randomUUID(),
          classId: classes.full,
          studentId: crypto.randomUUID(),
          userId: staff.user.id,
          reason: "withdrawn",
        },
      }),
    );
    const notices = await db.notification.findMany({ where: { userId: staff.user.id } });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.title).toBe(`Lớp Lớp đã đầy ${run} vừa có chỗ trống`);
    expect(notices[0]?.body).not.toContain("Mai Chờ Lớp");

    const view = await classWaitlist(deps.leads, staff, classes.full);
    const entry = view?.items[0];
    if (!entry) throw new Error("missing entry");
    expect(await admitFromWaitlist(deps, staff, entry.id)).toEqual({
      ok: true,
      classId: classes.full,
    });
    expect((await classWaitlist(deps.leads, staff, classes.full))?.items).toEqual([]);
    expect(
      await db.enrollment.count({
        where: { classId: classes.full, studentId: entry.studentId ?? "" },
      }),
    ).toBe(1);
  });

  it("refuses an under-18 student without a guardian", async () => {
    const result = await convertLead(deps, staff, leads.minor, input(`be${run}`, "2015-06-01"));
    expect(result).toMatchObject({
      ok: false,
      reason: "account",
      failure: { reason: "guardian_required" },
    });
    const lead = await db.lead.findUniqueOrThrow({ where: { id: leads.minor } });
    expect(lead.status).toBe("TRIED");
  });
});
