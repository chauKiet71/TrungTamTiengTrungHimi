/**
 * [VI] Khung HTML gốc của app web: tiếng Việt, chặn lập chỉ mục, font Be Vietnam Pro (chữ thường), Noto Serif
 *      (tiêu đề hướng A) và Noto Sans SC (chữ Hán). Chế độ tối theo cài đặt hệ điều hành, đặt trước khi vẽ để không nháy.
 * [EN] Root HTML shell of the web app: Vietnamese, not indexable, with Be Vietnam Pro (body), Noto Serif
 *      (direction A headings) and Noto Sans SC (Chinese). Dark mode follows the OS and is applied before paint
 *      to avoid a flash.
 * @req 9, 10
 * @see implementation-plan 2A.5
 */
import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Noto_Sans_SC, Noto_Serif } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const vn = Be_Vietnam_Pro({
  variable: "--font-vn",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const serif = Noto_Serif({
  variable: "--font-serif",
  subsets: ["latin", "vietnamese"],
  weight: ["500", "600", "700"],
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
  title: { default: "Trung tâm tiếng Trung", template: "%s · Trung tâm tiếng Trung" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f3ec" },
    { media: "(prefers-color-scheme: dark)", color: "#15120f" },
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
      className={`${vn.variable} ${serif.variable} ${sc.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-bg font-sans text-ink">{children}</body>
    </html>
  );
}
