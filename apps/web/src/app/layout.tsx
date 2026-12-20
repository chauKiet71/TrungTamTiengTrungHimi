/**
 * [VI] Khung HTML gốc của app web: tiếng Việt, chặn lập chỉ mục, font theo bộ nhận diện Himi: Inter (chữ thường),
 *      Nunito (tiêu đề, thay cho Himi Rounded) và Noto Sans SC (chữ Hán). Chế độ tối theo cài đặt hệ điều hành, đặt
 *      trước khi vẽ để không nháy.
 * [EN] Root HTML shell of the web app: Vietnamese, not indexable, with the Himi identity fonts: Inter (body), Nunito
 *      (headings, standing in for Himi Rounded) and Noto Sans SC (Chinese). Dark mode follows the OS and is applied
 *      before paint to avoid a flash.
 *      G4-06: đăng ký service worker `/sw.js` (PWA, thông báo đẩy); manifest ở `app/manifest.ts`.
 *      G4-06: registers the `/sw.js` service worker (PWA, push); the manifest lives in `app/manifest.ts`.
 * @req 9, 10
 * @see implementation-plan 2A.5
 */
import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_SC, Nunito } from "next/font/google";
import type { ReactNode } from "react";
import { ServiceWorkerRegister } from "@/components/push/service-worker";
import "./globals.css";

const vn = Inter({
  variable: "--font-vn",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const heading = Nunito({
  variable: "--font-heading-face",
  subsets: ["latin", "vietnamese"],
  weight: ["700", "800", "900"],
  display: "swap",
});

// [VI] Chữ Hán rất nặng nên không preload, trình duyệt tải theo ký tự cần dùng.
// [EN] Chinese glyphs are heavy, so no preload: the browser fetches only the slices it needs.
const sc = Noto_Sans_SC({
  variable: "--font-sc",
  weight: ["400", "500", "700"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "Himi Chinese", template: "%s · Himi Chinese" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f7" },
    { media: "(prefers-color-scheme: dark)", color: "#141415" },
  ],
};

// [VI] Chạy trước khi vẽ: lựa chọn đã lưu (G1-12 thêm nút đổi) hoặc theo hệ điều hành.
// [EN] Runs before paint: a saved choice (G1-12 adds the toggle) or the OS preference.
const themeScript = `(()=>{try{var t=localStorage.getItem('ttt-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}})();`;

/**
 * [VI] Bố cục gốc bọc mọi trang. / [EN] Root layout that wraps every page.
 * @req 10
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${vn.variable} ${heading.variable} ${sc.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-bg font-sans text-ink">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
