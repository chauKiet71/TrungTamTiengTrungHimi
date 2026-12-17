// [VI] Cấu hình Next.js cho app web. Gói nội bộ @ttt/* được Turbopack tự biên dịch, không cần transpilePackages.
// [EN] Next.js config for the web app. Turbopack compiles internal @ttt/* packages itself; no transpilePackages needed.
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // [VI] Không cho máy tìm kiếm lập chỉ mục (mục 9). Caddy cũng gắn header này ở G1-03.
  // [EN] Keep search engines out (section 9). Caddy adds the same header in G1-03.
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
};

export default nextConfig;
