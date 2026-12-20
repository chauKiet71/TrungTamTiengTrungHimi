/**
 * [VI] Luật xanh/vàng/đỏ của ô "Tình trạng hệ thống" (mục 9.1). Hàm thuần: nhận nhịp chạy và số liệu worker đã ghi,
 *      trả về từng mục kèm mức và câu giải thích tiếng Việt. Không đọc DB, không đọc đồng hồ, nên test được mọi ngưỡng.
 *      Ngưỡng:
 *      - Ổ đĩa ≥ 80% vàng, ≥ 90% đỏ.
 *      - RAM, CPU > 90% liên tục 10 phút thì vàng.
 *      - Hàng đợi tồn > 100 việc thì vàng.
 *      - Sao lưu: lần gần nhất lỗi, hoặc 26 giờ không có bản nào, thì đỏ.
 *      - HTTPS còn < 14 ngày vàng, < 3 ngày hoặc đã hết hạn thì đỏ.
 *      - Partition audit còn < 14 ngày vàng, < 3 ngày đỏ.
 *      - Worker 10 phút không gửi số liệu thì đỏ.
 *      - Tác vụ hằng ngày trễ hoặc lỗi thì vàng.
 *      - Có lỗi ứng dụng trong 24 giờ thì vàng.
 * [EN] Green/yellow/red rules for the system health tile (section 9.1). Pure function: takes the heartbeats and
 *      measurements the worker wrote, returns each item with a level and a Vietnamese explanation. Reads neither the DB
 *      nor the clock, so every threshold is testable.
 *      Thresholds:
 *      - Disk ≥ 80% yellow, ≥ 90% red.
 *      - RAM or CPU > 90% for 10 minutes straight is yellow.
 *      - Queue backlog > 100 jobs is yellow.
 *      - Backup: a failed last run, or no backup within 26 hours, is red.
 *      - HTTPS < 14 days left is yellow; < 3 days or expired is red.
 *      - Audit partitions < 14 days ahead yellow, < 3 days red.
 *      - No worker measurements for 10 minutes is red.
 *      - A late or failed daily job is yellow.
 *      - Tuition reminders (G2-14): no successful run for 24 hours is red, a failed last run is yellow.
 *      - Any application error within 24 hours is yellow.
 * @req 9.1, 3M
 */
import { z } from "zod";
import { JOBS, JOB_NAMES, type JobName } from "./jobs";

/** [VI] Mức của một mục: ổn, cần chú ý, có sự cố, chưa có số liệu. / [EN] Item level: fine, attention, incident, no data. */
export type HealthLevel = "ok" | "warning" | "critical" | "unknown";

export const DISK_WARNING_PCT = 80;
export const DISK_CRITICAL_PCT = 90;
export const RESOURCE_HIGH_PCT = 90;
export const RESOURCE_HIGH_MINUTES = 10;
export const QUEUE_WARNING_PENDING = 100;
export const BACKUP_MAX_AGE_HOURS = 26;
export const CERT_WARNING_DAYS = 14;
export const CERT_CRITICAL_DAYS = 3;
export const PARTITION_WARNING_DAYS = 14;
export const PARTITION_CRITICAL_DAYS = 3;
export const ERROR_WINDOW_HOURS = 24;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const isoDate = z.iso.datetime({ offset: true });

/** [VI] Số liệu tác vụ "system-metrics" ghi vào `details`. / [EN] What the "system-metrics" job stores in `details`. */
export const metricsDetailsSchema = z.object({
  disk: z.object({ usedPct: z.number(), totalBytes: z.number(), freeBytes: z.number() }).nullable(),
  memory: z.object({ usedPct: z.number(), totalBytes: z.number(), highSince: isoDate.nullable() }),
  cpu: z.object({
    usedPct: z.number().nullable(),
    cores: z.number(),
    highSince: isoDate.nullable(),
  }),
  queue: z.object({ pending: z.number() }),
  backup: z.discriminatedUnion("configured", [
    z.object({ configured: z.literal(false) }),
    z.object({
      configured: z.literal(true),
      status: z.enum(["ok", "failed", "missing", "unreadable"]),
      step: z.string().nullable(),
      startedAt: isoDate.nullable(),
      finishedAt: isoDate.nullable(),
      bytes: z.number().nullable(),
    }),
  ]),
});
export type MetricsDetails = z.infer<typeof metricsDetailsSchema>;

