/**
 * [VI] Trang `/dev/ui`: bộ sưu tập mọi thành phần giao diện dùng chung (`@ttt/ui`) với dữ liệu mẫu, có công tắc chuyển
 *      trạng thái Đang tải / Trống / Lỗi / Sẵn sàng để soát cả 4 trạng thái của mỗi thành phần (tiêu chí G1-12). Chỉ có
 *      khi chạy dev; production luôn trả 404 như `/dev/sms`.
 * [EN] The `/dev/ui` page: a gallery of every shared UI component (`@ttt/ui`) with sample data, plus a switch between
 *      Loading / Empty / Error / Ready so all four states of each component can be checked (G1-12 acceptance). Dev
 *      only; production always returns 404 like `/dev/sms`.
 * @req 10
 * @see implementation-plan 2A.3
 */
import { todayInVietnam } from "@ttt/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Gallery } from "./gallery";

export const metadata: Metadata = { title: "Thư viện giao diện (dev)", robots: { index: false } };

/**
 * [VI] Trang thư viện giao diện. / [EN] The UI gallery page.
 * @req 10
 */
export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={<div className="min-h-dvh" aria-hidden />}>
      <GalleryToday />
    </Suspense>
  );
}

/**
 * [VI] Lấy ngày hôm nay lúc có request (không đóng băng lúc build) rồi vẽ thư viện.
 * [EN] Reads today's date at request time (not frozen at build) and renders the gallery.
 */
async function GalleryToday() {
  await connection();
  return <Gallery today={todayInVietnam(new Date())} />;
}
