/**
 * [VI] Test cấu hình bộ quét (G5-01): mặc định 1 file một lúc, nice 10, quá giờ 2 phút; giá trị sai hoặc quá lớn bị kẹp
 *      lại; đường dẫn tiến trình con đúng cho chế độ dev (tsx) và bản build.
 * [EN] Scanner configuration tests (G5-01): defaults of 1 file at a time, nice 10, a 2-minute timeout; bad or huge
 *      values are clamped; the child path is right for dev (tsx) and for the build.
 * @req 6.3.6, 9.1
 */
import { describe, expect, it } from "vitest";
import { readScanConfig, scanChildEntry } from "./service";

describe("readScanConfig", () => {
  it("uses low-impact defaults", () => {
    expect(readScanConfig({})).toEqual({
      concurrency: 1,
      timeoutMs: 120_000,
      nice: 10,
      maxOldSpaceMb: 768,
    });
  });

  it("clamps bad and out-of-range values", () => {
    expect(
      readScanConfig({
        SCAN_CONCURRENCY: "64",
        SCAN_TIMEOUT_MS: "10",
        SCAN_NICE: "-5",
        SCAN_MAX_MEMORY_MB: "abc",
      }),
    ).toEqual({ concurrency: 4, timeoutMs: 5_000, nice: 0, maxOldSpaceMb: 768 });
  });
});

describe("scanChildEntry", () => {
  it("runs the TypeScript child through tsx in dev", () => {
    const dev = scanChildEntry("file:///C:/repo/apps/worker/src/index.ts");
    expect(dev.entry.replaceAll("\\", "/")).toMatch(/\/repo\/apps\/worker\/src\/scan-child\.ts$/);
    expect(dev.execArgv).toEqual(["--import", "tsx"]);
  });

  it("runs the bundled child in production", () => {
    const built = scanChildEntry("file:///C:/repo/apps/worker/dist/index.js");
    expect(built.entry.replaceAll("\\", "/")).toMatch(
      /\/repo\/apps\/worker\/dist\/scan-child\.js$/,
    );
    expect(built.execArgv).toEqual([]);
  });
});
