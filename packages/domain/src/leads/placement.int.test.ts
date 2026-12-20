/**
 * [VI] Test tích hợp test xếp lớp (G2B-03) với Postgres thật: GV bị chặn; Giáo vụ ghi điểm và trình độ, lead "Mới"
 *      sang "Đã test/học thử", audit chỉ có trình độ (không điểm, không ghi chú); gợi ý chỉ gồm lớp đúng trình độ, còn
 *      chỗ, chưa kết thúc (bỏ lớp đầy, lớp khác trình độ, lớp đã kết thúc, lớp đã hủy). Dữ liệu riêng, dọn sạch.
 * [EN] Placement test integration tests (G2B-03) against a real Postgres: teachers are blocked; staff record scores
 *      and a level, a "new" lead moves to "tried", the audit holds only the level (no scores, no note); suggestions
 *      include only classes at the level with seats and not over (full, other-level, ended and cancelled classes are
 *      left out). Own data, cleaned up.
 * @req Q, 7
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
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { createLead, placementOverview, recordPlacementTest, type LeadsDeps } from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!hasInfra)("placement tests (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: LeadsDeps;
  let staff: SessionView;
  let teacher: SessionView;
  let leadId = "";
  const users: string[] = [];
  const courseIds: string[] = [];
  const classIds: Record<string, string> = {};
  let seq = 0;

  async function newUser(role: "STAFF" | "TEACHER") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `xl${run}.${String(seq)}`,
        displayName: `Người thử xếp lớp ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newClass(
    key: string,
    courseId: string,
    over: {
      status?: "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED";
      full?: boolean;
      past?: boolean;
    },
  ) {
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const today = Date.now();
    const created = await db.class.create({
      data: {
        branchId,
        courseId,
        name: `Lớp xếp ${key} ${run}`,
        mode: "ONLINE",
        startsOn: new Date(today + (over.past ? -90 : 7) * DAY_MS),
        endsOn: new Date(today + (over.past ? -10 : 90) * DAY_MS),
        minStudents: 1,
        maxStudents: 2,
        enrolledCount: over.full ? 2 : 1,
        tuitionVnd: 3_000_000,
        status: over.status ?? "RECRUITING",
        ...(over.status === "CANCELLED" ? { cancelledAt: new Date() } : {}),
        ...(over.status === "ACTIVE" || over.status === "ENDED"
          ? { openedOn: new Date(today - 90 * DAY_MS) }
          : {}),
        ...(over.status === "ENDED" ? { endedOn: new Date(today - 10 * DAY_MS) } : {}),
        slots: { create: [{ weekday: 2, startMinute: 18 * 60 + 30, durationMinutes: 90 }] },
      },
    });
    classIds[key] = created.id;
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
    deps = { db, transact: transactionRunner(db), now: () => new Date() };
    staff = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    for (const level of ["HSK3", "HSK5"] as const) {
      const course = await db.course.create({
        data: {
          code: `XL${level}${String(randomInt(1000, 9999))}`,
          name: `Khóa xếp lớp ${level} ${run}`,
          level,
          sessionCount: 24,
          sessionMinutes: 90,
          createdById: staff.user.id,
        },
      });
      courseIds.push(course.id);
    }
    const [hsk3, hsk5] = courseIds as [string, string];
    await newClass("match", hsk3, {});
    await newClass("active", hsk3, { status: "ACTIVE" });
    await newClass("full", hsk3, { full: true });
    await newClass("ended", hsk3, { status: "ENDED", past: true });
    await newClass("cancelled", hsk3, { status: "CANCELLED" });
    await newClass("other", hsk5, {});
    const created = await createLead(deps, staff, {
      fullName: `Lead Xếp Lớp ${run}`,
      phone: `09${String(randomInt(10_000_000, 99_999_999))}`,
      email: "",
      birthYear: "",
      source: "REFERRAL",
      need: "HSK",
      preferredTime: "",
      note: "",
      assigneeId: "",
      consentMethod: "IN_PERSON",
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    leadId = created.leadId;
  });

  afterAll(async () => {
    await db.class.deleteMany({ where: { id: { in: Object.values(classIds) } } });
    await db.course.deleteMany({ where: { id: { in: courseIds } } });
    await db.lead.deleteMany({ where: { createdById: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("blocks teachers", async () => {
    expect(
      await recordPlacementTest(deps, teacher, leadId, {
        listening: "40",
        speaking: "",
        reading: "",
        writing: "",
        level: "HSK3",
        note: "",
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await placementOverview(deps, teacher, leadId)).toBeNull();
  });

  it("rejects a result without any score", async () => {
    expect(
      await recordPlacementTest(deps, staff, leadId, {
        listening: "",
        speaking: "",
        reading: "",
        writing: "",
        level: "HSK3",
        note: "",
      }),
    ).toEqual({ ok: false, reason: "invalid", errors: { listening: "no_score" } });
  });

  it("records a result, moves the lead to tried, audits only the level", async () => {
    const result = await recordPlacementTest(deps, staff, leadId, {
      listening: "42",
      speaking: "38",
      reading: "",
      writing: "",
      level: "HSK3",
      note: "Phát âm thanh điệu chưa chắc",
    });
    if (!result.ok) throw new Error(JSON.stringify(result));
    expect(result.movedTo).toBe("TRIED");
    const lead = await db.lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("TRIED");
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "lead.placementTested", resourceId: leadId },
    });
    expect(audit.metadata).toEqual({ level: "HSK3", testId: result.testId });
  });

  it("suggests open classes at the level with seats only", async () => {
    const overview = await placementOverview(deps, staff, leadId);
    if (!overview) throw new Error("missing overview");
    expect(overview.tests).toHaveLength(1);
    expect(overview.tests[0]).toMatchObject({
      level: "HSK3",
      average: 40,
      scores: { listening: 42, speaking: 38, reading: null, writing: null },
    });
    const ours = overview.classes
      .map((row) => row.classId)
      .filter((id) => Object.values(classIds).includes(id));
    expect(ours).toEqual([classIds.match, classIds.active]);
    const match = overview.classes.find((row) => row.classId === classIds.match);
    expect(match).toMatchObject({ seatsLeft: 1, status: "RECRUITING" });
    expect(match?.slots).toEqual([{ weekday: 2, startMinute: 1110, durationMinutes: 90 }]);
  });
});
