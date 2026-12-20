/**
 * [VI] Test tích hợp thông báo đẩy (G4-06) với Postgres thật và cổng push giả: chỉ người đã bật push mới có hàng đợi,
 *      chống trùng theo khóa như thông báo trong app, push chỉ có câu chung (không nội dung), trình duyệt đã bỏ đăng ký
 *      bị xóa, lỗi tạm thì thử lại rồi bỏ sau 5 lần, chỉ gỡ được đăng ký của chính mình. Push tin chat chỉ có tên người
 *      gửi, nhiều tin gộp một push, người đã xem thì bỏ.
 * [EN] Push integration tests (G4-06) against a real Postgres and a fake push port: only people with push on get queue
 *      rows, de-duplication by key like in-app notifications, pushes carry only the generic line (no content),
 *      unsubscribed browsers are removed, transient errors retry then give up after 5 tries, people can only remove
 *      their own subscriptions. Chat pushes carry only the sender name, several messages collapse into one push, and
 *      seen conversations are skipped.
 * @req 4O, I.4, 13
 */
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
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  createMemoryPushSender,
  notify,
  PUSH_LINE,
  queueChatPush,
  removePushSubscription,
  savePushSubscription,
  sendPendingPushes,
  type MemoryPushSender,
  type PushDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const KEYS = {
  p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
  auth: "tBHItJI5svbpez7KI4CCXg",
};
const endpoint = (name: string) => `https://push.example/${run}/${name}`;

