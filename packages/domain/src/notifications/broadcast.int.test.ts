/**
 * [VI] Test tích hợp admin gửi thông báo (G6-05) với Postgres thật: GV, HV không gửi hay xem được; gửi lớp chỉ tới HV
 *      đang học và GV của lớp, bỏ tài khoản khóa và người đã rời lớp; gửi một người; gửi lại cùng mã không nhân đôi;
 *      toàn trung tâm tới mọi tài khoản đang hoạt động trừ người gửi; lịch sử đếm người đã đọc; audit không có nội dung.
 * [EN] Admin broadcast integration tests (G6-05) against a real Postgres: teachers and students can neither send nor
 *      list; a class notice reaches only active students and the class teacher, skipping locked accounts and leavers;
 *      one person; re-sending an id does not duplicate; the whole centre reaches every active account but the sender;
 *      the history counts readers; the audit row never holds the text.
 * @req 3K, 3M, 7
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomUUID } from "node:crypto";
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
  broadcastOptions,
  markAllNotificationsRead,
  myNotifications,
  searchBroadcastPeople,
  sendBroadcast,
  sentBroadcasts,
  type BroadcastDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY = 86_400_000;

describe.skipIf(!hasInfra)("broadcasts (integration)", () => {
  let db: DbClient;
  let deps: BroadcastDeps;
  let accounts: AccountsDeps;
  let staff: SessionView;
  let teacher: SessionView;
  let alice: SessionView;
  let left: SessionView;
  let outsider: SessionView;
  let lockedId = "";
  let classId = "";
  let courseId = "";
  const users: string[] = [];
  const sent: string[] = [];

  async function newUser(name: string, role: "STAFF" | "TEACHER" | "STUDENT") {
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `gt${run}.${name}`,
        displayName: `Người nhận ${run} ${name}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  /** [VI] Yêu cầu gửi có mã mới, nhớ để dọn. / [EN] A broadcast with a fresh id, remembered for cleanup. */
  function draft(extra: Record<string, string>) {
    const id = randomUUID();
    sent.push(id);
    return { id, scope: "CENTER", title: `Tiêu đề ${run}`, body: `Nội dung ${run}`, ...extra };
  }
  const inbox = async (session: SessionView, title: string) =>
    (await myNotifications(deps, session)).items.filter((item) => item.title === title).length;

  beforeAll(async () => {
    db = getDb();
    deps = { db, transact: transactionRunner(db), now: () => new Date() };
    accounts = {
      ...deps,
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
    };
    staff = await newUser("staff", "STAFF");
    teacher = await newUser("gv", "TEACHER");
    alice = await newUser("a", "STUDENT");
    left = await newUser("b", "STUDENT");
    outsider = await newUser("c", "STUDENT");
    lockedId = (await newUser("khoa", "STUDENT")).user.id;
    await db.user.update({ where: { id: lockedId }, data: { status: "LOCKED" } });

    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.user.id, branchId, fullName: `GV báo ${run}` },
      })
    ).id;
    const today = new Date(Date.UTC(2026, 11, 1));
    courseId = (
      await db.course.create({
        data: {
          code: `GT-${run.toUpperCase()}`,
          name: "Khóa thử thông báo",
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.user.id,
        },
      })
    ).id;
    classId = (
      await db.class.create({
        data: {
          branchId,
          courseId,
          name: `Lớp thông báo ${run}`,
          mode: "ONLINE",
          startsOn: today,
          endsOn: new Date(today.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          createdById: staff.user.id,
        },
      })
    ).id;
    await db.classTeacher.create({
      data: { classId, teacherId, assignedAt: today, assignedById: staff.user.id },
    });
    const members = [alice.user.id, left.user.id, lockedId];
    for (const [index, userId] of members.entries()) {
      const student = await db.student.create({
        data: {
          userId,
          code: `GT${run.toUpperCase()}${String(index)}`,
          fullName: `HV báo ${String(index)}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      });
      await db.enrollment.create({
        data: {
          classId,
          studentId: student.id,
          joinedOn: today,
          ...(userId === left.user.id
            ? {
                status: "REMOVED" as const,
                leftOn: new Date(today.getTime() + DAY),
                leftReason: "WITHDRAWN" as const,
              }
            : {}),
        },
      });
    }
  }, 30_000);

  afterAll(async () => {
    await db.notification.deleteMany({
      where: { dedupeKey: { in: sent.map((id) => `broadcast:${id}`) } },
    });
    await db.pushDelivery.deleteMany({
      where: { dedupeKey: { in: sent.map((id) => `broadcast:${id}`) } },
    });
    await db.broadcast.deleteMany({ where: { id: { in: sent } } });
    // [VI] Chuẩn bị hỏng giữa chừng thì mã lớp còn rỗng; vẫn phải dọn tài khoản. / [EN] Setup may stop half way.
    if (classId) await db.enrollment.deleteMany({ where: { classId } });
    await db.student.deleteMany({ where: { userId: { in: users } } });
    if (classId) await db.class.deleteMany({ where: { id: classId } });
    if (courseId) await db.course.deleteMany({ where: { id: courseId } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("GV và HV không gửi, không tìm, không xem lịch sử / teachers and students are refused", async () => {
    for (const session of [teacher, alice]) {
      const input = draft({ scope: "PERSON", userId: outsider.user.id });
      expect(await sendBroadcast(deps, session, input)).toEqual({ ok: false, reason: "forbidden" });
      expect(await broadcastOptions(deps, session)).toBeNull();
      expect(await searchBroadcastPeople(deps, session, run)).toEqual([]);
      expect(await sentBroadcasts(deps, session)).toBeNull();
    }
    expect(await db.broadcast.count({ where: { id: { in: sent } } })).toBe(0);
  });

  it("gửi lớp: HV đang học và GV, bỏ người đã rời và tài khoản khóa / class members only", async () => {
    const options = await broadcastOptions(deps, staff);
    expect(options?.classes.find((row) => row.id === classId)?.count).toBe(2);
    const title = `Lớp đổi phòng ${run}`;
    const input = draft({ scope: "CLASS", classId, title });
    expect(await sendBroadcast(deps, staff, input)).toEqual({ ok: true, recipients: 2 });
    expect(await inbox(alice, title)).toBe(1);
    expect(await inbox(teacher, title)).toBe(1);
    for (const session of [left, outsider, staff]) expect(await inbox(session, title)).toBe(0);
    expect(await db.notification.count({ where: { userId: lockedId } })).toBe(0);

    // [VI] Bấm gửi hai lần: cùng mã thì không gửi thêm. / [EN] A double click with the same id adds nothing.
    expect(await sendBroadcast(deps, staff, input)).toEqual({ ok: true, recipients: 2 });
    expect(await inbox(alice, title)).toBe(1);
    // [VI] Cùng mã nhưng chữ đã sửa: không được báo "đã gửi". / [EN] Same id, edited text: never claims it was sent.
    expect(await sendBroadcast(deps, staff, { ...input, body: "Đã sửa" })).toEqual({
      ok: false,
      reason: "already_sent",
    });

    const audit = await db.auditLog.findMany({
      where: { action: "notification.broadcast", resourceId: input.id },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.metadata).toEqual({ scope: "CLASS", recipients: 2, classId });
  });

  it("gửi một người, tìm theo tên; người khóa hoặc chính mình thì từ chối / one person", async () => {
    const found = await searchBroadcastPeople(deps, staff, `${run} a`);
    expect(found.map((row) => row.id)).toContain(alice.user.id);
    const everyone = await searchBroadcastPeople(deps, staff, run);
    expect(everyone.map((row) => row.id)).not.toContain(lockedId);
    expect(everyone.map((row) => row.id)).not.toContain(staff.user.id);

    const title = `Riêng bạn ${run}`;
    const input = draft({ scope: "PERSON", userId: alice.user.id, title });
    expect(await sendBroadcast(deps, staff, input)).toEqual({ ok: true, recipients: 1 });
    expect(await inbox(alice, title)).toBe(1);
    expect(await inbox(teacher, title)).toBe(0);
    for (const userId of [lockedId, staff.user.id, randomUUID()]) {
      expect(await sendBroadcast(deps, staff, draft({ scope: "PERSON", userId }))).toEqual({
        ok: false,
        reason: "person_not_found",
      });
    }
    expect(
      await sendBroadcast(deps, staff, draft({ scope: "CLASS", classId: randomUUID() })),
    ).toEqual({ ok: false, reason: "class_not_found" });
  });

  it("toàn trung tâm tới mọi tài khoản hoạt động trừ người gửi / centre-wide reaches everyone", async () => {
    const title = `Toàn trung tâm ${run}`;
    const input = draft({ title });
    const result = await sendBroadcast(deps, staff, input);
    if (!result.ok) throw new Error(result.reason);
    for (const session of [teacher, alice, left, outsider]) {
      expect(await inbox(session, title)).toBe(1);
    }
    expect(await inbox(staff, title)).toBe(0);
    const stored = await db.notification.count({ where: { dedupeKey: `broadcast:${input.id}` } });
    expect(stored).toBe(result.recipients);
    expect(
      await db.notification.count({
        where: { dedupeKey: `broadcast:${input.id}`, userId: lockedId },
      }),
    ).toBe(0);
  });

  it("lịch sử ghi đích, người gửi và số người đã đọc / history shows target, sender and readers", async () => {
    await markAllNotificationsRead(deps, alice);
    const history = await sentBroadcasts(deps, staff);
    const row = history?.items.find((item) => item.title === `Lớp đổi phòng ${run}`);
    expect(row).toMatchObject({
      scope: "CLASS",
      targetName: `Lớp thông báo ${run}`,
      recipients: 2,
      read: 1,
      senderName: `Người nhận ${run} staff`,
    });
    expect(history?.items.find((item) => item.title === `Riêng bạn ${run}`)).toMatchObject({
      scope: "PERSON",
      targetName: `Người nhận ${run} a`,
      read: 1,
    });
  });
});
