import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // [VI] Ẩn nút dev của Next để không che thanh điều hướng dưới đáy khi duyệt giao diện.
  // [EN] Hide the Next dev badge so it does not cover the bottom navigation during design review.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
