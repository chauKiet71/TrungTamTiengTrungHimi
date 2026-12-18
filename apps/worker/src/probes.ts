/**
 * [VI] Các phép đo máy chủ cho tác vụ "system-metrics" và "https-certificate" (mục 9.1). Trong container, /proc và
 *      dung lượng ổ "/" phản ánh cả VPS (RAM, CPU của máy, ổ đĩa chứa dữ liệu Docker), đúng thứ Chủ TT cần biết.
 *      - CPU: lấy hiệu số thời gian CPU giữa hai lần đo (mỗi phút).
 *      - RAM: phần đã dùng = tổng − phần còn dùng được (MemAvailable).
 *      - Ổ đĩa: tính như lệnh `df`.
 *      - Sao lưu: đọc file last-run.json do container sao lưu ghi.
 *      - HTTPS: mở kết nối TLS tới Caddy, đọc ngày hết hạn của chứng chỉ.
 * [EN] Host measurements for the "system-metrics" and "https-certificate" jobs (section 9.1). Inside a container, /proc
 *      and the "/" filesystem reflect the whole VPS (host RAM and CPU, the disk holding Docker data), which is what the
 *      owner needs.
 *      - CPU: the difference in CPU time between two samples (one per minute).
 *      - RAM: used = total − still-available (MemAvailable).
 *      - Disk: computed like `df`.
 *      - Backup: reads the last-run.json written by the backup container.
 *      - HTTPS: opens a TLS connection to Caddy and reads the certificate's expiry date.
 * @req 9.1
 */
import { readFile, statfs } from "node:fs/promises";
import { cpus, freemem, totalmem } from "node:os";
import { connect } from "node:tls";
import type { HttpsDetails, MetricsDetails } from "@ttt/domain/ops";
import { RESOURCE_HIGH_PCT, scrubText } from "@ttt/domain/ops";

/** [VI] Tổng thời gian CPU (ms) của mọi nhân. / [EN] Total CPU time (ms) across all cores. */
function cpuTimes(): { idle: number; total: number } {
  return cpus().reduce(
    (acc, cpu) => {
      const t = cpu.times;
      return {
        idle: acc.idle + t.idle,
        total: acc.total + t.user + t.nice + t.sys + t.idle + t.irq,
      };
    },
    { idle: 0, total: 0 },
  );
}

/**
 * [VI] Bộ đo CPU: lần gọi đầu trả về null (chưa có mốc so sánh), các lần sau trả % CPU dùng từ lần trước tới giờ.
 * [EN] CPU sampler: the first call returns null (no baseline yet); later calls return % CPU used since the last call.
 * @req 9.1
 */
export function createCpuSampler(read: () => { idle: number; total: number } = cpuTimes) {
  let previous: { idle: number; total: number } | null = null;
  return (): number | null => {
    const current = read();
    const before = previous;
    previous = current;
    if (before === null) return null;
    const total = current.total - before.total;
    if (total <= 0) return null;
    return Math.min(100, Math.max(0, (1 - (current.idle - before.idle) / total) * 100));
  };
}

/**
 * [VI] Theo dõi "cao liên tục từ lúc nào": vượt ngưỡng thì giữ mốc đầu tiên, xuống dưới ngưỡng thì xóa mốc.
 * [EN] Tracks "high since when": above the threshold keeps the first instant, dropping below clears it.
 * @req 9.1
 */
export function createHighTracker(threshold: number = RESOURCE_HIGH_PCT) {
  let since: Date | null = null;
  return (value: number | null, now: Date): string | null => {
    if (value === null || value <= threshold) since = null;
    else since ??= now;
    return since?.toISOString() ?? null;
  };
}

/**
 * [VI] Dung lượng ổ đĩa tại `path`, tính như `df`: đã dùng = tổng − trống, % = đã dùng / (đã dùng + trống cho user).
 *      Lỗi thì trả null, để các số liệu khác vẫn được ghi.
 * [EN] Disk usage at `path`, computed like `df`: used = total − free, % = used / (used + available to users).
 *      Returns null on error so the other measurements are still recorded.
 * @req 9.1
 */
