/**
 * [VI] Manifest PWA (mục 10, G4-06): cài được như ứng dụng trên điện thoại và máy tính, tên Himi Chinese, mở trang chủ,
 *      hiện như app riêng (không thanh địa chỉ), biểu tượng có bản maskable cho Android.
 * [EN] PWA manifest (section 10, G4-06): installable on phones and desktops as Himi Chinese, opening the home page as a
 *      standalone app (no address bar), with icons including a maskable version for Android.
 * @req 10, 4O
 */
import type { MetadataRoute } from "next";

/**
 * [VI] Manifest phục vụ ở `/manifest.webmanifest`. / [EN] The manifest served at `/manifest.webmanifest`.
 * @req 10
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Himi Chinese",
    short_name: "Himi",
    description: "Lịch học, lớp, học phí và thông báo của trung tâm tiếng Trung Himi.",
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f6f7",
    theme_color: "#f6f6f7",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
