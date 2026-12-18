/**
 * [VI] Điểm khởi động worker. Hiện chạy các tác vụ định kỳ của G1-15 theo lịch trong `JOBS`: thu số liệu máy chủ mỗi
 *      phút, kiểm tra chứng chỉ HTTPS mỗi giờ, tạo partition audit, xóa phiên cũ, xóa nhật ký lỗi cũ mỗi đêm. Mỗi lần
 *      chạy ghi nhịp chạy vào JobHeartbeat cho ô "Tình trạng hệ thống". Sau này thêm outbox dispatcher (G2-04), nhắc
 *      học phí (G2-14), đối soát SePay (G2-17), dọn dữ liệu theo hạn lưu (G6-06), quét file (G5).
 * [EN] Worker entry point. Currently runs the G1-15 scheduled jobs per `JOBS`: host metrics every minute, HTTPS
 *      certificate check hourly, audit partitions, old session cleanup and old error cleanup nightly. Each run writes a
 *      heartbeat to JobHeartbeat for the system health tile. Later: outbox dispatcher (G2-04), tuition reminders
 *      (G2-14), SePay reconciliation (G2-17), retention cleanup (G6-06), file scanning (G5).
 * @req 9.1, 11, I.4, I.5, 8.1
 */
import {
  installProcessErrorHandlers,
  JOBS,
  JOB_NAMES,
  lastSuccessfulRuns,
  opsRuntime,
  runJob,
  type JobName,
} from "@ttt/domain/ops";
import { createJobWork, readConfig } from "./jobs";
import { isDue, type JobState } from "./schedule";
import { createShutdown } from "./shutdown";

/** [VI] Bao lâu xem lịch một lần. / [EN] How often the schedule is checked. */
const TICK_MS = 30_000;

installProcessErrorHandlers(opsRuntime, "worker");

const deps = opsRuntime();
const work = createJobWork(deps, readConfig());
const states = new Map<JobName, JobState>(
  JOB_NAMES.map((job) => [job, { lastStartedAt: null, lastSuccessAt: null }]),
);

/**
 * [VI] Chạy lần lượt các tác vụ đến hạn. DB lỗi thì chỉ in tên lỗi, lần xem lịch sau thử lại.
 * [EN] Runs the due jobs one after another. A DB error only logs the error name; the next tick retries.
 */
async function tick(): Promise<void> {
  for (const job of JOB_NAMES) {
    const state = states.get(job);
    if (state === undefined || !isDue(JOBS[job].schedule, state, deps.now())) continue;
    state.lastStartedAt = deps.now();
    try {
      const result = await runJob(deps, job, work[job]);
      if (result.ok) {
        state.lastSuccessAt = deps.now();
        // [VI] Tác vụ mỗi phút không in log khi ổn, tránh rác nhật ký. / [EN] Per-minute jobs stay quiet when fine.
        if (JOBS[job].schedule.kind === "daily") {
          console.info(`[worker] ${job} xong / done in ${String(result.durationMs)}ms`);
        }
      } else {
        console.error(`[worker] ${job} lỗi / failed: ${result.error}`);
      }
    } catch (error) {
      console.error(
        `[worker] ${job} không ghi được nhịp chạy / could not record heartbeat:`,
        error instanceof Error ? error.name : typeof error,
      );
    }
  }
}

let running: Promise<void> = Promise.resolve();
let stopped = false;

/**
 * [VI] Nạp lần thành công gần nhất từ DB (để không chạy lại tác vụ hằng ngày đã chạy), rồi bắt đầu xem lịch.
 * [EN] Loads the latest successes from the DB (so daily jobs that already ran are not repeated), then starts ticking.
 */
async function start(): Promise<void> {
  try {
    for (const [job, at] of await lastSuccessfulRuns(deps)) {
      const state = states.get(job as JobName);
      if (state !== undefined) state.lastSuccessAt = at;
    }
  } catch (error) {
    console.error(
      "[worker] chưa đọc được nhịp chạy cũ / could not read past heartbeats:",
      error instanceof Error ? error.name : typeof error,
    );
  }
  const loop = () => {
    if (stopped) return;
    running = tick().finally(() => {
      if (!stopped) timer = setTimeout(loop, TICK_MS);
    });
  };
  let timer: NodeJS.Timeout | undefined;
  loop();
  // [VI] Bộ tắt chạy ngược thứ tự: dừng xem lịch và chờ tác vụ đang chạy trước, rồi mới đóng DB.
  // [EN] Shutdown runs in reverse: stop ticking and await the running job first, then close the DB.
  shutdown.add(() => deps.db.$disconnect());
  shutdown.add(async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  });
}

const shutdown = createShutdown();
void start();
console.info("[worker] started");

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    void shutdown.run().then((errors) => {
      for (const error of errors) {
        console.error(
          "[worker] shutdown error",
          error instanceof Error ? error.name : typeof error,
        );
      }
      process.exit(errors.length === 0 ? 0 : 1);
    });
  });
}
