/**
 * [VI] Test tích hợp hàng đợi quét (G5-01) trên Redis + Postgres thật, với tiến trình con thật: yêu cầu quét được nhận
 *      từ bảng ScanRequest, đẩy vào hàng `scan`, trích chữ, chấm bằng `contact-guard` và ghi kết quả kèm một
 *      `scan.completed`; file sạch là CLEAN; loại file lạ hoặc file mất ghi FAILED ngay, không thử lại; hàng `scan` không
 *      dùng chung với hàng `ev.*` của consumer sự kiện.
 * [EN] Scan queue integration tests (G5-01) on real Redis + Postgres with the real child: a request is claimed from
 *      ScanRequest, pushed onto the `scan` queue, extracted, judged by `contact-guard` and recorded with one
 *      `scan.completed`; a clean file is CLEAN; an odd type or missing file is FAILED at once without retries; the
 *      `scan` queue is not shared with the event consumers' `ev.*` queues.
 * @req 6.3.6, 9.1, 11
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createMemoryFileStore,
  moderationRuntime,
  requestScan,
  type ModerationDeps,
} from "@ttt/domain/moderation";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { queueName } from "../events/bus";
import { SCAN_QUEUE } from "./queue";
import { startScanning, type Scanning } from "./service";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const redisUrl = process.env.REDIS_URL ?? "";
const hasInfra = Boolean(process.env.DATABASE_URL) && /^rediss?:\/\//.test(redisUrl);

const until = async (check: () => boolean | Promise<boolean>, ms = 30_000) => {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timeout");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

describe.skipIf(!hasInfra)("scan queue (integration)", () => {
  const files = createMemoryFileStore();
  let moderation: ModerationDeps;
  let scanning: Scanning;
  const subjects: string[] = [];

  beforeAll(async () => {
    moderation = moderationRuntime();
    scanning = await startScanning({
      redisUrl,
      callerUrl: import.meta.url,
      moderation,
      files,
      child: {
        entry: fileURLToPath(new URL("../scan-child.ts", import.meta.url)),
        execArgv: ["--import", "tsx"],
      },
      config: { concurrency: 1, timeoutMs: 20_000, nice: 10, maxOldSpaceMb: 256 },
      prefix: `ttt-test-${randomUUID().slice(0, 8)}`,
      pollMs: 100,
      retryDelaysMs: [50],
    });
  }, 30_000);

  afterAll(async () => {
    await scanning.stop();
    const db = moderation.db;
    const rows = await db.scanRequest.findMany({
      where: { subjectId: { in: subjects } },
      select: { id: true },
    });
    await db.outbox.deleteMany({ where: { aggregateId: { in: rows.map((row) => row.id) } } });
    await db.scanRequest.deleteMany({ where: { subjectId: { in: subjects } } });
  });

  async function scan(
    text: string | Uint8Array | null,
    contentType = "text/plain",
    fileName = "ghi-chu.txt",
  ) {
    const subjectId = randomUUID();
    subjects.push(subjectId);
    const fileKey = `scan-test/${subjectId}`;
    if (text !== null) {
      const body = typeof text === "string" ? new TextEncoder().encode(text) : text;
      await files.put(fileKey, body, contentType);
    }
    const { id } = await moderation.transact((tx) =>
      requestScan(tx, { subjectType: "profilePhoto", subjectId, fileKey, contentType, fileName }),
    );
    await until(async () => {
      const row = await moderation.db.scanRequest.findUniqueOrThrow({ where: { id } });
      return row.status !== "PENDING";
    });
    const row = await moderation.db.scanRequest.findUniqueOrThrow({ where: { id } });
    const events = await moderation.db.outbox.findMany({ where: { aggregateId: id } });
    return { row, events };
  }

  it("flags a contact found in the file", async () => {
    const { row, events } = await scan("Liên hệ cô Lan: 0912.345.678");
    expect(row).toMatchObject({ status: "HIT", findings: ["phone"], attempts: 1 });
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("scan.completed");
  }, 40_000);

  it("reads a phone off an image in the child process (OCR)", async () => {
    const card = new Uint8Array(
      readFileSync(new URL("./fixtures/images/card.png", import.meta.url)),
    );
    const { row } = await scan(card, "image/png", "anh-dai-dien.png");
    expect(row).toMatchObject({ status: "HIT" });
    expect(row.findings).toEqual(expect.arrayContaining(["phone", "email"]));
  }, 60_000);

  it("passes a clean file", async () => {
    const { row } = await scan("Bài 5: 你好, hẹn gặp lúc 19:30 ngày 17/12/2026");
    expect(row).toMatchObject({ status: "CLEAN", findings: [] });
  }, 40_000);

  it("fails an unsupported type or a missing file at once", async () => {
    const odd = await scan("MZ", "application/x-msdownload", "a.exe");
    expect(odd.row).toMatchObject({ status: "FAILED", attempts: 1 });
    const missing = await scan(null);
    expect(missing.row).toMatchObject({ status: "FAILED", attempts: 1 });
    expect((missing.events[0]?.payload as { verdict: string }).verdict).toBe("failed");
  }, 40_000);

  it("uses its own queue, apart from event consumers", () => {
    expect(SCAN_QUEUE).toBe("scan");
    expect(queueName("notifications.notifyClass").startsWith("ev.")).toBe(true);
  });
});
