/**
 * [VI] Test đơn vị phần sự kiện của worker (không cần DB/Redis): lịch thử lại, tên hàng đợi, eventId của job, vòng
 *      dispatcher (hỏi định kỳ, đánh thức, lỗi không làm dừng vòng, dừng gọn), tham số lệnh phát lại.
 * [EN] Unit tests for the worker event parts (no DB/Redis): retry schedule, queue names, job eventIds, the dispatcher
 *      loop (polling, waking, errors don't stop it, clean stop) and replay command arguments.
 * @req 11
 * @see ADR-0003
 */
import { describe, expect, it } from "vitest";
import { consumerRoutes } from "@ttt/domain/events";
import { RETRY_DELAYS_MS, eventIdOfJob, queueName, retryDelay } from "./bus";
import { createDispatcher } from "./dispatcher";
import { CONSUMERS } from "./registry";
import { REPLAY_USAGE, describeReplay, parseReplayArgs } from "./replay-args";

const EVENT_ID = "0b3c5a2e-9d41-4f7e-8a65-1c2d3e4f5a6b";

const until = async (check: () => boolean, ms = 2000) => {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timeout");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

describe("lịch thử lại / retry schedule", () => {
  it("follows ADR-0003: 8 retries from 30s to 12h", () => {
    expect(RETRY_DELAYS_MS.map((ms) => ms / 1000)).toEqual([
      30, 120, 600, 1800, 3600, 10800, 21600, 43200,
    ]);
    expect(retryDelay(1)).toBe(30_000);
    expect(retryDelay(8)).toBe(12 * 3600_000);
    expect(retryDelay(20)).toBe(12 * 3600_000);
    expect(retryDelay(0)).toBe(30_000);
    expect(retryDelay(2, [5, 10])).toBe(10);
  });

  it("names queues without ':' and finds the event id of a job", () => {
    expect(queueName("chat.syncClassMembers")).toBe("ev.chat.syncClassMembers");
    expect(queueName("chat.syncClassMembers")).not.toContain(":");
    expect(eventIdOfJob({ eventId: EVENT_ID }, undefined)).toBe(EVENT_ID);
    expect(eventIdOfJob({}, `${EVENT_ID}__chat.syncClassMembers`)).toBe(EVENT_ID);
    expect(eventIdOfJob({ eventId: "x" }, "y__z")).toBeNull();
    expect(eventIdOfJob(null, undefined)).toBeNull();
  });

  it("registry lists the tuition and notification consumers with unique names (G2-07, G2-13, G2-19, G2B-05, G2B-07, G3-09, G4-08, G5-04)", () => {
    expect(CONSUMERS.map((consumer) => consumer.name)).toEqual([
      "tuition.createCharge",
      "tuition.billOpenedClass",
      "tuition.shiftDueDates",
      "notifications.notifyOwners",
      "notifications.photoReviewed",
      "notifications.notifyClass",
      "notifications.holidayAdded",
      "academic.recheckMakeups",
      "academic.reviewMovedMakeups",
      "leads.waitlistSeatFreed",
      "leads.waitlistSeatFreedByTransfer",
      "leads.waitlistSeatFreedByReservation",
      "invoicing.draftForPayment",
      "invoicing.adjustmentForRefund",
      "chat.groupOnClassCreated",
      "chat.groupOnClassEnded",
      "chat.groupOnClassCancelled",
      "chat.groupOnTeacherAssigned",
      "chat.groupOnTeacherUnassigned",
      "chat.groupOnEnrollmentAdded",
      "chat.groupOnEnrollmentRemoved",
      "chat.groupOnEnrollmentTransferred",
      "chat.groupOnEnrollmentResumed",
      "chat.applyFileScan",
      "moderation.recordFlag",
      "payments.signalPaymentPage",
      "scans.scanProfilePhoto",
    ]);
    expect(() => consumerRoutes(CONSUMERS)).not.toThrow();
  });
});

describe("vòng dispatcher / dispatcher loop", () => {
  it("polls, wakes at once on a signal, survives errors and stops cleanly", async () => {
    let calls = 0;
    const dispatcher = createDispatcher({
      pollMs: 60_000,
      dispatch: () => {
        calls += 1;
        if (calls === 2) return Promise.reject(new Error("db down"));
        return Promise.resolve();
      },
    });
    await dispatcher.start();
    await until(() => calls === 1);

    // [VI] Chờ 1 phút giữa hai lần hỏi, nhưng tín hiệu thì phát ngay. / [EN] 1-minute poll, but a signal runs at once.
    dispatcher.wake();
    await until(() => calls === 2);
    dispatcher.wake();
    await until(() => calls === 3);

    const started = Date.now();
    await dispatcher.stop();
    expect(Date.now() - started).toBeLessThan(1000);
    const after = calls;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls).toBe(after);
  });

  it("checks again by itself when nothing signals", async () => {
    let calls = 0;
    const dispatcher = createDispatcher({
      pollMs: 10,
      dispatch: () => {
        calls += 1;
        return Promise.resolve();
      },
    });
    await dispatcher.start();
    await until(() => calls >= 3);
    await dispatcher.stop();
  });

  it("runs another round at once when a signal arrives during a round", async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const dispatcher = createDispatcher({
      pollMs: 60_000,
      dispatch: () => {
        calls += 1;
        return calls === 1
          ? new Promise<void>((resolve) => {
              release = resolve;
            })
          : Promise.resolve();
      },
    });
    await dispatcher.start();
    await until(() => calls === 1);
    dispatcher.wake();
    release();
    await until(() => calls === 2);
    await dispatcher.stop();
  });
});

describe("lệnh phát lại / replay command", () => {
  it("needs a UUID event id and a consumer name", () => {
    expect(parseReplayArgs(["--event", EVENT_ID.toUpperCase(), "--consumer", "chat.sync"])).toEqual(
      {
        ok: true,
        value: { eventId: EVENT_ID, consumer: "chat.sync" },
      },
    );
    expect(parseReplayArgs([])).toEqual({ ok: false, message: REPLAY_USAGE });
    expect(parseReplayArgs(["--event", EVENT_ID])).toEqual({ ok: false, message: REPLAY_USAGE });
    expect(parseReplayArgs(["--event", EVENT_ID, "--consumer", "a.b", "--force"])).toEqual({
      ok: false,
      message: REPLAY_USAGE,
    });
    const bad = parseReplayArgs(["--event", "123", "--consumer", "a.b"]);
    expect(bad.ok).toBe(false);
    expect(bad.ok ? "" : bad.message).toMatch(/UUID/);
  });

  it("explains every outcome in Vietnamese and English", () => {
    const lines = [
      describeReplay({ ok: true, outcome: "done", resolved: true }, "a.b"),
      describeReplay({ ok: true, outcome: "done", resolved: false }, "a.b"),
      describeReplay({ ok: true, outcome: "duplicate", resolved: false }, "a.b"),
      describeReplay({ ok: false, reason: "unknown_consumer" }, "a.b"),
      describeReplay({ ok: false, reason: "event_not_found" }, "a.b"),
      describeReplay({ ok: false, reason: "not_subscribed" }, "a.b"),
      describeReplay({ ok: false, reason: "failed", errorCode: "Error" }, "a.b"),
    ];
    expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) expect(line).toMatch(/ \/ [A-Z]/);
  });
});
