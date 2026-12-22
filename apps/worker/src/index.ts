/**
 * [VI] Điểm khởi động worker. Chạy các tác vụ định kỳ theo lịch trong `JOBS` (G1-15): thu số liệu máy chủ mỗi phút,
 *      kiểm tra chứng chỉ HTTPS mỗi giờ, tạo partition audit, xóa phiên cũ, xóa nhật ký lỗi cũ, dọn sự kiện cũ mỗi đêm.
 *      Mỗi lần chạy ghi nhịp chạy vào JobHeartbeat cho ô "Tình trạng hệ thống". G2-04: phát sự kiện outbox (nghe
 *      `outbox_new`, tự hỏi lại mỗi giây) và chạy consumer trên BullMQ. G2-14: nhắc học phí 15 phút/lần. G4-02: đóng phòng gọi video hết giờ mỗi phút. G4-06: gửi thông báo đẩy mỗi phút. Sau này thêm
 *      đối soát SePay (G2-17), dọn dữ liệu theo hạn lưu (G6-06), quét file (G5).
 * [EN] Worker entry point. Runs the scheduled jobs per `JOBS` (G1-15): host metrics every minute, HTTPS certificate
 *      check hourly, audit partitions, old session/error/event cleanup nightly. Each run writes a heartbeat to
 *      JobHeartbeat for the system health tile. G2-04: dispatches outbox events (listening to `outbox_new`, polling
 *      every second) and runs consumers on BullMQ. G2-14: tuition reminders every 15 minutes. G4-02: closes expired video call rooms every minute. G4-06: sends pushes every minute. Later: SePay
 *      reconciliation (G2-17), retention cleanup (G6-06), file scanning (G5).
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
import { academicRuntime, sweepReservations } from "@ttt/domain/academic";
import { callsRuntime, closeExpiredCalls } from "@ttt/domain/calls";
import { chatSeenSince, syncClassGroups } from "@ttt/domain/chat";
import { consumerRoutes, dispatchPending, eventsRuntime, purgeOldEvents } from "@ttt/domain/events";
import { pushRuntime, sendPendingPushes } from "@ttt/domain/notifications";
import { importsRuntime, sweepImports } from "@ttt/domain/imports";
import { invoicingRuntime, issuePendingInvoices } from "@ttt/domain/invoicing";
import { leadsRuntime, remindDueAppointments, sweepLeads } from "@ttt/domain/leads";
import { paymentsRuntime, reconcileSepay, sepayApiFromEnv } from "@ttt/domain/payments";
import { runTuitionReminders, tuitionRuntime } from "@ttt/domain/tuition";
import { createEventBus } from "./events/bus";
import { createDispatcher } from "./events/dispatcher";
import { CONSUMERS } from "./events/registry";
import { createJobWork, readConfig } from "./jobs";
import { startScanning, type Scanning } from "./scan/service";
import { isDue, type JobState } from "./schedule";
import { createShutdown } from "./shutdown";

/** [VI] Bao lâu xem lịch một lần. / [EN] How often the schedule is checked. */
const TICK_MS = 30_000;

installProcessErrorHandlers(opsRuntime, "worker");

const deps = opsRuntime();

// [VI] G2-04: phát sự kiện outbox cho consumer qua BullMQ. Chưa có consumer nào thì không mở kết nối Redis nào.
// [EN] G2-04: outbox events go to consumers through BullMQ. With no consumers, no Redis connection is opened.
const eventsDeps = eventsRuntime();
const routes = consumerRoutes(CONSUMERS);
const redisUrl = process.env.REDIS_URL?.trim() ?? "";
if (routes.all.length > 0 && redisUrl === "") {
  throw new Error(
    "[worker] thiếu REDIS_URL cho hàng đợi sự kiện / REDIS_URL missing for event queues",
  );
}
const bus = createEventBus({ redisUrl, routes, deps: eventsDeps });
const dispatch = () => dispatchPending(eventsDeps, routes, bus.enqueue);
const dispatcher = createDispatcher({ dispatch, connectionString: process.env.DATABASE_URL });
const work = createJobWork(deps, readConfig(), {
  dispatch,
  cleanup: () => purgeOldEvents(eventsDeps),
  remindTuition: () => runTuitionReminders(tuitionRuntime()),
  reconcileSepay: () => reconcileSepay(paymentsRuntime(), sepayApiFromEnv()),
  sweepReservations: () => sweepReservations(academicRuntime()),
  closeExpiredCalls: () => closeExpiredCalls(callsRuntime()),
  sendPushes: async () => {
    const push = pushRuntime();
    if (!push) return { skipped: true, sent: 0 };
    // [VI] Tin chat đã xem thì không push (G4-06). / [EN] Seen chat messages are not pushed (G4-06).
    const chatSeen = (userId: string, conversationId: string, since: Date) =>
      chatSeenSince(push.db, userId, conversationId, since);
    const { skipped: chatSkipped, ...run } = await sendPendingPushes({ ...push, chatSeen });
    return { skipped: false, chatSkipped, ...run };
  },
  sweepImports: () => sweepImports(importsRuntime()),
  sweepLeads: () => sweepLeads(leadsRuntime()),
  remindLeadAppointments: () => remindDueAppointments(leadsRuntime()),
  issueInvoices: () => issuePendingInvoices(invoicingRuntime()),
  syncChatGroups: () => syncClassGroups(deps.db, deps.now()),
});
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
  bus.startConsumers();
  await dispatcher.start();
  // [VI] G5-01: hàng đợi quét ảnh/file riêng, tiến trình con hạ ưu tiên CPU. / [EN] G5-01: own scan queue, low-priority child.
  const scanning: Scanning | null =
    redisUrl === "" ? null : await startScanning({ redisUrl, callerUrl: import.meta.url });
  if (!scanning)
    console.error("[worker] thiếu REDIS_URL, chưa bật quét / REDIS_URL missing, scanning off");
  // [VI] Bộ tắt chạy ngược thứ tự: dừng xem lịch và chờ tác vụ đang chạy, dừng vòng phát, dừng consumer (chờ job đang
  //      chạy), rồi mới đóng DB. Sự kiện chưa phát vẫn ở outbox, lần khởi động sau phát tiếp.
  // [EN] Shutdown runs in reverse: stop ticking and await the running job, stop dispatching, stop consumers (awaiting
  //      running jobs), then close the DB. Undispatched events stay in the outbox for the next start.
  shutdown.add(() => deps.db.$disconnect());
  shutdown.add(() => bus.close());
  shutdown.add(async () => scanning?.stop());
  shutdown.add(() => dispatcher.stop());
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
