/**
 * [VI] Cấu hình Playwright cho test đầu-cuối (G1-14). Chạy trên máy chủ dev của apps/web (cần hộp thư SMS giả lập), một
 *      luồng chạy để các test không tranh nhau máy chủ dev. Hai cỡ màn hình: máy tính và điện thoại. Mặc định dùng
 *      Google Chrome đã cài trên máy (máy dev và runner GitHub đều có), khỏi tải trình duyệt riêng.
 *      Biến môi trường: E2E_BASE_URL (mặc định http://localhost:3000), E2E_BROWSER_CHANNEL (mặc định "chrome";
 *      đặt rỗng để dùng Chromium của Playwright).
 * [EN] Playwright config for the end-to-end tests (G1-14). Runs against the apps/web dev server (the fake SMS inbox is
 *      needed) with one worker so tests never fight over the dev server. Two screen sizes: desktop and phone. Uses the
 *      installed Google Chrome by default (dev machines and GitHub runners have it), so no browser download.
 *      Environment: E2E_BASE_URL (default http://localhost:3000), E2E_BROWSER_CHANNEL (default "chrome"; set it empty
 *      to use Playwright's own Chromium).
 * @req 13
 * @see implementation-plan G1-14
 */
import { defineConfig, devices } from "@playwright/test";
import { loadRootEnv } from "@ttt/db";
import { fileURLToPath } from "node:url";

// [VI] Đọc .env ở gốc repo (không ghi đè biến đã có, như trên CI). / [EN] Read the root .env (never overrides set vars, as on CI).
loadRootEnv();

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const channel = process.env.E2E_BROWSER_CHANNEL ?? "chrome";
const onCi = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./src",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: onCi,
  retries: onCi ? 1 : 0,
  // [VI] Lần đầu mở một trang, máy chủ dev phải biên dịch nên chậm. / [EN] Dev server compiles each page on first visit.
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: onCi ? [["list"], ["html", { open: "never" }]] : [["list"]],
  globalSetup: "./src/global-setup.ts",
  globalTeardown: "./src/global-teardown.ts",
  use: {
    baseURL,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    navigationTimeout: 90_000,
    actionTimeout: 20_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) },
    },
    {
      name: "phone",
      use: { ...devices["Pixel 7"], ...(channel ? { channel } : {}) },
    },
  ],
  webServer: {
    command: "pnpm --filter @ttt/web dev",
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    url: `${baseURL}/dang-nhap`,
    reuseExistingServer: !onCi,
    timeout: 240_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
