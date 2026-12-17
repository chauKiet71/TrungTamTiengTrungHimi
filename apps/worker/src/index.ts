/**
 * [VI] Điểm khởi động worker: sau này chạy outbox dispatcher (G2-04), nhắc học phí (G2-14),
 *      đối soát SePay (G2-17), dọn dữ liệu theo hạn lưu (G6-06), quét file (G5). Tác vụ định kỳ
 *      tính theo giờ Asia/Ho_Chi_Minh.
 * [EN] Worker entry point: later runs the outbox dispatcher (G2-04), tuition reminders (G2-14),
 *      SePay reconciliation (G2-17), retention cleanup (G6-06) and file scanning (G5). Scheduled
 *      jobs use Asia/Ho_Chi_Minh time.
 * @req 11, I.4, I.5, 8.1
 */
import { createShutdown } from "./shutdown";

// [VI] Giữ tiến trình sống cho tới khi có hàng đợi thật. / [EN] Keep the process alive until real queues exist.
const keepAlive = setInterval(() => undefined, 60_000);
const shutdown = createShutdown();
shutdown.add(() => {
  clearInterval(keepAlive);
});

console.info("[worker] started");

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    void shutdown.run().then((errors) => {
      for (const error of errors) console.error("[worker] shutdown error", error);
      process.exit(errors.length === 0 ? 0 : 1);
    });
  });
}
