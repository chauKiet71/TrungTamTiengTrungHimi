/**
 * [VI] Test bộ chạy tiến trình con (G5-01, "quét không làm chậm chat"): trích chữ thật qua `scan-child.ts`, loại file
 *      lạ báo `UnsupportedFileError`, quét quá giờ thì tiến trình con bị giết và job sau chạy trên tiến trình mới, và
 *      trong lúc tiến trình con giữ CPU 100% thì vòng sự kiện của tiến trình chính vẫn trễ dưới 50 ms.
 * [EN] Child runner tests (G5-01, "scanning does not slow chat"): real extraction through `scan-child.ts`, an odd type
 *      reports `UnsupportedFileError`, a timed-out scan kills the child and the next job runs on a fresh one, and while
 *      the child burns 100% CPU the main process's event loop stays under 50 ms of delay.
 * @req 6.3.6, 9.1
 */
import { monitorEventLoopDelay } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ScanChildError, ScanTimeoutError, createScanRunner, type ScanRunner } from "./runner";

const tsx = ["--import", "tsx"];
const entry = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const bytes = (text: string) => new TextEncoder().encode(text);
const runners: ScanRunner[] = [];

function runner(path: string, timeoutMs = 20_000) {
  const created = createScanRunner({
    entry: entry(path),
    execArgv: tsx,
    timeoutMs,
    nice: 10,
    maxOldSpaceMb: 256,
  });
  runners.push(created);
  return created;
}

afterEach(async () => {
  await Promise.all(runners.splice(0).map((item) => item.close()));
});

describe("createScanRunner", () => {
  it("extracts text in the real child process", async () => {
    const scan = runner("../scan-child.ts");
    const extract = await scan.extract({
      bytes: bytes("Gọi 0912 345 678"),
      contentType: "text/plain",
      fileName: "ghi-chu.txt",
    });
    expect(extract.parts).toEqual([
      { source: "file_name", text: "ghi-chu.txt" },
      { source: "document", text: "Gọi 0912 345 678" },
    ]);
    expect(scan.pid()).not.toBe(process.pid);
  }, 30_000);

  it("reports an unsupported type by error name only", async () => {
    const scan = runner("../scan-child.ts");
    const failure = await scan
      .extract({ bytes: bytes("x"), contentType: "application/x-msdownload", fileName: null })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ScanChildError);
    expect((failure as ScanChildError).childError).toBe("UnsupportedFileError");
  }, 30_000);

  it("kills a hung child and recovers on the next job", async () => {
    const scan = runner("./fixtures/busy-child.ts", 3000);
    const hung = await scan
      .extract({ bytes: bytes("a"), contentType: "text/plain", fileName: "hang" })
      .catch((error: unknown) => error);
    expect(hung).toBeInstanceOf(ScanTimeoutError);
    const next = await scan.extract({
      bytes: bytes("b"),
      contentType: "text/plain",
      fileName: "10",
    });
    expect(next.parts[0]?.text).toBe("b");
  }, 30_000);

  it("keeps the main event loop responsive while the child burns CPU", async () => {
    const scan = runner("./fixtures/busy-child.ts");
    // [VI] Khởi động tiến trình con trước (nạp tsx tốn CPU của chính nó). / [EN] Warm the child first.
    await scan.extract({ bytes: bytes("warm"), contentType: "text/plain", fileName: "1" });
    const delay = monitorEventLoopDelay({ resolution: 10 });
    delay.enable();
    const ticks: number[] = [];
    const timer = setInterval(() => ticks.push(Date.now()), 20);
    await scan.extract({ bytes: bytes("nặng"), contentType: "text/plain", fileName: "1500" });
    clearInterval(timer);
    delay.disable();
    expect(ticks.length).toBeGreaterThan(40);
    expect(delay.percentile(99) / 1e6).toBeLessThan(50);
  }, 30_000);
});
