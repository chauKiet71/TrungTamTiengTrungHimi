/**
 * [VI] Test tích hợp thông báo (G2-13) với Postgres thật: gửi và chống trùng theo khóa, mỗi người chỉ thấy và mở được
 *      thông báo của mình, đánh dấu đã đọc, chia trang, DB chặn đường dẫn ra ngoài, consumer báo mọi Chủ TT khi đổi tài
 *      khoản nhận tiền và báo người gửi ảnh kết quả duyệt (chạy lại không sinh thông báo thứ hai).
 * [EN] Notification integration tests (G2-13) against a real Postgres: sending and de-duplication by key, each person
 *      sees and opens only their own, read state, paging, the DB refusing outside links, and the consumers alerting
 *      every owner on a bank account change and telling the submitter about an avatar review (re-runs add nothing).
 * @req I.4, 3K, I.1, 6.1, 9
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { EventEnvelope, EventType } from "@ttt/shared/events";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  homeNotices,
  markAllNotificationsRead,
  myNotifications,
  notify,
  notifyOwnersConsumer,
  openNotification,
  photoReviewedConsumer,
  unreadNotificationCount,
  type NotificationsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");

describe.skipIf(!hasInfra)("notifications (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: NotificationsDeps;
  let owner: SessionView;
  let owner2: SessionView;
  let learner: SessionView;
  let other: SessionView;
  const users: string[] = [];
  const eventIds: string[] = [];
  let seq = 0;

  async function newUser(role: "OWNER" | "STUDENT"): Promise<SessionView> {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `tb${run}.${String(seq)}`,
        displayName: `Người thử TB ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  function envelope<T extends EventType>(type: T, payload: EventEnvelope<T>["payload"]) {
    const eventId = randomUUID();
    eventIds.push(eventId);
    return {
      eventId,
      type,
      version: 1,
      aggregateId: randomUUID(),
      occurredAt: new Date("2026-12-19T07:05:00.000Z").toISOString(),
      actor: { kind: "system" as const, id: "test" },
      correlationId: "test",
      payload,
    } as EventEnvelope<T>;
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
    deps = { db, now: () => new Date() };
    owner = await newUser("OWNER");
    owner2 = await newUser("OWNER");
    learner = await newUser("STUDENT");
    other = await newUser("STUDENT");
  });

  afterAll(async () => {
    // [VI] Consumer báo cả Chủ TT có sẵn trong DB: xóa theo khóa của sự kiện thử. / [EN] Consumers also reach seeded
    //      owners: delete by the test events' keys.
    await db.notification.deleteMany({
      where: { dedupeKey: { in: eventIds.map((id) => `bank:${id}`) } },
    });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("gửi, chống trùng theo khóa, mỗi người chỉ thấy của mình / sends, de-duplicates, stays private", async () => {
    const base = {
      kind: "TUITION_REMINDER" as const,
      title: "Sắp đến hạn học phí",
      body: "Đợt 1 còn 1.500.000đ, hạn 20/12.",
      href: "/hoc-phi",
    };
    const key = `nhac:${run}`;
    expect(await notify(db, { ...base, userIds: [learner.user.id], dedupeKey: key })).toBe(1);
    expect(await notify(db, { ...base, userIds: [learner.user.id], dedupeKey: key })).toBe(0);
    expect(await notify(db, { ...base, userIds: [learner.user.id, learner.user.id] })).toBe(1);

    const mine = await myNotifications(deps, learner);
    expect(mine.unread).toBe(2);
    expect(mine.items).toHaveLength(2);
    expect(mine.items[0]).toMatchObject({ title: base.title, href: "/hoc-phi", read: false });
    expect((await myNotifications(deps, other)).items).toEqual([]);
    expect(await unreadNotificationCount(deps, other)).toBe(0);

    const id = mine.items[0]?.id ?? "";
    // [VI] Người khác mở mã này như không có. / [EN] Someone else opening it finds nothing.
    expect(await openNotification(deps, other, id)).toEqual({ ok: false, reason: "not_found" });
    expect(await openNotification(deps, other, "không-phải-mã")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await unreadNotificationCount(deps, learner)).toBe(2);

    expect(await openNotification(deps, learner, id)).toEqual({ ok: true, href: "/hoc-phi" });
    expect(await unreadNotificationCount(deps, learner)).toBe(1);
    const home = await homeNotices(deps, learner);
    expect(home.unread).toBe(1);
    expect(home.latest).toHaveLength(1);

    expect(await markAllNotificationsRead(deps, learner)).toBe(1);
    expect(await unreadNotificationCount(deps, learner)).toBe(0);
    expect((await homeNotices(deps, learner)).latest).toEqual([]);
  });

  it("chia trang 30 dòng, mới trước / pages 30 at a time, newest first", async () => {
    for (let i = 0; i < 35; i += 1) {
      await notify(db, {
        userIds: [other.user.id],
        kind: "GENERAL",
        title: `Tin ${String(i)}`,
        body: "Thử chia trang",
      });
    }
    const first = await myNotifications(deps, other);
    expect(first.items).toHaveLength(30);
    expect(first.items[0]?.title).toBe("Tin 34");
    expect(first.older).not.toBeNull();
    const second = await myNotifications(deps, other, { older: first.older });
    expect(second.items.map((item) => item.title)).toEqual([
      "Tin 4",
      "Tin 3",
      "Tin 2",
      "Tin 1",
      "Tin 0",
    ]);
    expect(second.older).toBeNull();
  });

  it("DB chặn đường dẫn ra ngoài / the DB refuses outside links", async () => {
    await expect(
      db.notification.create({
        data: {
          userId: other.user.id,
          kind: "GENERAL",
          title: "x",
          body: "y",
          href: "//evil.example",
        },
      }),
    ).rejects.toThrow();
  });

  it("báo mọi Chủ TT khi đổi tài khoản nhận tiền, chạy lại không trùng / alerts every owner once", async () => {
    const event = envelope("bankAccount.changed", { changedById: owner.user.id });
    await db.$transaction((tx) => notifyOwnersConsumer.handle(tx, event));
    await db.$transaction((tx) => notifyOwnersConsumer.handle(tx, event));
    for (const viewer of [owner, owner2]) {
      const rows = await db.notification.findMany({
        where: { userId: viewer.user.id, dedupeKey: `bank:${event.eventId}` },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        kind: "BANK_ACCOUNT_CHANGED",
        href: "/quan-tri/hoc-phi/cai-dat",
      });
      expect(rows[0]?.body).toContain(owner.user.displayName);
      expect(rows[0]?.body).toContain("14:05 19/12");
    }
    // [VI] HV không nhận. / [EN] Students get nothing.
    expect(
      await db.notification.count({
        where: { userId: learner.user.id, dedupeKey: `bank:${event.eventId}` },
      }),
    ).toBe(0);
  });

  it("báo người gửi ảnh kết quả duyệt / tells the submitter about the avatar review", async () => {
    const photoId = randomUUID();
    const rejected = envelope("profilePhoto.reviewed", {
      photoId,
      userId: learner.user.id,
      decision: "rejected",
    });
    await db.$transaction((tx) => photoReviewedConsumer.handle(tx, rejected));
    await db.$transaction((tx) => photoReviewedConsumer.handle(tx, rejected));
    const rows = await db.notification.findMany({
      where: { userId: learner.user.id, kind: "AVATAR_REJECTED" },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "Ảnh đại diện chưa được duyệt", href: "/tai-khoan" });

    // [VI] Người nhận không còn thì consumer bỏ qua, không lỗi. / [EN] A missing recipient is skipped without error.
    const ghost = envelope("profilePhoto.reviewed", {
      photoId: randomUUID(),
      userId: randomUUID(),
      decision: "approved",
    });
    await expect(
      db.$transaction((tx) => photoReviewedConsumer.handle(tx, ghost)),
    ).resolves.toBeUndefined();
  });
});
