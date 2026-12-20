/**
 * [VI] Test tích hợp cổng quét (G5-01) với Postgres thật: yêu cầu trùng không tạo dòng mới, mỗi yêu cầu chỉ được nhận
 *      đẩy một lần, job treo quá lâu được nhận lại, kết quả chỉ ghi một lần và phát đúng một `scan.completed`, quét lỗi
 *      ghi FAILED, DB chặn dòng có kết quả mà thiếu giờ quét.
 * [EN] Scan gate integration tests (G5-01) against a real Postgres: a duplicate request adds no row, each request is
 *      claimed once, a request hung too long is claimed again, the outcome is written once with exactly one
 *      `scan.completed`, a failed scan is FAILED, and the DB refuses a finished row without a scan time.
 * @req 6.3.6, 11
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  claimScansToQueue,
  recordScanFailure,
  recordScanOutcome,
  requestScan,
  scanBacklog,
  scanJob,
  type ModerationDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasInfra)("moderation scan gate (integration)", () => {
  let db: DbClient;
  let deps: ModerationDeps;
  let clock = new Date("2026-12-20T03:00:00.000Z");
  const subjects: string[] = [];

  beforeAll(() => {
    db = getDb();
    deps = { db, transact: transactionRunner(db), now: () => clock };
  });

  afterAll(async () => {
    const scans = await db.scanRequest.findMany({
      where: { subjectId: { in: subjects } },
      select: { id: true },
    });
    await db.outbox.deleteMany({ where: { aggregateId: { in: scans.map((scan) => scan.id) } } });
    await db.scanRequest.deleteMany({ where: { subjectId: { in: subjects } } });
  });

  async function newRequest(fileName: string | null = null) {
    const subjectId = randomUUID();
    subjects.push(subjectId);
    return deps.transact((tx) =>
      requestScan(tx, {
        subjectType: "profilePhoto",
        subjectId,
        fileKey: `avatars/test/${subjectId}.png`,
        contentType: "image/png",
        fileName,
      }),
    );
  }

  it("keeps one request per subject", async () => {
    const first = await newRequest("a.png");
    const subjectId = subjects.at(-1) ?? "";
    const again = await deps.transact((tx) =>
      requestScan(tx, {
        subjectType: "profilePhoto",
        subjectId,
        fileKey: "avatars/test/other.png",
        contentType: "image/png",
      }),
    );
    expect(first.created).toBe(true);
    expect(again).toEqual({ id: first.id, created: false });
    const job = await scanJob(deps, first.id);
    expect(job).toMatchObject({ fileName: "a.png", contentType: "image/png", done: false });
  });

  it("claims each request once and re-claims it when it hangs", async () => {
    const { id } = await newRequest();
    const [a, b] = await Promise.all([
      claimScansToQueue(deps, { limit: 500 }),
      claimScansToQueue(deps, { limit: 500 }),
    ]);
    expect([...a, ...b].filter((claimed) => claimed === id)).toHaveLength(1);
    expect(await claimScansToQueue(deps, { limit: 500 })).not.toContain(id);
    clock = new Date(clock.getTime() + 31 * 60 * 1000);
    expect(await claimScansToQueue(deps, { limit: 500 })).toContain(id);
  });

  it("records the outcome once and emits one scan.completed", async () => {
    const { id } = await newRequest();
    const outcome = {
      verdict: "hit" as const,
      findings: ["phone" as const, "qr" as const],
      attempts: 1,
      durationMs: 812.4,
    };
    const [first, second] = await Promise.all([
      recordScanOutcome(deps, id, outcome),
      recordScanOutcome(deps, id, outcome),
    ]);
    expect([first, second].filter((r) => r.recorded)).toHaveLength(1);
    expect((await recordScanFailure(deps, id, { attempts: 3 })).recorded).toBe(false);
    const row = await db.scanRequest.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "HIT", findings: ["phone", "qr"], durationMs: 812 });
    expect(row.scannedAt).not.toBeNull();
    const events = await db.outbox.findMany({ where: { aggregateId: id } });
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("scan.completed");
    expect(events[0]?.payload).toEqual({
      scanId: id,
      subjectType: "profilePhoto",
      subjectId: row.subjectId,
      verdict: "hit",
      findings: ["phone", "qr"],
    });
    expect((await scanJob(deps, id))?.done).toBe(true);
  });

  it("records a failure as FAILED for human review", async () => {
    const { id } = await newRequest();
    expect((await recordScanFailure(deps, id, { attempts: 3 })).recorded).toBe(true);
    const row = await db.scanRequest.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: "FAILED", attempts: 3, findings: [] });
    const event = await db.outbox.findFirstOrThrow({ where: { aggregateId: id } });
    expect((event.payload as { verdict: string }).verdict).toBe("failed");
  });

  it("counts the backlog", async () => {
    await newRequest();
    const backlog = await scanBacklog(deps);
    expect(backlog.count).toBeGreaterThanOrEqual(1);
    expect(backlog.oldestAt).toBeInstanceOf(Date);
  });

  it("refuses a finished row without a scan time", async () => {
    const { id } = await newRequest();
    await expect(
      db.scanRequest.update({ where: { id }, data: { status: "CLEAN" } }),
    ).rejects.toThrow();
  });
});
