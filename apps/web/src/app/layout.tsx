/**
 * [VI] Khung HTML gốc của app web: tiếng Việt, chặn lập chỉ mục. Font và design token hướng A
 *      được thêm ở G1-12 từ packages/ui.
 * [EN] Root HTML shell of the web app: Vietnamese, not indexable. Fonts and direction A design
 *      tokens arrive in G1-12 from packages/ui.
 * @req 9, 10
 */
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trung tâm tiếng Trung",
  robots: { index: false, follow: false },
};

/**
 * [VI] Bố cục gốc bọc mọi trang. / [EN] Root layout that wraps every page.
 * @req 10
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
