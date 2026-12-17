/**
 * [VI] Điểm khởi động tiến trình realtime (chat, đã xem, đang gõ). Chạy riêng khỏi web vì tải
 *      kết nối lâu dài khác hẳn trang web (ADR 0001).
 * [EN] Entry point of the realtime process (chat, read receipts, typing). Runs apart from web
 *      because long-lived connections load the server very differently from pages (ADR 0001).
 * @req 4O, 11
 */
import { createHealthServer } from "./health";

// [VI] Cổng lấy từ biến môi trường, mặc định 3001. / [EN] Port from env, default 3001.
const port = Number(process.env.PORT ?? 3001);
const server = createHealthServer("realtime");

server.listen(port, () => {
  console.info(`[realtime] listening on :${String(port)}`);
});

// [VI] Tắt êm khi Docker dừng container. / [EN] Shut down cleanly when Docker stops the container.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
  });
}