export async function readDisk(path: string): Promise<MetricsDetails["disk"]> {
  try {
    const fs = await statfs(path);
    const total = fs.blocks * fs.bsize;
    const used = (fs.blocks - fs.bfree) * fs.bsize;
    const available = fs.bavail * fs.bsize;
    const usedPct = used + available === 0 ? 0 : (used / (used + available)) * 100;
    return { usedPct, totalBytes: total, freeBytes: available };
  } catch {
    return null;
  }
}

/**
 * [VI] RAM của máy: tổng và % đã dùng. / [EN] Host RAM: total and % used.
 * @req 9.1
 */
export function readMemory(): { usedPct: number; totalBytes: number } {
  const total = totalmem();
  return { usedPct: total === 0 ? 0 : ((total - freemem()) / total) * 100, totalBytes: total };
}

const backupFileSchema = {
  parse(raw: unknown) {
    if (typeof raw !== "object" || raw === null) return null;
    const r = raw as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
    const iso = (v: unknown) => {
      const s = text(v);
      return s !== null && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null;
    };
    if (r.status !== "ok" && r.status !== "failed") return null;
    return {
      status: r.status,
      step: text(r.step),
      startedAt: iso(r.startedAt),
      finishedAt: iso(r.finishedAt),
      bytes: typeof r.bytes === "number" ? r.bytes : null,
    } as const;
  },
};

/**
 * [VI] Đọc kết quả sao lưu gần nhất. Không cấu hình đường dẫn thì báo "chưa bật"; thiếu file thì "missing"; file hỏng
 *      thì "unreadable". File chỉ chứa trạng thái, bước, giờ, mã bản sao lưu, dung lượng (không có khóa hay mật khẩu).
 * [EN] Reads the latest backup outcome. No configured path means "not set up"; a missing file is "missing"; a corrupt
 *      file is "unreadable". The file holds only status, step, times, snapshot id and size (no keys or passwords).
 * @req 9, 9.1
 */
export async function readBackupStatus(
  file: string | undefined,
): Promise<MetricsDetails["backup"]> {
  if (file === undefined || file.trim() === "") return { configured: false };
  const empty = { step: null, startedAt: null, finishedAt: null, bytes: null };
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    return { configured: true, status: missing ? "missing" : "unreadable", ...empty };
  }
  try {
    const parsed = backupFileSchema.parse(JSON.parse(text));
    return parsed === null
      ? { configured: true, status: "unreadable", ...empty }
      : { configured: true, ...parsed };
  } catch {
    return { configured: true, status: "unreadable", ...empty };
  }
}

/**
 * [VI] Đọc ngày hết hạn chứng chỉ HTTPS mà `address` (host:cổng) trả về cho tên miền `host`. Không kiểm tra chuỗi tin
 *      cậy (chỉ cần ngày hết hạn). Lỗi kết nối thì trả validTo null kèm lỗi đã lọc, không ném lỗi.
 * [EN] Reads the expiry date of the HTTPS certificate `address` (host:port) serves for the `host` domain. Skips the
 *      trust chain check (only the expiry matters). Connection errors return a null validTo with a scrubbed error and
 *      never throw.
 * @req 9.1
 */
export async function readCertificate(
  host: string | undefined,
  address: string | undefined,
  timeoutMs = 10_000,
): Promise<HttpsDetails> {
  if (host === undefined || host.trim() === "") return { configured: false };
  const [connectHost = host, portText = "443"] = (address ?? `${host}:443`).split(":");
  return new Promise((resolve) => {
    const socket = connect({
      host: connectHost,
      port: Number(portText),
      servername: host,
      rejectUnauthorized: false,
      timeout: timeoutMs,
    });
    const done = (validTo: string | null, error: string | null) => {
      socket.destroy();
      resolve({ configured: true, host, validTo, error });
    };
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate();
      const expiry = Date.parse(cert.valid_to);
      if (Number.isNaN(expiry)) done(null, "Không đọc được ngày hết hạn / no expiry date");
      else done(new Date(expiry).toISOString(), null);
    });
    socket.once("timeout", () => {
      done(null, "Hết thời gian chờ / timed out");
    });
    socket.once("error", (error: Error) => {
      done(null, scrubText(error.message, 200));
    });
  });
}
