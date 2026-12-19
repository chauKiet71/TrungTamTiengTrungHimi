/**
 * [VI] Layout gốc bản mẫu trang chủ Chủ TT theo bộ nhận diện Himi: Nunito (tiêu đề bo tròn), Inter (nội dung), Noto Sans SC (chữ Hán).
 * [EN] Root layout of the owner-home prototype in the Himi brand: Nunito (rounded headings), Inter (body), Noto Sans SC (Chinese).
 */
import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_SC, Nunito } from "next/font/google";
import { ProtoProvider } from "@/components/proto";
import "./globals.css";

const heading = Nunito({
  variable: "--font-nunito",
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800", "900"],
  display: "swap",
});

const body = Inter({
  variable: "--font-inter",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const sc = Noto_Sans_SC({ variable: "--font-sc", weight: ["500", "700"], display: "swap", preload: false });

export const metadata: Metadata = {
  title: "Trang chủ Chủ trung tâm · 4 phiên bản · Himi Chinese",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FF4C3B" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${heading.variable} ${body.variable} ${sc.variable} h-full antialiased`}>
      <body className="min-h-full bg-paper font-sans text-ink">
        <ProtoProvider>{children}</ProtoProvider>
      </body>
    </html>
  );
}
