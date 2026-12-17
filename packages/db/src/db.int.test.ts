/**
 * [VI] Test tích hợp với Postgres thật (cần `docker compose up -d` và `pnpm db:migrate`). Chạy bằng `pnpm test:int`.
 *      Kiểm: seed đủ 4 vai trò và chạy lại không trùng; ràng buộc CHECK viết tay; trigger NOTIFY của outbox.
 * [EN] Integration tests against a real Postgres (needs `docker compose up -d` and `pnpm db:migrate`). Run with `pnpm test:int`.
 *      Covers: seed yields all 4 roles and is idempotent; hand-written CHECK constraints; the outbox NOTIFY trigger.
 * @req 2, 3A
 * @see ADR-0003
 */
import { randomUUID } from "node:crypto";
import { Client, type Notification } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDbClient, type DbClient } from "./client";
import { loadRootEnv } from "./env";
import { seedDatabase } from "./seed";

loadRootEnv();
const url = process.env.DATABASE_URL ?? "";
const password = process.env.SEED_PASSWORD ?? "";

describe.skipIf(url === "")("database (integration)", () => {
  let db: DbClient;

  beforeAll(() => {
    db = createDbClient({ connectionString: url, maxConnections: 2 });
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("seeds all four roles and is idempotent", async () => {
    const first = await seedDatabase(db, password);
    const second = await seedDatabase(db, password);
    expect(second).toEqual(first);
    for (const role of ["OWNER", "STAFF", "TEACHER", "STUDENT"] as const) {
      expect(first.usersByRole[role]).toBeGreaterThanOrEqual(1);
    }
    const minor = await db.user.findUniqueOrThrow({ where: { username: "hv.an" } });
    expect(minor.status).toBe("PENDING_CONSENT");
    expect(minor.mustChangePassword).toBe(true);
    expect(minor.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it("rejects upper-case usernames", async () => {
    await expect(
      db.user.create({
        data: { username: `Upper-${randomUUID()}`, displayName: "x", passwordHash: "x" },
      }),
    ).rejects.toThrow(/User_username_lowercase_chk/);
  });

  it("rejects a paper consent without a scan", async () => {
    const student = await db.student.findUniqueOrThrow({
      where: { code: "HV0002" },
      include: { guardians: true },
    });
    const guardian = student.guardians[0];
    expect(guardian).toBeDefined();
    await expect(
      db.parentalConsent.create({
        data: {
          studentId: student.id,
          guardianId: guardian?.id ?? "",
          method: "PAPER_SCAN",
          givenAt: new Date(),
        },
      }),
    ).rejects.toThrow(/ParentalConsent_evidence_chk/);
  });

  it("notifies the dispatcher when an event is written", async () => {
    const listener = new Client({ connectionString: url });
    await listener.connect();
    try {
      await listener.query("LISTEN outbox_new");
      const notified = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error("no NOTIFY within 3s"));
        }, 3000);
        listener.once("notification", (message: Notification) => {
          clearTimeout(timer);
          resolve(message.channel);
        });
      });
      const eventId = randomUUID();
      await db.outbox.create({
        data: {
          eventId,
          type: "test.pinged",
          version: 1,
          aggregateId: randomUUID(),
          payload: {},
          actorKind: "system",
          actorId: "system:test",
          correlationId: randomUUID(),
          occurredAt: new Date(),
        },
      });
      await expect(notified).resolves.toBe("outbox_new");
      await db.outbox.delete({ where: { eventId } });
    } finally {
      await listener.end();
    }
  });
});