describe.skipIf(!hasInfra)("push (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let sender: MemoryPushSender;
  let deps: PushDeps;
  let learner: SessionView;
  let other: SessionView;
  const users: string[] = [];
  let seq = 0;

  async function newUser(): Promise<SessionView> {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `push${run}.${String(seq)}`,
        displayName: `Người thử push ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STUDENT", branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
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
    sender = createMemoryPushSender();
    deps = { db, now: () => new Date(), sender };
    learner = await newUser();
    other = await newUser();
  });

  afterAll(async () => {
    await db.pushDelivery.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  const reminder = {
    kind: "TUITION_REMINDER" as const,
    title: "Sắp đến hạn học phí",
    body: "Đợt 1 còn 1.500.000đ, hạn 20/12.",
    href: "/hoc-phi",
  };

  it("chỉ xếp hàng cho người đã bật push, không trùng / queues only for push users, once", async () => {
    expect(
      await savePushSubscription({ db }, learner, { endpoint: "http://x", keys: KEYS }),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(
      await savePushSubscription({ db }, learner, { endpoint: endpoint("a"), keys: KEYS }),
    ).toEqual({ ok: true });
    const key = `nhac:${run}`;
    await notify(db, { ...reminder, userIds: [learner.user.id, other.user.id], dedupeKey: key });
    await notify(db, { ...reminder, userIds: [learner.user.id], dedupeKey: key });
    const queued = await db.pushDelivery.findMany({ where: { userId: { in: users } } });
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ userId: learner.user.id, kind: "TUITION_REMINDER" });
  });

  it("gửi câu chung, không nội dung / sends the generic line, no content", async () => {
    const result = await sendPendingPushes(deps);
    expect(result.sent).toBeGreaterThanOrEqual(1);
    const mine = sender.sent.filter((row) => row.endpoint === endpoint("a"));
    expect(mine).toEqual([
      {
        endpoint: endpoint("a"),
        payload: {
          title: "Himi Chinese",
          body: PUSH_LINE.TUITION_REMINDER,
          url: "/hoc-phi",
          tag: "TUITION_REMINDER",
        },
      },
    ]);
    expect(JSON.stringify(mine)).not.toContain("1.500.000");
    const row = await db.pushDelivery.findFirstOrThrow({ where: { userId: learner.user.id } });
    expect(row.sentAt).not.toBeNull();
    const sub = await db.pushSubscription.findUniqueOrThrow({ where: { endpoint: endpoint("a") } });
    expect(sub.lastSuccessAt).not.toBeNull();
  });

  it("bỏ trình duyệt đã hủy, thử lại khi lỗi tạm / drops gone browsers, retries transient errors", async () => {
    await savePushSubscription({ db }, learner, { endpoint: endpoint("b"), keys: KEYS });
    sender.outcomes.set(endpoint("a"), "gone");
    sender.outcomes.set(endpoint("b"), "failed");
    await notify(db, { ...reminder, kind: "GENERAL", userIds: [learner.user.id] });
    const first = await sendPendingPushes(deps);
    expect(first.dropped).toBeGreaterThanOrEqual(1);
    expect(await db.pushSubscription.count({ where: { endpoint: endpoint("a") } })).toBe(0);
    const pending = await db.pushDelivery.findFirstOrThrow({
      where: { userId: learner.user.id, kind: "GENERAL" },
    });
    expect(pending).toMatchObject({ sentAt: null, attempts: 1 });
    for (let i = 0; i < 4; i += 1) await sendPendingPushes(deps);
    const given = await db.pushDelivery.findUniqueOrThrow({ where: { id: pending.id } });
    expect(given.attempts).toBe(5);
    expect(given.sentAt).not.toBeNull();
    // [VI] 5 lỗi liền thì bỏ luôn trình duyệt. / [EN] 5 failures in a row drop the browser.
    expect(await db.pushSubscription.count({ where: { endpoint: endpoint("b") } })).toBe(0);
  });

  it("chỉ gỡ được đăng ký của mình / removes only one's own subscription", async () => {
    await savePushSubscription({ db }, learner, { endpoint: endpoint("c"), keys: KEYS });
    expect(await removePushSubscription({ db }, other, endpoint("c"))).toEqual({
      ok: true,
      removed: false,
    });
    expect(await removePushSubscription({ db }, learner, endpoint("c"))).toEqual({
      ok: true,
      removed: true,
    });
    // [VI] Máy dùng chung đổi tài khoản: địa chỉ cũ gán sang người mới. / [EN] A shared device moves to the new user.
    await savePushSubscription({ db }, learner, { endpoint: endpoint("d"), keys: KEYS });
    await savePushSubscription({ db }, other, { endpoint: endpoint("d"), keys: KEYS });
    const moved = await db.pushSubscription.findUniqueOrThrow({
      where: { endpoint: endpoint("d") },
    });
    expect(moved.userId).toBe(other.user.id);
  });

  it("push tin chat: tên người gửi, gộp tin, bỏ khi đã xem / chat pushes: name, collapse, skip seen", async () => {
    // [VI] Lúc này chỉ `other` còn trình duyệt (endpoint d). / [EN] Only `other` still has a browser (endpoint d).
    const talk = "01a2a000-0000-7000-8000-000000000001";
    const seenTalk = "01a2a000-0000-7000-8000-000000000002";
    const input = { recipientIds: [other.user.id, learner.user.id], senderName: "Cô Lan" };
    expect(await queueChatPush(db, { ...input, conversationId: talk })).toBe(1);
    await queueChatPush(db, { ...input, conversationId: talk });
    await queueChatPush(db, { ...input, conversationId: seenTalk });
    sender.sent.length = 0;
    const result = await sendPendingPushes({
      ...deps,
      chatSeen: (_userId, conversationId) => Promise.resolve(conversationId === seenTalk),
    });
    expect(result).toMatchObject({ sent: 1, skipped: 2 });
    expect(sender.sent).toEqual([
      {
        endpoint: endpoint("d"),
        payload: {
          title: "Himi Chinese",
          body: "Bạn có tin nhắn mới từ Cô Lan.",
          url: `/tin-nhan/${talk}`,
          tag: "CHAT_MESSAGE",
        },
      },
    ]);
    expect(await db.pushDelivery.count({ where: { userId: other.user.id, sentAt: null } })).toBe(0);
  });
});
