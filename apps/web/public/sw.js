/**
 * [VI] Service worker của Himi Chinese (4O, 10, G4-06): nhận Web Push và hiện thông báo với câu chung máy chủ gửi (không
 *      có nội dung tin), bấm vào thì mở đúng trang trong app. Không lưu cache trang nào: dữ liệu học phí, lịch học luôn
 *      lấy mới từ máy chủ.
 * [EN] Himi Chinese service worker (4O, 10, G4-06): receives Web Push and shows the generic line the server sent (never
 *      message content); a click opens the matching page inside the app. Caches no pages: tuition and schedule data is
 *      always fetched fresh.
 * @req 4O, 10, 13
 */
const FALLBACK_URL = "/thong-bao";

/** [VI] Chỉ nhận đường dẫn trong app. / [EN] Accepts in-app paths only. */
const inAppPath = (value) =>
  typeof value === "string" &&
  value.startsWith("/") &&
  !value.startsWith("//") &&
  !value.includes("\\")
    ? value
    : FALLBACK_URL;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title : "Himi Chinese";
  const body = typeof data.body === "string" ? data.body : "Bạn có thông báo mới.";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      lang: "vi",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url: inAppPath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    inAppPath(event.notification.data && event.notification.data.url),
    self.location.origin,
  ).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target);
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
