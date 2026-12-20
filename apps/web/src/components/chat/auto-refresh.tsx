/**
 * [VI] Tự làm mới trang (danh sách tin nhắn, số chưa đọc) định kỳ khi trang đang hiện và khi quay lại tab. Không chạy
 *      khi tab bị ẩn để đỡ tốn máy chủ.
 * [EN] Refreshes the page (conversation list, unread counts) periodically while visible and when the tab comes back.
 *      Skips hidden tabs to spare the server.
 * @req 4O, 10
 */
"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * [VI] Gọi `router.refresh()` mỗi `seconds` giây khi trang đang hiện. / [EN] Calls `router.refresh()` every `seconds`
 *      while the page is visible.
 * @req 4O
 */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, seconds]);
  return null;
}
