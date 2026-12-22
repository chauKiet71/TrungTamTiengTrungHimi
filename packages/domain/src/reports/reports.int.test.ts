/**
 * [VI] Test tích hợp báo cáo (G6-03) với Postgres thật: GV không có dashboard; Giáo vụ có dashboard nhưng không có phần
 *      tài chính (không lộ doanh thu); Chủ TT có đủ 6 tháng tiền và lương tháng trước; chuyên cần 30 ngày đếm đúng (dùng
 *      tháng 5/2033 để không lẫn dữ liệu khác); nhật ký hệ thống chỉ Chủ TT đọc được, lọc theo tiền tố hành động, có tên
 *      người làm và metadata rút gọn.
 * [EN] Report integration tests (G6-03) against a real Postgres: teachers get no dashboard; staff get one without the
 *      finance part (no revenue leaks); owners get 6 months of money and last month's pay; 30-day attendance counts
 *      correctly (May 2033 keeps other data out); only owners read the system log, filtered by action prefix, with the
 *      actor's name and flattened metadata.
 * @req 3L, 3M, 7
 */
import { recordAudit } from "@ttt/audit";
import { hashPassword } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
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
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createTeacherAccount, type TeachersDeps } from "../teachers";
import { auditTrail, parseAuditFilter, reportDashboard, type ReportsDeps } from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");

describe.skipIf(!hasInfra)("reports (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let owner: SessionView;
  let teacher: SessionView;
  let may2033: ReportsDeps;
  let live: ReportsDeps;
  const users: string[] = [];
  const students: string[] = [];
  let classId = "";
  let courseId = "";

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  beforeAll(async () => {
    db = getDb();
    const base = { db, transact: transactionRunner(db) };
    may2033 = { ...base, now: () => new Date("2033-05-20T03:00:00Z") };
    live = { ...base, now: () => new Date() };
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    accounts = {
      ...base,
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const staffUser = await db.user.create({
      data: {
        username: `bc${run}.staff`,
        displayName: "Giáo vụ Báo cáo",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STAFF", branchId } },
      },
    });
    users.push(staffUser.id);
    staff = await signInAs(staffUser.username, PASSWORD);
    const ownerUser = await db.user.create({
      data: {
        username: `bc${run}.owner`,
        displayName: `Chủ Báo cáo ${run}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "OWNER", branchId: null } },
      },
    });
    users.push(ownerUser.id);
    owner = {
      ...staff,
      user: {
        ...staff.user,
        id: ownerUser.id,
        roles: ["OWNER"],
        grants: [{ role: "OWNER", branchId: null }],
      },
    };
    const teacherDeps: TeachersDeps = {
      ...base,
      now: () => new Date(),
      files: createMemoryFileStore(),
    };
    const created = await createTeacherAccount(teacherDeps, staff, {
      fullName: "Cô Báo cáo",
      username: `bc${run}.gv`,
      branchId,
    });
    if (!created.ok) throw new Error(`teacher failed: ${created.reason}`);
    users.push(created.userId);
    teacher = await signInAs(created.username, created.temporaryPassword);

    courseId = (
      await db.course.create({
        data: {
          code: `BC-${run.toUpperCase()}`,
          name: "Khóa báo cáo thử",
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: ownerUser.id,
        },
      })
    ).id;
    classId = (
      await db.class.create({
        data: {
          branchId,
          courseId,
          name: `Lớp báo cáo ${run}`,
          mode: "ONLINE",
          startsOn: new Date(Date.UTC(2033, 3, 1)),
          endsOn: new Date(Date.UTC(2033, 7, 30)),
          minStudents: 1,
          maxStudents: 10,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          createdById: ownerUser.id,
        },
      })
    ).id;
    const startsAt = new Date("2033-05-10T11:30:00Z");
    const session = await db.classSession.create({
      data: {
        classId,
        lessonNo: 1,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 90 * 60_000),
        teacherId: created.teacherId,
        online: true,
      },
    });
    for (const [index, status] of (["PRESENT", "LATE", "EXCUSED", "ABSENT"] as const).entries()) {
      const student = await db.student.create({
        data: {
          code: `BC${run.toUpperCase()}${String(index)}`,
          fullName: `Học viên báo cáo ${String(index)}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      });
      students.push(student.id);
      await db.attendanceRecord.create({
        data: {
          sessionId: session.id,
          studentId: student.id,
          status,
          recordedById: created.userId,
          recordedAt: startsAt,
        },
      });
    }
    await recordAudit(db, {
      actor: { kind: "user", userId: ownerUser.id, role: "OWNER" },
      action: `reportstest${run}.checked`,
      resource: { type: "Report", id: classId },
      metadata: { n: 1, nested: { skip: true } },
    });
  });

  afterAll(async () => {
    await db.classSession.deleteMany({ where: { classId } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("GV không có dashboard / teachers get no dashboard", async () => {
    expect(await reportDashboard(may2033, teacher)).toBeNull();
  });

  it("Giáo vụ có dashboard nhưng không có tài chính / staff get no finance part", async () => {
    const board = await reportDashboard(may2033, staff);
    expect(board).not.toBeNull();
    expect(board?.finance).toBeNull();
    expect(JSON.stringify(board)).not.toMatch(/collectedVnd|refundedVnd|netVnd/);
    expect(board?.students.STUDYING).toBeGreaterThanOrEqual(4);
    expect(board?.debt.outstandingVnd).toBeGreaterThanOrEqual(0);
  });

  it("chuyên cần 30 ngày và sĩ số lớp / 30-day attendance and class sizes", async () => {
    const board = await reportDashboard(may2033, owner);
    // [VI] Có mặt + muộn = 2/4; vắng có phép vẫn tính vắng. / [EN] Present + late = 2/4; excused still counts absent.
    expect(board?.attendance).toMatchObject({
      rate: 50,
      sessions: 1,
      counts: { present: 1, late: 1, excused: 1, absent: 1, total: 4 },
    });
    const row = board?.classes.rows.find((item) => item.classId === classId);
    expect(row).toMatchObject({ maxStudents: 10, rate: 50 });
  });

  it("Chủ TT có 6 tháng tiền và lương tháng trước / owners get 6 months and last month's pay", async () => {
    const finance = (await reportDashboard(may2033, owner))?.finance;
    expect(finance?.months.map((row) => row.month.toISOString().slice(0, 7))).toEqual([
      "2032-12",
      "2033-01",
      "2033-02",
      "2033-03",
      "2033-04",
      "2033-05",
    ]);
    for (const row of finance?.months ?? []) {
      expect(row.netVnd).toBe(row.collectedVnd - row.refundedVnd);
    }
    expect(finance?.payroll).toMatchObject({ closed: false });
    expect(finance?.payroll?.month.toISOString().slice(0, 7)).toBe("2033-04");
  });

  it("nhật ký chỉ Chủ TT đọc, lọc theo hành động / only owners read the log, filtered by action", async () => {
    const filter = parseAuditFilter({ days: "1", action: `reportstest${run}.` });
    expect(await auditTrail(live, staff, filter)).toBeNull();
    expect(await auditTrail(live, teacher, filter)).toBeNull();
    const trail = await auditTrail(live, owner, filter);
    expect(trail?.total).toBe(1);
    expect(trail?.rows[0]).toMatchObject({
      actorName: `Chủ Báo cáo ${run}`,
      actorRole: "OWNER",
      system: false,
      action: `reportstest${run}.checked`,
      resourceType: "Report",
      details: [["n", "1"]],
    });
  });
});
