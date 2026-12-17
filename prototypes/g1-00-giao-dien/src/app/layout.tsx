/**
 * [VI] Layout gốc của bản mẫu G1-00: nạp font tiếng Việt (Be Vietnam Pro), chữ có chân cho hướng A (Noto Serif)
 *      và chữ Hán (Noto Sans SC). Script nhỏ đặt hướng giao diện + chế độ tối trước khi vẽ để không bị nháy.
 * [EN] Root layout of the G1-00 prototype: loads the Vietnamese font (Be Vietnam Pro), a serif for direction A (Noto Serif)
 *      and Chinese characters (Noto Sans SC). A tiny script applies direction + dark mode before paint to avoid a flash.
 * @req 2A.1, 2A.5, 10
 */
import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro, Noto_Sans_SC, Noto_Serif } from "next/font/google";
import { PrototypeProvider } from "@/components/prototype-provider";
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
  title: "G1-00 · Chọn hướng giao diện",
  description: "Bản mẫu 2 hướng giao diện cho hệ thống quản lý trung tâm tiếng Trung",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// [VI] Chạy trước khi vẽ: đọc ?dir= hoặc localStorage để đặt hướng và chế độ tối.
// [EN] Runs before paint: reads ?dir= or localStorage to set direction and dark mode.
const bootScript = `(()=>{try{var q=new URLSearchParams(location.search);var d=q.get('dir')||localStorage.getItem('g100-dir')||'a';var t=q.get('theme')||localStorage.getItem('g100-theme')||'light';var h=document.documentElement;h.dataset.dir=d==='b'?'b':'a';if(t==='dark')h.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      data-dir="a"
      suppressHydrationWarning
      className={`${vn.variable} ${serif.variable} ${sc.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body className="min-h-full bg-bg font-sans text-ink">
        <PrototypeProvider>{children}</PrototypeProvider>
      </body>
    </html>
  );
}
