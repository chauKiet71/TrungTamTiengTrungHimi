/**
 * [VI] Kiểm tích hợp phát/nhận sự kiện trên Postgres thật (G2-04, ADR-0003): mỗi sự kiện đẩy đúng một lần cho mỗi
 *      consumer; worker chết trước khi đánh dấu thì sự kiện vẫn chờ và được phát lại, nhưng consumer chỉ làm một lần;
 *      hai dispatcher chạy cùng lúc không lấy trùng; consumer lỗi thì khóa idempotent cũng hủy; dead-letter đã lọc dữ
 *      liệu cá nhân, phát lại đóng dead-letter và ghi audit; dọn chỉ xóa dữ liệu quá 30 ngày đã xong.
 * [EN] Integration tests of event dispatch/consumption on real Postgres (G2-04, ADR-0003): each event reaches every
 *      consumer exactly once; a worker dying before marking leaves the event pending and it is redelivered, yet the
 *      consumer acts once; two concurrent dispatchers never double-claim; a failing consumer rolls back its key too;
 *      dead-letters are scrubbed, replays resolve them and are audited; cleanup only removes finished data older than
 *      30 days.
 * @req 11, 9.1, 8.1
 * @see ADR-0003
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { EventEnvelope } from "@ttt/shared/events";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emitEvent } from "../kernel/events";
import { getDb, type DbClient } from "../kernel/runtime";
import {
  consumeEvent,
  consumerRoutes,
  defineConsumer,
  dispatchBatch,
  dispatchPending,
  PermanentError,
  purgeOldEvents,
  recordDeadLetter,
  replayEvent,
  RetryableError,
  type EventsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasInfra)("events (integration)", () => {
  let db: DbClient;
  let deps: EventsDeps;
  const ours: string[] = [];
  const handled: string[] = [];
  let failNext = 0;

  const recorder = defineConsumer({
    name: "testkit.record",
    type: "class.cancelled",
    version: 1,
    handle: async (_tx, event) => {
      await Promise.resolve();
      if (failNext > 0) {
        failNext -= 1;
        throw new RetryableError("chưa có dữ liệu tiền đề / prerequisite missing");
      }
      handled.push(event.eventId);
    },
  });
  const second = defineConsumer({
    name: "testkit.other",
    type: "class.cancelled",
    version: 1,
    handle: async () => {},
  });
  const routes = consumerRoutes([recorder, second]);
  const letterOf = (eventId: string) =>
    db.deadLetter.findUniqueOrThrow({
      where: { eventId_consumer: { eventId, consumer: "testkit.record" } },
    });

  async function emit(): Promise<string> {
    const classId = randomUUID();
    const eventId = await emitEvent(db, {
      type: "class.cancelled",
      aggregateId: classId,
      payload: { classId, cancelledOn: "2026-12-19" },
      actor: { kind: "system", id: "test" },
      occurredAt: new Date(),
    });
    ours.push(eventId);
    return eventId;
  }

  /** [VI] Bộ đẩy ghi lại (consumer, eventId) của sự kiện thuộc test này. / [EN] Records our hand-offs. */
  function collector() {
    const sent: string[] = [];
    const events = new Map<string, EventEnvelope>();
    const enqueue = async (consumer: string, event: EventEnvelope) => {
      await Promise.resolve();
      if (!ours.includes(event.eventId)) return;
      sent.push(`${consumer}:${event.eventId}`);
      events.set(event.eventId, event);
    };
    return { sent, events, enqueue };
  }

  beforeAll(() => {
    db = getDb();
    deps = { db, now: () => new Date() };
  });

  afterAll(async () => {
    await db.deadLetter.deleteMany({ where: { eventId: { in: ours } } });
    await db.consumedEvent.deleteMany({ where: { eventId: { in: ours } } });
    await db.outbox.deleteMany({ where: { eventId: { in: ours } } });
  });

  it("đẩy mỗi sự kiện đúng một lần cho mỗi consumer rồi đánh dấu đã phát / one hand-off per consumer, then marked", async () => {
    const a = await emit();
    const b = await emit();
    const first = collector();
    await dispatchPending(deps, routes, first.enqueue);
    expect(first.sent.sort()).toEqual(
      [
        `testkit.other:${a}`,
        `testkit.other:${b}`,
        `testkit.record:${a}`,
        `testkit.record:${b}`,
      ].sort(),
    );
    const rows = await db.outbox.findMany({ where: { eventId: { in: [a, b] } } });
    expect(rows.every((row) => row.dispatchedAt !== null)).toBe(true);
    const envelope = first.events.get(a);
    expect(envelope?.type).toBe("class.cancelled");
    expect(envelope?.actor).toEqual({ kind: "system", id: "test" });
    expect(envelope?.payload).toMatchObject({ cancelledOn: "2026-12-19" });
    const again = collector();
    await dispatchPending(deps, routes, again.enqueue);
    expect(again.sent).toEqual([]);
  });

  it("worker chết trước khi đánh dấu: sự kiện vẫn chờ, phát lại, consumer chỉ làm một lần / crash before marking", async () => {
    const id = await emit();
    let calls = 0;
    const dying = async (_consumer: string, event: EventEnvelope) => {
      await Promise.resolve();
      if (event.eventId !== id) return;
      calls += 1;
      if (calls === 2) throw new Error("worker died");
    };
    await expect(dispatchBatch(deps, routes, dying)).rejects.toThrow("worker died");
    expect((await db.outbox.findUniqueOrThrow({ where: { eventId: id } })).dispatchedAt).toBeNull();

    const retry = collector();
    await dispatchPending(deps, routes, retry.enqueue);
    expect(retry.sent).toContain(`testkit.record:${id}`);
    const event = retry.events.get(id);
    // [VI] Lần đầu đã đẩy rồi nên consumer có thể nhận hai lần: lần hai bị bỏ qua. / [EN] Delivered twice, acted once.
    expect(await consumeEvent(deps, recorder, event)).toBe("done");
    expect(await consumeEvent(deps, recorder, event)).toBe("duplicate");
    expect(handled.filter((eventId) => eventId === id)).toHaveLength(1);
  });

  it("hai dispatcher cùng lúc không lấy trùng sự kiện / concurrent dispatchers never double-claim", async () => {
    const ids = await Promise.all([emit(), emit(), emit(), emit(), emit()]);
    const sent: string[] = [];
    const slow = async (consumer: string, event: EventEnvelope) => {
      if (!ids.includes(event.eventId)) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
      sent.push(`${consumer}:${event.eventId}`);
    };
    await Promise.all([
      dispatchBatch(deps, routes, slow, 3),
      dispatchBatch(deps, routes, slow, 3),
      dispatchBatch(deps, routes, slow, 3),
    ]);
    await dispatchPending(deps, routes, slow);
    expect(sent).toHaveLength(ids.length * 2);
    expect(new Set(sent).size).toBe(sent.length);
  });

  it("consumer lỗi thì khóa idempotent cũng hủy, lần sau làm lại được / a failing consumer rolls back its key", async () => {
    const id = await emit();
    const c = collector();
    await dispatchPending(deps, routes, c.enqueue);
    failNext = 1;
    await expect(consumeEvent(deps, recorder, c.events.get(id))).rejects.toBeInstanceOf(
      RetryableError,
    );
    expect(await db.consumedEvent.count({ where: { eventId: id } })).toBe(0);
    expect(await consumeEvent(deps, recorder, c.events.get(id))).toBe("done");
  });

  it("phong bì sai hoặc nhầm consumer là lỗi vĩnh viễn / bad envelopes are permanent errors", async () => {
    const id = await emit();
    const c = collector();
    await dispatchPending(deps, routes, c.enqueue);
    const event = c.events.get(id);
    await expect(
      consumeEvent(deps, recorder, { ...event, payload: { classId: "x" } }),
    ).rejects.toMatchObject({ code: "invalid_envelope" });
    const wrong = defineConsumer({
      name: "testkit.wrong",
      type: "class.opened",
      version: 1,
      handle: async () => {},
    });
    await expect(consumeEvent(deps, wrong, event)).rejects.toBeInstanceOf(PermanentError);
  });

  it("dead-letter đã lọc dữ liệu cá nhân; phát lại đóng dead-letter và ghi audit / scrubbed dead-letters, audited replays", async () => {
    const id = await emit();
    await dispatchPending(deps, routes, collector().enqueue);
    await recordDeadLetter(deps, {
      eventId: id,
      consumer: "testkit.record",
      attempts: 9,
      error: new RetryableError("Không gửi được cho Nguyễn Văn An 0912345678 an@example.com"),
    });
    const letter = await letterOf(id);
    expect(letter.errorCode).toBe("RetryableError");
    expect(letter.errorMessage).not.toMatch(/Nguyễn|0912345678|example\.com/);

    // [VI] Phát lại khi consumer vẫn lỗi: tăng số lần thử. / [EN] Replay while still failing: attempts go up.
    failNext = 1;
    expect(await replayEvent(deps, routes, { eventId: id, consumer: "testkit.record" })).toEqual({
      ok: false,
      reason: "failed",
      errorCode: "RetryableError",
    });
    expect((await letterOf(id)).attempts).toBe(10);

    expect(await replayEvent(deps, routes, { eventId: id, consumer: "testkit.record" })).toEqual({
      ok: true,
      outcome: "done",
      resolved: true,
    });
    expect((await letterOf(id)).resolvedAt).not.toBeNull();
    const audits = await db.auditLog.findMany({
      where: { action: "event.replayed", resourceId: id },
      orderBy: { occurredAt: "asc" },
    });
    expect(audits.map((row) => (row.metadata as { outcome: string }).outcome)).toEqual([
      "failed",
      "done",
    ]);

    expect(await replayEvent(deps, routes, { eventId: id, consumer: "testkit.nobody" })).toEqual({
      ok: false,
      reason: "unknown_consumer",
    });
    expect(
      await replayEvent(deps, routes, { eventId: randomUUID(), consumer: "testkit.record" }),
    ).toEqual({ ok: false, reason: "event_not_found" });
  });

  it("dọn chỉ xóa dữ liệu đã xong quá 30 ngày / cleanup only removes finished data older than 30 days", async () => {
    const old = await emit();
    const pending = await emit();
    const recent = await emit();
    const longAgo = new Date(Date.now() - 31 * 86_400_000);
    await db.outbox.update({ where: { eventId: old }, data: { dispatchedAt: longAgo } });
    await db.outbox.update({ where: { eventId: recent }, data: { dispatchedAt: new Date() } });
    await db.consumedEvent.create({
      data: { eventId: old, consumer: "testkit.record", consumedAt: longAgo },
    });
    await purgeOldEvents(deps);
    expect(await db.outbox.count({ where: { eventId: old } })).toBe(0);
    expect(await db.consumedEvent.count({ where: { eventId: old } })).toBe(0);
    expect(await db.outbox.count({ where: { eventId: { in: [pending, recent] } } })).toBe(2);
  });
});
