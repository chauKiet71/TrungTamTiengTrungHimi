/**
 * [VI] Test các phép đo của worker: % CPU từ hiệu số thời gian, mốc "cao liên tục từ lúc", đọc file kết quả sao lưu
 *      (chưa bật, thiếu file, file hỏng, thành công, thất bại), ổ đĩa, và kiểm tra HTTPS khi chưa cấu hình hoặc không
 *      kết nối được.
 * [EN] Worker probe tests: CPU % from time deltas, the "high since" instant, reading the backup status file (not set
 *      up, missing, corrupt, success, failure), disk, and the HTTPS check when unconfigured or unreachable.
 * @req 9.1
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  createCpuSampler,
  createHighTracker,
  readBackupStatus,
  readCertificate,
  readDisk,
  readMemory,
} from "./probes";

const dir = mkdtempSync(join(tmpdir(), "ttt-probes-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("createCpuSampler", () => {
  it("returns null first, then the busy share since the last call", () => {
    const readings = [
      { idle: 0, total: 0 },
      { idle: 250, total: 1000 },
      { idle: 250, total: 1000 },
    ];
    const sample = createCpuSampler(() => readings.shift() ?? { idle: 0, total: 0 });
    expect(sample()).toBeNull();
    expect(sample()).toBe(75);
    expect(sample()).toBeNull(); // [VI] Không có thời gian trôi. / [EN] No elapsed time.
  });
});

describe("createHighTracker", () => {
  it("keeps the first instant above the threshold and clears it below", () => {
    const track = createHighTracker(90);
    const t = (m: number) => new Date(Date.UTC(2026, 11, 18, 3, m));
    expect(track(95, t(0))).toBe(t(0).toISOString());
    expect(track(99, t(5))).toBe(t(0).toISOString());
    expect(track(90, t(6))).toBeNull();
    expect(track(91, t(7))).toBe(t(7).toISOString());
    expect(track(null, t(8))).toBeNull();
  });
});

describe("readBackupStatus", () => {
  const file = (name: string, content: string) => {
    const path = join(dir, name);
    writeFileSync(path, content);
    return path;
  };

  it("reports not set up without a path", async () => {
    expect(await readBackupStatus(undefined)).toEqual({ configured: false });
    expect(await readBackupStatus(" ")).toEqual({ configured: false });
  });

  it("reports a missing or corrupt file", async () => {
    expect(await readBackupStatus(join(dir, "none.json"))).toMatchObject({ status: "missing" });
    expect(await readBackupStatus(file("bad.json", "{not json"))).toMatchObject({
      status: "unreadable",
    });
    expect(await readBackupStatus(file("odd.json", '{"status":"weird"}'))).toMatchObject({
      status: "unreadable",
    });
  });

  it("reads the format written by infra/backup/backup.sh", async () => {
    const ok = file(
      "ok.json",
      '{"status":"ok","step":"done","startedAt":"2026-12-17T19:30:00Z","finishedAt":"2026-12-17T19:41:07Z","snapshot":"ab12","bytes":1288490188}\n',
    );
    expect(await readBackupStatus(ok)).toEqual({
      configured: true,
      status: "ok",
      step: "done",
      startedAt: "2026-12-17T19:30:00.000Z",
      finishedAt: "2026-12-17T19:41:07.000Z",
      bytes: 1288490188,
    });
    const failed = file(
      "failed.json",
      '{"status":"failed","step":"upload","startedAt":"2026-12-17T19:30:00Z","finishedAt":"2026-12-17T19:31:00Z","snapshot":"","bytes":0}',
    );
    expect(await readBackupStatus(failed)).toMatchObject({ status: "failed", step: "upload" });
  });
});

describe("readDisk and readMemory", () => {
  it("measures the working directory's filesystem and RAM", async () => {
    const disk = await readDisk(dir);
    expect(disk?.totalBytes).toBeGreaterThan(0);
    expect(disk?.usedPct).toBeGreaterThanOrEqual(0);
    expect(disk?.usedPct).toBeLessThanOrEqual(100);
    expect(await readDisk(join(dir, "does-not-exist"))).toBeNull();
    const memory = readMemory();
    expect(memory.totalBytes).toBeGreaterThan(0);
    expect(memory.usedPct).toBeGreaterThan(0);
  });
});

describe("readCertificate", () => {
  it("reports not set up without a host", async () => {
    expect(await readCertificate(undefined, undefined)).toEqual({ configured: false });
  });

  it("returns no expiry and an error when nothing listens", async () => {
    const result = await readCertificate("ttt.example.vn", "127.0.0.1:1", 2000);
    expect(result).toMatchObject({ configured: true, host: "ttt.example.vn", validTo: null });
    expect(result.configured && result.error).toBeTruthy();
  });
});
