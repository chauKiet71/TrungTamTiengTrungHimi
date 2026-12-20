/**
 * [VI] Test tích hợp kết bạn (G3-05) trên DB thật: chỉ người chung lớp còn chạy, GV không mời HV nhỏ tuổi (HV với HV
 *      thì được), đồng ý thành bạn, mời ngược chiều thì thành bạn luôn, hủy kết bạn giữ lịch sử, chặn kết thúc quan hệ
 *      và chặn lời mời, Chủ TT hủy quan hệ (ghi audit) và đổi ngưỡng tuổi, người khác không làm được.
 * [EN] Friendship integration tests (G3-05) on a real DB: only people sharing a live class, teachers cannot invite
 *      minors (students may), accepting makes friends, a reverse request accepts at once, unfriending keeps history,
 *      blocking ends the friendship and stops requests, the owner revokes (audited) and sets the threshold, others
 *      cannot.
 * @req 4N, 5, 7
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
import {
  adminFriendships,
  answerFriendRequest,
  blockUser,
  cancelFriendRequest,
  directPairState,
  friendsOverview,
  minorAgeThreshold,
  revokeFriendship,
  sendFriendRequest,
  unblockUser,
  unfriend,
  updateAgeThreshold,
  type FriendshipsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!hasInfra)("friendships (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: FriendshipsDeps;
  let owner: SessionView;
  let teacherA: SessionView;
  let teacherB: SessionView;
  let adult: SessionView;
  let minor: SessionView;
  let elsewhere: SessionView;
  const users: string[] = [];
  const classIds: string[] = [];
  let courseId = "";
  let thresholdBefore = 16;
  let seq = 0;

  async function newUser(role: "OWNER" | "TEACHER" | "STUDENT", birth?: Date) {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `kb${run}.${String(seq)}`,
        displayName: `Người thử kết bạn ${run} ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    if (role === "TEACHER") {
      await db.teacher.create({
        data: { userId: user.id, branchId, fullName: `GV kết bạn ${String(seq)}` },
      });
    }
    if (role === "STUDENT") {
      await db.student.create({
        data: {
          userId: user.id,
          code: `K${run}${String(seq)}`,
          fullName: `HV kết bạn ${String(seq)}`,
          dateOfBirth: birth ?? new Date(Date.UTC(2000, 0, 1)),
          status: "STUDYING",
        },
      });
    }
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newClass(name: string, teacher: SessionView, students: SessionView[]) {
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const now = Date.now();
    const created = await db.class.create({
      data: {
        branchId,
        courseId,
        name,
        mode: "ONLINE",
        startsOn: new Date(now - 7 * DAY),
        endsOn: new Date(now + 90 * DAY),
        minStudents: 1,
        maxStudents: 10,
        tuitionVnd: 3_000_000,
        status: "ACTIVE",
        openedOn: new Date(now - 7 * DAY),
      },
    });
    classIds.push(created.id);
    const teacherId = (await db.teacher.findUniqueOrThrow({ where: { userId: teacher.user.id } }))
      .id;
    await db.classTeacher.create({ data: { classId: created.id, teacherId } });
    for (const student of students) {
      const studentId = (await db.student.findUniqueOrThrow({ where: { userId: student.user.id } }))
        .id;
      await db.enrollment.create({
        data: { classId: created.id, studentId, joinedOn: new Date(now - 7 * DAY) },
      });
    }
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
    thresholdBefore = await minorAgeThreshold(db);
    owner = await newUser("OWNER");
    teacherA = await newUser("TEACHER");
    teacherB = await newUser("TEACHER");
    adult = await newUser("STUDENT", new Date(Date.UTC(2000, 0, 1)));
    minor = await newUser("STUDENT", new Date(Date.now() - 12 * 365 * DAY));
    elsewhere = await newUser("STUDENT");
    const course = await db.course.create({
      data: {
        code: `KB${String(randomInt(1000, 9999))}`,
        name: `Khóa kết bạn ${run}`,
        level: "HSK1",
        sessionCount: 24,
        sessionMinutes: 90,
        createdById: owner.user.id,
      },
    });
    courseId = course.id;
    await newClass(`Lớp kết bạn A ${run}`, teacherA, [adult, minor]);
    await newClass(`Lớp kết bạn B ${run}`, teacherB, [elsewhere]);
  });

  afterAll(async () => {
    await db.friendshipSettings.upsert({
      where: { id: 1 },
      create: { id: 1, minorAgeThreshold: thresholdBefore },
      update: { minorAgeThreshold: thresholdBefore },
    });
    await db.userBlock.deleteMany({
      where: { OR: [{ blockerId: { in: users } }, { blockedId: { in: users } }] },
    });
    await db.friendRequest.deleteMany({ where: { fromUserId: { in: users } } });
    await db.friendship.deleteMany({ where: { userLowId: { in: users } } });
    await db.notification.deleteMany({ where: { userId: { in: users } } });
    await db.enrollment.deleteMany({ where: { classId: { in: classIds } } });
    await db.classTeacher.deleteMany({ where: { classId: { in: classIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.student.deleteMany({ where: { userId: { in: users } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("lists only people from live shared classes, with age limits shown", async () => {
    const view = await friendsOverview(deps, teacherA);
    const ids = new Map(view?.classmates.map((row) => [row.userId, row.state]));
    expect(ids.get(adult.user.id)).toBe("none");
    expect(ids.get(minor.user.id)).toBe("ageRestricted");
    expect(ids.has(elsewhere.user.id)).toBe(false);
    expect(ids.has(teacherB.user.id)).toBe(false);
    expect(await friendsOverview(deps, owner)).toBeNull();
  });

  it("refuses strangers, minors for teachers, and admins", async () => {
    expect(await sendFriendRequest(deps, adult, elsewhere.user.id)).toEqual({
      ok: false,
      reason: "notSharingClass",
    });
    expect(await sendFriendRequest(deps, teacherA, minor.user.id)).toEqual({
      ok: false,
      reason: "ageRestricted",
    });
    expect(await sendFriendRequest(deps, owner, adult.user.id)).toEqual({
      ok: false,
      reason: "notMember",
    });
  });

  it("sends, accepts and notifies; the pair becomes friends", async () => {
    const sent = await sendFriendRequest(deps, teacherA, adult.user.id);
    if (!sent.ok) throw new Error(JSON.stringify(sent));
    expect(sent.outcome).toBe("sent");
    expect(await sendFriendRequest(deps, teacherA, adult.user.id)).toEqual({
      ok: false,
      reason: "pending",
    });
    expect(await answerFriendRequest(deps, teacherA, sent.requestId, true)).toEqual({
      ok: false,
      reason: "notFound",
    });
    expect(await answerFriendRequest(deps, adult, sent.requestId, true)).toMatchObject({
      ok: true,
      outcome: "accepted",
    });
    const state = await directPairState(db, adult.user.id, teacherA.user.id, new Date());
    expect(state).toMatchObject({ friends: true, everFriends: true, blocked: false });
    const view = await friendsOverview(deps, adult);
    expect(view?.friends.map((row) => row.userId)).toContain(teacherA.user.id);
  });

  it("lets minors befriend classmates, and a reverse request accepts at once", async () => {
    const first = await sendFriendRequest(deps, minor, adult.user.id);
    if (!first.ok) throw new Error(JSON.stringify(first));
    expect(await cancelFriendRequest(deps, minor, first.requestId)).toMatchObject({
      ok: true,
      outcome: "cancelled",
    });
    const again = await sendFriendRequest(deps, minor, adult.user.id);
    if (!again.ok) throw new Error(JSON.stringify(again));
    const reverse = await sendFriendRequest(deps, adult, minor.user.id);
    expect(reverse).toMatchObject({ ok: true, outcome: "accepted" });
  });

  it("unfriending keeps the history readable but ends the friendship", async () => {
    expect(await unfriend(deps, adult, teacherA.user.id)).toEqual({ ok: true });
    const state = await directPairState(db, adult.user.id, teacherA.user.id, new Date());
    expect(state).toMatchObject({ friends: false, everFriends: true });
    expect(await unfriend(deps, adult, teacherA.user.id)).toEqual({ ok: false, reason: "gone" });
  });

  it("blocking ends the friendship and stops requests until unblocked", async () => {
    expect(await blockUser(deps, minor, adult.user.id)).toEqual({ ok: true });
    expect(await sendFriendRequest(deps, adult, minor.user.id)).toEqual({
      ok: false,
      reason: "blocked",
    });
    const state = await directPairState(db, adult.user.id, minor.user.id, new Date());
    expect(state).toMatchObject({ friends: false, blocked: true });
    expect(await unblockUser(deps, minor, adult.user.id)).toEqual({ ok: true });
    expect(await sendFriendRequest(deps, adult, minor.user.id)).toMatchObject({
      ok: true,
      outcome: "sent",
    });
  });

  it("only the owner revokes a friendship, and it is audited", async () => {
    const request = await sendFriendRequest(deps, teacherA, adult.user.id);
    if (!request.ok) throw new Error(JSON.stringify(request));
    await answerFriendRequest(deps, adult, request.requestId, true);
    const list = await adminFriendships(deps, owner, 1);
    const row = list?.rows.find(
      (item) => item.firstName.includes(run) && item.secondName.includes(run),
    );
    if (!row) throw new Error("friendship not listed");
    expect(await adminFriendships(deps, teacherA, 1)).toBeNull();
    expect(await revokeFriendship(deps, teacherA, row.id)).toEqual({
      ok: false,
      reason: "notPermitted",
    });
    expect(await revokeFriendship(deps, owner, row.id)).toEqual({ ok: true });
    const audit = await db.auditLog.findFirst({
      where: { action: "friendship.revoked", resourceId: row.id },
    });
    expect(audit).not.toBeNull();
  });

  it("the owner changes the age threshold within 10–25, and it applies at once", async () => {
    expect(await updateAgeThreshold(deps, teacherA, "18")).toEqual({
      ok: false,
      reason: "notPermitted",
    });
    expect(await updateAgeThreshold(deps, owner, "30")).toEqual({ ok: false, reason: "invalid" });
    expect(await updateAgeThreshold(deps, owner, "11")).toEqual({ ok: true, threshold: 11 });
    const state = await directPairState(db, teacherA.user.id, minor.user.id, new Date());
    expect(state.ageRestricted).toBe(false);
    await updateAgeThreshold(deps, owner, String(thresholdBefore));
  });
});
