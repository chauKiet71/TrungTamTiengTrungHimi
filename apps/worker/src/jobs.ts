/**
 * [VI] Phần việc của từng tác vụ định kỳ. Mỗi hàm trả về số liệu để ghi vào `details` của nhịp chạy. Lịch chạy nằm ở
 *      `JOBS` trong @ttt/domain/ops, để worker và ô "Tình trạng hệ thống" dùng cùng một danh sách.
 * [EN] The work of each scheduled job. Each function returns the measurements stored in the heartbeat's `details`.
 *      Timing lives in `JOBS` in @ttt/domain/ops, so the worker and the health tile share one list.
 * @req 9.1, 8.1, 3M
 */
import { cpus } from "node:os";
import { purgeEndedSessions } from "@ttt/domain/accounts";
import {
  maintainAuditPartitions,
  pendingEventCount,
  purgeOldErrors,
  type JobDetails,
  type JobName,
  type OpsDeps,
} from "@ttt/domain/ops";
import {
  createCpuSampler,
  createHighTracker,
  readBackupStatus,
  readCertificate,
  readDisk,
  readMemory,
} from "./probes";

/** [VI] Cấu hình đọc từ biến môi trường. / [EN] Configuration read from the environment. */
export interface WorkerConfig {
  /** [VI] Thư mục đo dung lượng ổ đĩa. / [EN] Path whose filesystem is measured. */
  diskPath: string;
  /** [VI] File last-run.json của container sao lưu. / [EN] The backup container's last-run.json. */
  backupStatusFile: string | undefined;
  /** [VI] Tên miền cần kiểm tra chứng chỉ. / [EN] Domain whose certificate is checked. */
  tlsHost: string | undefined;
  /** [VI] Địa chỉ host:cổng để nối TLS (mặc định tên miền:443). / [EN] host:port to connect to (default domain:443). */
  tlsAddress: string | undefined;
}

/** [VI] Phần việc sự kiện (G2-04) do index.ts nối vào. / [EN] Event work (G2-04) wired in by index.ts. */
export interface EventJobs {
  /** [VI] G2-14: một lượt nhắc học phí. / [EN] G2-14: one tuition reminder pass. */
  remindTuition: () => Promise<{ reminded: number; checked: number; skipped: number }>;
  /** [VI] G2-17: một lượt đối soát SePay. / [EN] G2-17: one SePay reconciliation pass. */
  reconcileSepay: () => Promise<{
    configured: boolean;
    fetched: number;
    recorded: number;
    duplicates: number;
    invalid: number;
    silent: boolean;
  }>;
  /** [VI] G2-21: một lượt quét bảo lưu. / [EN] G2-21: one reservation sweep. */
  sweepReservations: () => Promise<{ reminded: number; expired: number }>;
  /** [VI] G4-02: đóng phòng gọi video hết giờ. / [EN] G4-02: closes video call rooms past their window. */
  closeExpiredCalls: () => Promise<{ closed: number }>;
  /** [VI] G4-06: gửi hàng đợi push. / [EN] G4-06: sends the push queue. */
  sendPushes: () => Promise<{ skipped: boolean; sent: number }>;
  /** [VI] G2-22: một lượt dọn lô nhập Excel. / [EN] G2-22: one import cleanup pass. */
  sweepImports: () => Promise<{ previews: number; files: number; snapshots: number }>;
  /** [VI] G2B-01: một lượt xóa lead quá hạn lưu. / [EN] G2B-01: one stale-lead purge. */
  sweepLeads: () => Promise<{ deleted: number }>;
  /** [VI] G2B-02: một lượt nhắc lịch hẹn tuyển sinh. / [EN] G2B-02: one enrolment appointment reminder pass. */
  remindLeadAppointments: () => Promise<{ reminded: number; checked: number }>;
  /** [VI] G2B-07: một lượt tự phát hành hóa đơn điện tử. / [EN] G2B-07: one e-invoice auto-issue pass. */
  issueInvoices: () => Promise<{ issued: number; failed: number; skipped: boolean }>;
  /** [VI] G3-09: một lượt đồng bộ nhóm chat lớp. / [EN] G3-09: one class chat group sync pass. */
  syncChatGroups: () => Promise<{ created: number; closed: number }>;
  /** [VI] Phát hết hàng chờ outbox. / [EN] Drains the outbox backlog. */
  dispatch: () => Promise<{ events: number; jobs: number }>;
  /** [VI] Dọn bảng sự kiện quá 30 ngày. / [EN] Purges event tables older than 30 days. */
  cleanup: () => Promise<{ outbox: number; consumed: number; deadLetters: number }>;
}

