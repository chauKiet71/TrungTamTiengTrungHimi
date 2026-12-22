/**
 * [VI] Test tích hợp giới hạn thời gian của transaction với Postgres thật: quá giờ thì Postgres ngắt giữa lệnh (không
 *      chờ lệnh chạy hết), không dòng nào được lưu, và pool vẫn dùng tiếp được.
 * [EN] Transaction time limit integration test against a real Postgres: past the limit Postgres cuts the running
 *      statement (no waiting for it to finish), no row is stored, and the pool keeps working.
 * @req 11
 * @see ADR-0002
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getDb, transactionRunner } from "./runtime";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const SLOW_SECONDS = 4;

describe.skipIf(!process.env.DATABASE_URL)("transactionRunner (integration)", () => {
  it("quá giờ thì ngắt ngay giữa lệnh và không lưu gì / cuts mid-statement and stores nothing", async () => {
    const db = getDb();
    const username = `tx-${randomBytes(6).toString("hex")}`;
    const started = Date.now();
    await expect(
      transactionRunner(db, { timeoutMs: 500 })(async (tx) => {
        await tx.user.create({ data: { username, displayName: "Thử quá giờ", passwordHash: "x" } });
        await tx.$executeRaw`SELECT pg_sleep(${SLOW_SECONDS})`;
      }),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(SLOW_SECONDS * 1000);
    expect(await db.user.count({ where: { username } })).toBe(0);
  });

  it("trong giờ thì lưu bình thường, giới hạn không dính sang lệnh sau / commits in time, limit does not leak", async () => {
    const db = getDb();
    const value = await transactionRunner(db, { timeoutMs: 2_000 })(
      (tx) => tx.$queryRaw<{ t: string }[]>`SELECT current_setting('transaction_timeout') AS t`,
    );
    expect(value[0]?.t).toBe("2s");
    const after = await db.$queryRaw<
      { t: string }[]
    >`SELECT current_setting('transaction_timeout') AS t`;
    expect(after[0]?.t).toBe("0");
  });
});