/** [VI] Số liệu tác vụ "https-certificate" ghi vào `details`. / [EN] What the "https-certificate" job stores in `details`. */
export const httpsDetailsSchema = z.discriminatedUnion("configured", [
  z.object({ configured: z.literal(false) }),
  z.object({
    configured: z.literal(true),
    host: z.string(),
    validTo: isoDate.nullable(),
    error: z.string().nullable(),
  }),
]);
export type HttpsDetails = z.infer<typeof httpsDetailsSchema>;

/** [VI] Một dòng nhịp chạy, dạng service đưa vào. / [EN] One heartbeat row as the service passes it in. */
export interface HeartbeatInput {
  job: string;
  lastStatus: "RUNNING" | "OK" | "FAILED";
  lastStartedAt: Date;
  lastSuccessAt: Date | null;
  consecutiveFailures: number;
  lastError: string | null;
  details: unknown;
}

/** [VI] Đầu vào của luật. / [EN] Rule input. */
export interface HealthInput {
  now: Date;
  /** [VI] Đang chạy production: thiếu cấu hình sao lưu, HTTPS là lỗi thật. / [EN] Production: missing backup/HTTPS config is a real fault. */
  production: boolean;
  heartbeats: readonly HeartbeatInput[];
  /** [VI] Ngày cuối có partition audit (YYYY-MM-DD, UTC). / [EN] Last day with an audit partition (YYYY-MM-DD, UTC). */
  partitionLastDay: string | null;
  /** [VI] Số loại lỗi gặp trong 24 giờ qua. / [EN] Error groups seen in the last 24 hours. */
  recentErrorGroups: number;
  /** [VI] Dead-letter chưa xử lý (G2-04). / [EN] Unresolved dead-letters (G2-04). */
  deadLetters: { unresolved: number; oldestFailedAt: Date | null };
  /** [VI] Hóa đơn lỗi phát hành quá 24 giờ (G2B-07). / [EN] Invoices failed for over 24 hours (G2B-07). */
  invoices: { failedOverDay: number; oldestFailedSince: Date | null };
}

/** [VI] Khóa của từng mục trên ô. / [EN] Keys of the tile items. */
export type HealthItemKey =
  | "worker"
  | "disk"
  | "memory"
  | "cpu"
  | "queue"
  | "backup"
  | "https"
  | "auditPartitions"
  | "jobs"
  | "tuitionReminders"
  | "sepay"
  | "invoices"
  | "errors"
  | "deadLetters";

/** [VI] Một mục trên ô. / [EN] One tile item. */
export interface HealthItem {
  key: HealthItemKey;
  label: string;
  level: HealthLevel;
  /** [VI] Một câu, tiếng Việt, đọc được ngay. / [EN] One plain Vietnamese sentence. */
  summary: string;
}

/** [VI] Kết quả cho cả ô. / [EN] Result for the whole tile. */
export interface HealthReport {
  /** [VI] Mức xấu nhất trong các mục có số liệu. / [EN] Worst level among items that have data. */
  level: Exclude<HealthLevel, "unknown">;
  items: HealthItem[];
  /** [VI] Tên các mục đỏ, để hiện dòng cảnh báo. / [EN] Labels of red items, for the warning line. */
  critical: string[];
  checkedAt: Date;
}

const LEVEL_RANK: Record<HealthLevel, number> = { unknown: 0, ok: 1, warning: 2, critical: 3 };

const vnDateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  day: "2-digit",
  month: "2-digit",
});
const vnDate = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const oneDecimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/**
 * [VI] "02:41 18/12" theo giờ Việt Nam. / [EN] "02:41 18/12" in Vietnam time.
 * @req 9.1
 */
export function formatVnDateTime(date: Date): string {
  // [VI] Ghép tay vì ICU in "18-12" khi không có năm. / [EN] Built by hand: ICU prints "18-12" without a year.
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    vnDateTime.formatToParts(date).find((p) => p.type === type)?.value ?? "";
  return `${part("hour")}:${part("minute")} ${part("day")}/${part("month")}`;
}

/**
 * [VI] Dung lượng dễ đọc: "512 MB", "1,2 GB". / [EN] Human-readable size: "512 MB", "1,2 GB".
 * @req 9.1
 */
