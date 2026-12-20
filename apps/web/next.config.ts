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
  // [VI] Bản standalone cho image Docker (G1-13); gốc truy vết là gốc monorepo để lấy đủ gói @ttt/* và node_modules.
  // [EN] Standalone output for the Docker image (G1-13); trace from the monorepo root to pick up @ttt/* and node_modules.
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // [VI] Thư viện native/driver chạy thẳng trong Node, không đóng gói; ExcelJS (G2-22) cũng vậy vì nặng và dùng require động.
  // [EN] Native libs and drivers run in Node unbundled; so does ExcelJS (G2-22), which is heavy and uses dynamic requires.
  serverExternalPackages: ["@node-rs/argon2", "pg", "redis", "exceljs"],
  experimental: {
    // [VI] Scan giấy tờ tối đa 10 MB (G1-10), tài liệu học tập tối đa 20 MB (G2-08), cộng phần đầu form. Máy chủ vẫn
    //      kiểm lại giới hạn của từng loại.
    // [EN] Document scans up to 10 MB (G1-10), learning materials up to 20 MB (G2-08), plus form overhead. The server
    //      still enforces each kind's own limit.
    serverActions: { bodySizeLimit: "21mb" },
    proxyClientMaxBodySize: "21mb",
  },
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
      // [VI] Service worker (G4-06) luôn lấy bản mới, đúng kiểu JS, chỉ chạy script cùng nguồn.
      // [EN] The service worker (G4-06) is always fetched fresh, as JS, allowed to run same-origin scripts only.
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
