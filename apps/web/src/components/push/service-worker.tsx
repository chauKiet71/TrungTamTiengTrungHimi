/**
 * [VI] Đăng ký service worker `/sw.js` một lần khi app mở (G4-06), để cài được như app (PWA) và nhận thông báo đẩy.
 *      Trình duyệt không hỗ trợ hoặc lỗi thì bỏ qua lặng lẽ: app vẫn chạy bình thường.
 * [EN] Registers the `/sw.js` service worker once when the app opens (G4-06), for PWA install and push. Unsupported
 *      browsers or failures are ignored quietly: the app keeps working.
 * @req 4O, 10
 */
"use client";
import { useEffect } from "react";

/**
 * [VI] Thành phần ẩn đăng ký service worker. / [EN] Hidden component registering the service worker.
 * @req 10
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => undefined);
  }, []);
  return null;
}