export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${oneDecimal.format(value)} ${units[unit] ?? "B"}`;
}

/** [VI] "12 phút", "3 giờ", "2 ngày". / [EN] "12 minutes", "3 hours", "2 days" in Vietnamese. */
function formatSpan(ms: number): string {
  if (ms < HOUR) return `${String(Math.max(1, Math.round(ms / MINUTE)))} phút`;
  if (ms < 2 * DAY) return `${String(Math.round(ms / HOUR))} giờ`;
  return `${String(Math.round(ms / DAY))} ngày`;
}

function pct(value: number): string {
  return `${String(Math.round(value))}%`;
}

function findBeat(input: HealthInput, job: JobName): HeartbeatInput | undefined {
  return input.heartbeats.find((beat) => beat.job === job);
}

function isLate(beat: HeartbeatInput | undefined, job: JobName, now: Date): boolean {
  const last = beat?.lastSuccessAt;
  return last == null || now.getTime() - last.getTime() > JOBS[job].lateAfterMinutes * MINUTE;
}

/** [VI] Mục tài nguyên kéo dài (RAM, CPU). / [EN] Sustained-resource item (RAM, CPU). */
function sustainedItem(
  key: "memory" | "cpu",
  label: string,
  usedPct: number | null,
  highSince: string | null,
  now: Date,
  extra: string,
): HealthItem {
  if (usedPct === null) return { key, label, level: "unknown", summary: "Đang đo lần đầu." };
  const highFor = highSince === null ? 0 : now.getTime() - Date.parse(highSince);
  if (usedPct > RESOURCE_HIGH_PCT && highFor >= RESOURCE_HIGH_MINUTES * MINUTE) {
    return {
      key,
      label,
      level: "warning",
      summary: `Đang dùng ${pct(usedPct)}, trên ${String(RESOURCE_HIGH_PCT)}% đã ${formatSpan(highFor)}.`,
    };
  }
  return { key, label, level: "ok", summary: `Đang dùng ${pct(usedPct)}${extra}.` };
}

function resourceItems(metrics: MetricsDetails | null, fresh: boolean, now: Date): HealthItem[] {
  if (metrics === null || !fresh) {
    const summary = "Chưa có số liệu mới.";
    return [
      { key: "disk", label: "Ổ đĩa", level: "unknown", summary },
      { key: "memory", label: "RAM", level: "unknown", summary },
      { key: "cpu", label: "CPU", level: "unknown", summary },
      { key: "queue", label: "Hàng đợi công việc", level: "unknown", summary },
    ];
  }
  const { disk, memory, cpu, queue } = metrics;
  const diskItem: HealthItem =
    disk === null
      ? {
          key: "disk",
          label: "Ổ đĩa",
          level: "unknown",
          summary: "Không đọc được dung lượng ổ đĩa.",
        }
      : {
          key: "disk",
          label: "Ổ đĩa",
          level:
            disk.usedPct >= DISK_CRITICAL_PCT
              ? "critical"
              : disk.usedPct >= DISK_WARNING_PCT
                ? "warning"
                : "ok",
          summary: `Đã dùng ${pct(disk.usedPct)}, còn trống ${formatBytes(disk.freeBytes)} / ${formatBytes(disk.totalBytes)}.`,
        };
  return [
    diskItem,
    sustainedItem(
      "memory",
      "RAM",
      memory.usedPct,
      memory.highSince,
      now,
      ` của ${formatBytes(memory.totalBytes)}`,
    ),
    sustainedItem("cpu", "CPU", cpu.usedPct, cpu.highSince, now, ` (${String(cpu.cores)} nhân)`),
    {
      key: "queue",
      label: "Hàng đợi công việc",
      level: queue.pending > QUEUE_WARNING_PENDING ? "warning" : "ok",
      summary:
        queue.pending === 0
          ? "Không có việc nào đang chờ."
          : `${String(queue.pending)} việc đang chờ xử lý.`,
    },
  ];
}

function backupItem(metrics: MetricsDetails | null, production: boolean, now: Date): HealthItem {
  const label = "Sao lưu đêm qua";
  if (metrics === null)
    return { key: "backup", label, level: "unknown", summary: "Chưa có số liệu." };
  const backup = metrics.backup;
  if (!backup.configured) {
    return production
      ? { key: "backup", label, level: "critical", summary: "Chưa bật sao lưu trên máy chủ này." }
      : { key: "backup", label, level: "unknown", summary: "Không theo dõi trên máy dev." };
  }
  if (backup.status === "missing") {
    return { key: "backup", label, level: "critical", summary: "Chưa có lần sao lưu nào." };
  }
  if (backup.status === "unreadable") {
    return { key: "backup", label, level: "critical", summary: "Không đọc được kết quả sao lưu." };
  }
  const finished = backup.finishedAt === null ? null : new Date(backup.finishedAt);
  if (backup.status === "failed") {
    const when = finished === null ? "" : ` lúc ${formatVnDateTime(finished)}`;
    const step = backup.step === null ? "" : ` (bước ${backup.step})`;
    return { key: "backup", label, level: "critical", summary: `Sao lưu${when} thất bại${step}.` };
  }
  if (finished === null || now.getTime() - finished.getTime() > BACKUP_MAX_AGE_HOURS * HOUR) {
    const since = finished === null ? "" : ` Lần gần nhất: ${formatVnDateTime(finished)}.`;
    return {
      key: "backup",
      label,
      level: "critical",
      summary: `Không có bản sao lưu nào trong ${String(BACKUP_MAX_AGE_HOURS)} giờ qua.${since}`,
    };
  }
  const size = backup.bytes === null ? "" : `, ${formatBytes(backup.bytes)}`;
  return {
    key: "backup",
    label,
    level: "ok",
    summary: `Xong lúc ${formatVnDateTime(finished)}${size}.`,
  };
}

function httpsItem(beat: HeartbeatInput | undefined, production: boolean, now: Date): HealthItem {
  const label = "Chứng chỉ HTTPS";
  const parsed = httpsDetailsSchema.safeParse(beat?.details);
  if (beat === undefined || !parsed.success || isLate(beat, "https-certificate", now)) {
    return { key: "https", label, level: "unknown", summary: "Chưa có kết quả kiểm tra mới." };
  }
  const https = parsed.data;
  if (!https.configured) {
    return production
      ? { key: "https", label, level: "warning", summary: "Chưa cấu hình kiểm tra chứng chỉ." }
      : { key: "https", label, level: "unknown", summary: "Không theo dõi trên máy dev." };
  }
  if (https.validTo === null) {
    return {
      key: "https",
      label,
      level: "warning",
      summary: `Không kiểm tra được chứng chỉ của ${https.host}.`,
    };
  }
  const validTo = new Date(https.validTo);
  const daysLeft = Math.floor((validTo.getTime() - now.getTime()) / DAY);
  const until = vnDate.format(validTo);
  if (daysLeft < 0) {
    return { key: "https", label, level: "critical", summary: `Đã hết hạn ngày ${until}.` };
  }
  const level: HealthLevel =
    daysLeft < CERT_CRITICAL_DAYS ? "critical" : daysLeft < CERT_WARNING_DAYS ? "warning" : "ok";
  return {
    key: "https",
    label,
    level,
    summary: `Còn ${String(daysLeft)} ngày (hết hạn ${until}).`,
  };
}

function partitionItem(lastDay: string | null, now: Date): HealthItem {
  const label = "Nhật ký thao tác (audit)";
  if (lastDay === null) {
    return {
      key: "auditPartitions",
      label,
      level: "critical",
      summary: "Chưa có bảng nào để ghi.",
    };
  }
  const end = new Date(`${lastDay}T00:00:00Z`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysAhead = Math.round((end.getTime() - today) / DAY);
  const level: HealthLevel =
    daysAhead < PARTITION_CRITICAL_DAYS
      ? "critical"
      : daysAhead < PARTITION_WARNING_DAYS
        ? "warning"
        : "ok";
  return {
    key: "auditPartitions",
    label,
    level,
    summary: `Đã tạo sẵn tới ${vnDate.format(end)} (còn ${String(daysAhead)} ngày).`,
  };
}

function jobsItem(input: HealthInput): HealthItem {
  const label = "Tác vụ định kỳ";
  const daily = JOB_NAMES.filter((job) => JOBS[job].schedule.kind === "daily");
  const problems = daily.flatMap((job) => {
    const beat = findBeat(input, job);
    const name = JOBS[job].label.toLowerCase();
    if (beat === undefined) return [`"${name}" chưa chạy lần nào`];
    if (beat.lastStatus === "FAILED") return [`"${name}" lỗi ở lần chạy gần nhất`];
    if (isLate(beat, job, input.now)) return [`"${name}" chạy trễ`];
    return [];
  });
  return problems.length === 0
    ? {
        key: "jobs",
        label,
        level: "ok",
        summary: `Cả ${String(daily.length)} tác vụ hằng ngày chạy đúng hẹn.`,
      }
    : { key: "jobs", label, level: "warning", summary: `${problems.join("; ")}.` };
}

/**
 * [VI] Mục "Nhắc học phí" (G2-14): cả ngày không chạy được thì đỏ (HV không nhận nhắc), lần gần nhất lỗi thì vàng.
 * [EN] The "Tuition reminders" item (G2-14): red after a day without a successful run (students get no reminders),
 *      yellow when the last run failed.
 */
function tuitionRemindersItem(beat: HeartbeatInput | undefined, now: Date): HealthItem {
  const key = "tuitionReminders";
  const label = "Nhắc học phí";
  if (beat === undefined) return { key, label, level: "unknown", summary: "Chưa chạy lần nào." };
  if (isLate(beat, "tuition-reminders", now)) {
    const since = beat.lastSuccessAt;
    return {
      key,
      label,
      level: "critical",
      summary:
        since === null
          ? "Chưa chạy xong lần nào. HV sẽ không nhận nhắc học phí."
          : `Không chạy được đã ${formatSpan(now.getTime() - since.getTime())}. HV sẽ không nhận nhắc học phí.`,
    };
  }
  if (beat.lastStatus === "FAILED") {
    return {
      key,
      label,
      level: "warning",
      summary: "Lần chạy gần nhất bị lỗi, worker sẽ thử lại sau 15 phút.",
    };
  }
  const details = beat.details as { reminded?: unknown } | null;
  const reminded = typeof details?.reminded === "number" ? details.reminded : 0;
  return {
    key,
    label,
    level: "ok",
    summary: `Chạy đều đặn; lần gần nhất gửi ${String(reminded)} lời nhắc.`,
  };
}

/**
 * [VI] Mục "Chuyển khoản SePay" (G2-17): đối soát có chạy đều không, có token chưa, webhook có im lặng quá 3 ngày
 *      trong khi còn khoản thu mở không.
 * [EN] The "SePay transfers" item (G2-17): whether reconciliation runs, whether a token is set, and whether the webhook
 *      has been silent for over 3 days while charges are open.
 */
function sepayItem(beat: HeartbeatInput | undefined, now: Date): HealthItem {
  const key = "sepay";
  const label = "Chuyển khoản SePay";
  if (beat === undefined)
    return { key, label, level: "unknown", summary: "Chưa đối soát lần nào." };
  if (isLate(beat, "sepay-reconcile", now)) {
    const since = beat.lastSuccessAt;
    return {
      key,
      label,
      level: "critical",
      summary:
        since === null
          ? "Chưa đối soát xong lần nào. Chuyển khoản bị lỡ sẽ không được ghi bù."
          : `Không đối soát được đã ${formatSpan(now.getTime() - since.getTime())}. Chuyển khoản bị lỡ sẽ không được ghi bù.`,
    };
  }
  const details = beat.details as {
    configured?: unknown;
    silent?: unknown;
    recorded?: unknown;
  } | null;
  if (details?.silent === true) {
    return {
      key,
      label,
      level: "critical",
      summary:
        "Hơn 3 ngày không nhận giao dịch nào từ SePay trong khi còn khoản thu mở. Kiểm tra webhook trên SePay.",
    };
  }
  if (beat.lastStatus === "FAILED") {
    return {
      key,
      label,
      level: "warning",
      summary: "Lần gọi API SePay gần nhất bị lỗi, worker sẽ thử lại sau 15 phút.",
    };
  }
  if (details?.configured === false) {
    return {
      key,
      label,
      level: "unknown",
      summary: "Chưa đặt token API SePay nên chưa đối soát được; webhook vẫn hoạt động.",
    };
  }
  const recorded = typeof details?.recorded === "number" ? details.recorded : 0;
  return {
    key,
    label,
    level: "ok",
    summary:
      recorded === 0
        ? "Đối soát đều đặn; không có giao dịch nào bị lỡ."
        : `Đối soát đều đặn; lần gần nhất ghi bù ${String(recorded)} giao dịch.`,
  };
}

function errorsItem(groups: number): HealthItem {
  return groups === 0
    ? {
        key: "errors",
        label: "Lỗi ứng dụng",
        level: "ok",
        summary: `Không có lỗi trong ${String(ERROR_WINDOW_HOURS)} giờ qua.`,
      }
    : {
        key: "errors",
        label: "Lỗi ứng dụng",
        level: "warning",
        summary: `${String(groups)} loại lỗi trong ${String(ERROR_WINDOW_HOURS)} giờ qua.`,
      };
}

/** [VI] Dead-letter tồn quá chừng này thì đỏ (ADR-0003 mục 5). / [EN] Red once a dead-letter is this old. */
export const DEAD_LETTER_CRITICAL_HOURS = 24;

function deadLettersItem(stats: HealthInput["deadLetters"], now: Date): HealthItem {
  const label = "Sự kiện xử lý lỗi";
  if (stats.unresolved === 0) {
    return { key: "deadLetters", label, level: "ok", summary: "Mọi sự kiện đều xử lý xong." };
  }
  const age = stats.oldestFailedAt ? now.getTime() - stats.oldestFailedAt.getTime() : 0;
  const count = `${String(stats.unresolved)} sự kiện không xử lý được`;
  return age > DEAD_LETTER_CRITICAL_HOURS * HOUR
    ? {
        key: "deadLetters",
        label,
        level: "critical",
        summary: `${count}, có cái đã tồn ${formatSpan(age)}. Báo người kỹ thuật phát lại.`,
      }
    : {
        key: "deadLetters",
        label,
        level: "warning",
        summary: `${count}. Báo người kỹ thuật kiểm tra và phát lại.`,
      };
}

/**
 * [VI] Mục "Hóa đơn điện tử" (G2B-07, mục 9.1): đỏ khi có hóa đơn "Lỗi phát hành" quá 24 giờ.
 * [EN] The "E-invoices" item (G2B-07, section 9.1): red when an invoice has been "failed" for over 24 hours.
 */
function invoicesItem(input: HealthInput["invoices"]): HealthItem {
  const key = "invoices";
  const label = "Hóa đơn điện tử";
  if (input.failedOverDay === 0) {
    return { key, label, level: "ok", summary: "Không có hóa đơn lỗi phát hành quá 24 giờ." };
  }
  const since = input.oldestFailedSince
    ? ` (cũ nhất từ ${formatVnDateTime(input.oldestFailedSince)})`
    : "";
  return {
    key,
    label,
    level: "critical",
    summary: `${String(input.failedOverDay)} hóa đơn lỗi phát hành quá 24 giờ${since}. Mở trang Hóa đơn để phát hành lại.`,
  };
}

/**
 * [VI] Tính tình trạng hệ thống từ nhịp chạy và số liệu. Mức chung là mức xấu nhất của các mục có số liệu; worker
 *      ngừng gửi số liệu thì chính mục "Tác vụ nền" đỏ, các mục tài nguyên chuyển "chưa có số liệu".
 * [EN] Computes system health from heartbeats and measurements. The overall level is the worst among items with data;
 *      when the worker stops reporting, the "background worker" item itself turns red and resource items go "no data".
 * @req 9.1
 */
export function evaluateHealth(input: HealthInput): HealthReport {
  const { now } = input;
  const metricsBeat = findBeat(input, "system-metrics");
  const parsed = metricsDetailsSchema.safeParse(metricsBeat?.details);
  const metrics = parsed.success ? parsed.data : null;
  const fresh = !isLate(metricsBeat, "system-metrics", now);

  let worker: HealthItem;
  if (metricsBeat?.lastSuccessAt == null) {
    worker = {
      key: "worker",
      label: "Tác vụ nền (worker)",
      level: "critical",
      summary: "Worker chưa gửi số liệu lần nào.",
    };
  } else if (!fresh) {
    worker = {
      key: "worker",
      label: "Tác vụ nền (worker)",
      level: "critical",
      summary: `Không có số liệu mới đã ${formatSpan(now.getTime() - metricsBeat.lastSuccessAt.getTime())}. Worker có thể đã dừng.`,
    };
  } else {
    worker = {
      key: "worker",
      label: "Tác vụ nền (worker)",
      level: "ok",
      summary: `Đang chạy, số liệu lúc ${formatVnDateTime(metricsBeat.lastSuccessAt)}.`,
    };
  }

  const items: HealthItem[] = [
    worker,
    backupItem(fresh ? metrics : null, input.production, now),
    httpsItem(findBeat(input, "https-certificate"), input.production, now),
    ...resourceItems(metrics, fresh, now),
    partitionItem(input.partitionLastDay, now),
    jobsItem(input),
    tuitionRemindersItem(findBeat(input, "tuition-reminders"), now),
    sepayItem(findBeat(input, "sepay-reconcile"), now),
    invoicesItem(input.invoices),
    errorsItem(input.recentErrorGroups),
    deadLettersItem(input.deadLetters, now),
  ];

  const worst = items.reduce<HealthLevel>(
    (acc, item) => (LEVEL_RANK[item.level] > LEVEL_RANK[acc] ? item.level : acc),
    "ok",
  );
  return {
    level: worst === "unknown" ? "ok" : worst,
    items,
    critical: items.filter((item) => item.level === "critical").map((item) => item.label),
    checkedAt: now,
  };
}
