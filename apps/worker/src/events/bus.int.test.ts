/**
 * [VI] Kiểm tích hợp bus sự kiện trên Redis + Postgres thật (G2-04, tiêu chí "Sự kiện không mất khi worker khởi động
 *      lại"): sự kiện mới được phát ngay nhờ LISTEN; sự kiện ghi lúc worker tắt, hoặc đã vào hàng đợi mà consumer chưa
 *      chạy, đều được xử lý đúng một lần sau khi bật lại; đẩy trùng bị bỏ qua; lỗi tạm thì thử lại; lỗi vĩnh viễn vào
 *      dead-letter ngay; hết lượt thử cũng vào dead-letter.
 * [EN] Event bus integration tests on real Redis + Postgres (G2-04, "events are not lost when the worker restarts"):
 *      new events go out at once via LISTEN; events written while the worker is down, or queued while consumers were
 *      not running, are handled exactly once after a restart; duplicate hand-offs are dropped; transient failures are
 *      retried; permanent failures dead-letter at once; exhausted retries dead-letter too.
 * @req 11, 9.1
 * @see ADR-0003
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  consumerRoutes,
  defineConsumer,
  dispatchPending,
  emitEvent,
  envelopeOf,
  eventsRuntime,
  PermanentError,
  RetryableError,
  type EventsDeps,
} from "@ttt/domain/events";
import { createNodeRedisClient, Queue } from "bullmq";
import { createClient } from "redis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEventBus, queueName } from "./bus";
import { createDispatcher } from "./dispatcher";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const redisUrl = process.env.REDIS_URL ?? "";
const hasInfra = Boolean(process.env.DATABASE_URL) && /^rediss?:\/\//.test(redisUrl);

const CONSUMER = "testkit.bus";
type Plan = "ok" | "failOnce" | "permanent" | "always";

const until = async (check: () => boolean | Promise<boolean>, ms = 15_000) => {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timeout");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};

describe.skipIf(!hasInfra)("event bus (integration)", () => {
  const prefix = `ttt-test-${randomUUID().slice(0, 8)}`;
  let deps: EventsDeps;
  const ours: string[] = [];
  const plans = new Map<string, Plan>();
  const calls = new Map<string, number>();
  const done = new Map<string, number>();

  const consumer = defineConsumer({
    name: CONSUMER,
    type: "class.cancelled",
    version: 1,
    handle: async (_tx, event) => {
      await Promise.resolve();
      const plan = plans.get(event.eventId);
      if (!plan) return; // [VI] Sự kiện không phải của test. / [EN] Not ours.
      const call = (calls.get(event.eventId) ?? 0) + 1;
      calls.set(event.eventId, call);
      if (plan === "permanent") throw new PermanentError("test_permanent");
      if (plan === "always" || (plan === "failOnce" && call === 1))
        throw new RetryableError("chưa sẵn sàng / not ready");
      done.set(event.eventId, (done.get(event.eventId) ?? 0) + 1);
    },
  });
  const routes = consumerRoutes([consumer]);

  /** [VI] Một "lần chạy worker": bus + dispatcher. / [EN] One "worker run": bus + dispatcher. */
  function boot(options: { consumers: boolean } = { consumers: true }) {
    const bus = createEventBus({ redisUrl, routes, deps, prefix, retryDelaysMs: [50, 50] });
    // [VI] Hỏi lại 1 phút/lần: sự kiện mới chỉ đến kịp nhờ LISTEN. / [EN] 1-minute poll: new events rely on LISTEN.
    const dispatcher = createDispatcher({
      dispatch: () => dispatchPending(deps, routes, bus.enqueue),
      connectionString: process.env.DATABASE_URL,
      pollMs: 60_000,
    });
    return {
      bus,
      start: async () => {
        if (options.consumers) bus.startConsumers();
        await dispatcher.start();
      },
      stop: async () => {
        await dispatcher.stop();
        await bus.close();
      },
    };
  }

  async function emit(plan: Plan): Promise<string> {
    const classId = randomUUID();
    const eventId = await emitEvent(deps.db, {
      type: "class.cancelled",
      aggregateId: classId,
      payload: { classId, cancelledOn: "2026-12-19" },
      actor: { kind: "system", id: "test" },
      occurredAt: new Date(),
    });
    ours.push(eventId);
    plans.set(eventId, plan);
    return eventId;
  }

  const dispatched = async (eventId: string) =>
    (await deps.db.outbox.findUniqueOrThrow({ where: { eventId } })).dispatchedAt !== null;
  const letterOf = (eventId: string) =>
    deps.db.deadLetter.findUnique({ where: { eventId_consumer: { eventId, consumer: CONSUMER } } });

  beforeAll(() => {
    deps = eventsRuntime();
  });

  afterAll(async () => {
    const queue = new Queue(queueName(CONSUMER), {
      connection: createNodeRedisClient(createClient({ url: redisUrl })),
      prefix,
    });
    await queue.obliterate({ force: true });
    await queue.close();
    await deps.db.deadLetter.deleteMany({ where: { consumer: CONSUMER } });
    await deps.db.consumedEvent.deleteMany({ where: { consumer: CONSUMER } });
    await deps.db.outbox.deleteMany({ where: { eventId: { in: ours } } });
    await deps.db.$disconnect();
  });

  it("phát ngay khi có sự kiện mới nhờ LISTEN / new events go out at once via LISTEN", async () => {
    const node = boot();
    await node.start();
    try {
      const id = await emit("ok");
      await until(() => done.get(id) === 1);
      expect(await dispatched(id)).toBe(true);
    } finally {
      await node.stop();
    }
  });

  it("sự kiện không mất khi worker khởi động lại / events survive a worker restart", async () => {
    // [VI] 1. Worker tắt: sự kiện nằm chờ trong outbox. / [EN] 1. Worker down: the event waits in the outbox.
    const whileDown = await emit("ok");
    expect(await dispatched(whileDown)).toBe(false);

    // [VI] 2. Worker bật nhưng consumer chưa chạy thì tắt: job nằm trong Redis. / [EN] 2. Jobs left queued in Redis.
    const first = boot({ consumers: false });
    await first.start();
    const queuedOnly = await emit("ok");
    await until(async () => (await dispatched(whileDown)) && (await dispatched(queuedOnly)));
    await first.stop();
    expect(done.get(whileDown)).toBeUndefined();
    expect(done.get(queuedOnly)).toBeUndefined();

    // [VI] 3. Lại tắt và có thêm sự kiện. / [EN] 3. Down again, another event arrives.
    const secondDown = await emit("ok");

    // [VI] 4. Bật lại: mọi sự kiện được xử lý đúng một lần. / [EN] 4. Restart: every event handled exactly once.
    const second = boot();
    await second.start();
    try {
      await until(() => [whileDown, queuedOnly, secondDown].every((id) => done.get(id) === 1));

      // [VI] Đẩy trùng (như worker chết trước khi đánh dấu) bị bỏ qua. / [EN] A duplicate hand-off is dropped.
      const row = await deps.db.outbox.findUniqueOrThrow({ where: { eventId: whileDown } });
      await second.bus.enqueue(CONSUMER, envelopeOf(row));
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(done.get(whileDown)).toBe(1);
      const keys = await deps.db.consumedEvent.count({
        where: { eventId: { in: [whileDown, queuedOnly, secondDown] }, consumer: CONSUMER },
      });
      expect(keys).toBe(3);
    } finally {
      await second.stop();
    }
  });

  it("thử lại lỗi tạm, lỗi vĩnh viễn và hết lượt vào dead-letter / retries, permanent and exhausted failures", async () => {
    const node = boot();
    await node.start();
    try {
      const flaky = await emit("failOnce");
      const broken = await emit("permanent");
      const hopeless = await emit("always");
      await until(
        async () =>
          done.get(flaky) === 1 &&
          (await letterOf(broken)) !== null &&
          (await letterOf(hopeless))?.attempts === 3,
      );

      expect(calls.get(flaky)).toBe(2);
      expect(await letterOf(flaky)).toBeNull();

      const permanent = await letterOf(broken);
      expect(permanent).toMatchObject({
        attempts: 1,
        errorCode: "test_permanent",
        resolvedAt: null,
      });
      expect(calls.get(broken)).toBe(1);

      expect(await letterOf(hopeless)).toMatchObject({ attempts: 3, errorCode: "RetryableError" });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(calls.get(hopeless)).toBe(3);
      expect(done.get(hopeless)).toBeUndefined();
    } finally {
      await node.stop();
    }
  });
});