/**
 * [VI] Đọc cấu hình worker từ biến môi trường. / [EN] Reads the worker configuration from the environment.
 * @req 9.1
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const blank = (value: string | undefined) => (value?.trim() ? value.trim() : undefined);
  return {
    diskPath: blank(env.HEALTH_DISK_PATH) ?? "/",
    backupStatusFile: blank(env.BACKUP_STATUS_FILE),
    tlsHost: blank(env.HEALTH_TLS_HOST),
    tlsAddress: blank(env.HEALTH_TLS_ADDRESS),
  };
}

/**
 * [VI] Tạo bảng tác vụ → phần việc. Bộ đo CPU và bộ theo dõi "cao liên tục" sống cùng tiến trình worker.
 * [EN] Builds the job → work table. The CPU sampler and the "high since" trackers live as long as the worker process.
 * @req 9.1
 */
export function createJobWork(
  deps: OpsDeps,
  config: WorkerConfig,
  events: EventJobs,
): Record<JobName, () => Promise<JobDetails | null>> {
  const sampleCpu = createCpuSampler();
  const cpuHigh = createHighTracker();
  const memoryHigh = createHighTracker();
  // [VI] Lấy mốc CPU đầu tiên ngay, để lần đo đầu đã có số. / [EN] Take the CPU baseline now so the first run has a value.
  sampleCpu();

  return {
    "system-metrics": async () => {
      const now = deps.now();
      const cpu = sampleCpu();
      const memory = readMemory();
      const [disk, pending, backup] = await Promise.all([
        readDisk(config.diskPath),
        pendingEventCount(deps),
        readBackupStatus(config.backupStatusFile),
      ]);
      return {
        disk,
        memory: { ...memory, highSince: memoryHigh(memory.usedPct, now) },
        cpu: { usedPct: cpu, cores: cpus().length, highSince: cpuHigh(cpu, now) },
        queue: { pending },
        backup,
      };
    },
    "https-certificate": async () => readCertificate(config.tlsHost, config.tlsAddress),
    "audit-partitions": async () => maintainAuditPartitions(deps),
    "auth-session-cleanup": async () => ({ deleted: await purgeEndedSessions(deps) }),
    "error-log-cleanup": async () => ({ deleted: await purgeOldErrors(deps) }),
    "event-dispatch": async () => ({ ...(await events.dispatch()) }),
    "event-cleanup": async () => ({ ...(await events.cleanup()) }),
    "tuition-reminders": async () => ({ ...(await events.remindTuition()) }),
    "sepay-reconcile": async () => ({ ...(await events.reconcileSepay()) }),
    "academic-sweep": async () => ({ ...(await events.sweepReservations()) }),
    "call-close": async () => ({ ...(await events.closeExpiredCalls()) }),
    "push-send": async () => ({ ...(await events.sendPushes()) }),
    "imports-sweep": async () => ({ ...(await events.sweepImports()) }),
    "leads-sweep": async () => ({ ...(await events.sweepLeads()) }),
    "lead-reminders": async () => ({ ...(await events.remindLeadAppointments()) }),
    "chat-sync": async () => ({ ...(await events.syncChatGroups()) }),
    "invoice-issue": async () => ({ ...(await events.issueInvoices()) }),
  };
}
