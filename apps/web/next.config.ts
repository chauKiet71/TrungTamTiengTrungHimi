// [VI] Cấu hình Next.js cho app web. Gói nội bộ @ttt/* được Turbopack tự biên dịch, không cần transpilePackages.
//      Khi chạy trên máy dev, nạp .env ở gốc repo (DATABASE_URL, REDIS_URL); biến đã có trong môi trường luôn thắng.
// [EN] Next.js config for the web app. Turbopack compiles internal @ttt/* packages itself; no transpilePackages needed.
//      On a dev machine the repo-root .env is loaded (DATABASE_URL, REDIS_URL); variables already set always win.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // [VI] Thư viện native/driver chạy thẳng trong Node, không đóng gói. / [EN] Native libs and drivers run in Node unbundled.
  serverExternalPackages: ["@node-rs/argon2", "pg", "redis"],
  // [VI] Không cho máy tìm kiếm lập chỉ mục (mục 9), chặn nhúng trang vào iframe của trang khác.
  // [EN] Keep search engines out (section 9) and refuse to be framed by other sites.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
