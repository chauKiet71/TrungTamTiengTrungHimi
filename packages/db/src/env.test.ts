/**
 * [VI] Test tìm .env gốc: đi ngược lên tới thư mục có pnpm-workspace.yaml, từ bất kỳ thư mục con nào.
 * [EN] Tests for locating the root .env: walks up to the folder holding pnpm-workspace.yaml from any sub-folder.
 * @req 9
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadRootEnv, rootEnvFile } from "./env";

const root = mkdtempSync(join(tmpdir(), "ttt-env-"));
writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n");
const deep = join(root, "apps", "web", "src");
mkdirSync(deep, { recursive: true });

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("rootEnvFile", () => {
  it("tìm thấy gốc từ thư mục con sâu / finds the root from a deep sub-folder", () => {
    expect(rootEnvFile(deep)).toBe(join(root, ".env"));
    expect(rootEnvFile(root)).toBe(join(root, ".env"));
  });

  it("không có .env thì không nạp gì / loads nothing when .env is missing", () => {
    expect(loadRootEnv(rootEnvFile(deep))).toBe(false);
  });

  it("gốc thật của repo này có pnpm-workspace.yaml / this repo's real root is found", () => {
    expect(rootEnvFile().endsWith(".env")).toBe(true);
  });
});
