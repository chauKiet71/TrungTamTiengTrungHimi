/**
 * [VI] Test luật ô "Tình trạng hệ thống": từng ngưỡng ở ngay trên và dưới mức (ổ đĩa 80/90%, RAM/CPU 90% trong 10 phút,
 *      hàng đợi 100, sao lưu 26 giờ, HTTPS 14/3 ngày, partition 14/3 ngày), worker ngừng gửi số liệu, tác vụ hằng ngày
 *      trễ hoặc lỗi, khác biệt giữa máy dev và production, và mức chung là mức xấu nhất.
 * [EN] System health tile rule tests: each threshold just above and below (disk 80/90%, RAM/CPU 90% for 10 minutes,
 *      queue 100, backup 26 hours, HTTPS 14/3 days, partitions 14/3 days), a silent worker, late or failed daily jobs,
 *      dev vs production differences, and the overall level being the worst one.
 * @req 9.1
 */
import { describe, expect, it } from "vitest";
import {
  evaluateHealth,
  formatBytes,
  type HealthInput,
  type HealthItemKey,
  type HeartbeatInput,
  type MetricsDetails,
} from "./health-rules";

const NOW = new Date("2026-12-18T03:00:00Z"); // 10:00 giờ VN / Vietnam time
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const GB = 1024 ** 3;

function metrics(over: Partial<MetricsDetails> = {}): MetricsDetails {
  return {
    disk: { usedPct: 40, totalBytes: 160 * GB, freeBytes: 96 * GB },
    memory: { usedPct: 50, totalBytes: 8 * GB, highSince: null },
    cpu: { usedPct: 20, cores: 4, highSince: null },
    queue: { pending: 0 },
    backup: {
      configured: true,
      status: "ok",
      step: "done",
      startedAt: "2026-12-17T19:30:00Z",
      finishedAt: "2026-12-17T19:41:00Z",
      bytes: 1.2 * GB,
    },
    ...over,
  };
}

function beat(job: string, over: Partial<HeartbeatInput> = {}): HeartbeatInput {
  return {
    job,
    lastStatus: "OK",
    lastStartedAt: ago(1),
    lastSuccessAt: ago(1),
    consecutiveFailures: 0,
    lastError: null,
    details: null,
    ...over,
  };
}

function healthy(over: { metrics?: MetricsDetails; beats?: HeartbeatInput[] } = {}): HealthInput {
  const beats = [
    beat("system-metrics", { details: over.metrics ?? metrics() }),
    beat("https-certificate", {
      details: {
        configured: true,
        host: "ttt.example.vn",
        validTo: "2027-02-15T00:00:00Z",
        error: null,
      },
    }),
    beat("audit-partitions", { lastSuccessAt: ago(7 * 60) }),
    beat("auth-session-cleanup", { lastSuccessAt: ago(7 * 60) }),
    beat("error-log-cleanup", { lastSuccessAt: ago(7 * 60) }),
    beat("event-cleanup", { lastSuccessAt: ago(7 * 60) }),
    beat("academic-sweep", { lastSuccessAt: ago(7 * 60) }),
    beat("imports-sweep", { lastSuccessAt: ago(7 * 60) }),
    beat("leads-sweep", { lastSuccessAt: ago(7 * 60) }),
    beat("chat-sync", { lastSuccessAt: ago(7 * 60) }),
    beat("lead-reminders", { lastSuccessAt: ago(1), details: { reminded: 0 } }),
    beat("invoice-issue", { lastSuccessAt: ago(1), details: { issued: 0 } }),
    beat("tuition-reminders", { lastSuccessAt: ago(10), details: { reminded: 2 } }),
    beat("sepay-reconcile", {
      lastSuccessAt: ago(5),
      details: { configured: true, recorded: 0, silent: false },
    }),
  ];
  const replaced = new Map((over.beats ?? []).map((b) => [b.job, b]));
  return {
    now: NOW,
    production: true,
    heartbeats: beats.map((b) => replaced.get(b.job) ?? b),
    partitionLastDay: "2027-02-15",
    recentErrorGroups: 0,
    deadLetters: { unresolved: 0, oldestFailedAt: null },
    invoices: { failedOverDay: 0, oldestFailedSince: null },
  };
}

function item(input: HealthInput, key: HealthItemKey) {
  const found = evaluateHealth(input).items.find((i) => i.key === key);
  if (found === undefined) throw new Error(`missing item ${key}`);
  return found;
}

describe("evaluateHealth: tuition reminders (G2-14)", () => {
  it("cả ngày không chạy thì đỏ, lỗi lần gần nhất thì vàng / red after a day, yellow on failure", () => {
    expect(item(healthy(), "tuitionReminders")).toMatchObject({
      level: "ok",
      summary: "Chạy đều đặn; lần gần nhất gửi 2 lời nhắc.",
    });
    const late = healthy({
      beats: [beat("tuition-reminders", { lastSuccessAt: ago(25 * 60), lastStatus: "FAILED" })],
    });
    expect(item(late, "tuitionReminders").level).toBe("critical");
    expect(evaluateHealth(late).level).toBe("critical");
    const failed = healthy({
      beats: [beat("tuition-reminders", { lastSuccessAt: ago(20), lastStatus: "FAILED" })],
    });
    expect(item(failed, "tuitionReminders").level).toBe("warning");
  });
});

describe("evaluateHealth: SePay (G2-17)", () => {
  it("đối soát đều thì xanh, có ghi bù thì nói số / green when regular, says how many were made up", () => {
    expect(item(healthy(), "sepay")).toMatchObject({
      level: "ok",
      summary: "Đối soát đều đặn; không có giao dịch nào bị lỡ.",
    });
    const madeUp = healthy({
      beats: [
        beat("sepay-reconcile", {
          lastSuccessAt: ago(5),
          details: { configured: true, recorded: 2, silent: false },
        }),
      ],
    });
    expect(item(madeUp, "sepay").summary).toBe(
      "Đối soát đều đặn; lần gần nhất ghi bù 2 giao dịch.",
    );
  });

  it("một giờ không đối soát hoặc webhook im lặng thì đỏ / red after an hour or on webhook silence", () => {
    const late = healthy({ beats: [beat("sepay-reconcile", { lastSuccessAt: ago(61) })] });
    expect(item(late, "sepay").level).toBe("critical");
    expect(evaluateHealth(late).critical).toContain("Chuyển khoản SePay");
    const silent = healthy({
      beats: [
        beat("sepay-reconcile", {
          lastSuccessAt: ago(5),
          details: { configured: false, silent: true },
        }),
      ],
    });
    expect(item(silent, "sepay").level).toBe("critical");
  });

  it("lỗi API thì vàng, chưa có token thì chưa rõ / yellow on API failure, unknown without a token", () => {
    const failed = healthy({
      beats: [beat("sepay-reconcile", { lastSuccessAt: ago(20), lastStatus: "FAILED" })],
    });
    expect(item(failed, "sepay").level).toBe("warning");
    const unset = healthy({
      beats: [
        beat("sepay-reconcile", {
          lastSuccessAt: ago(5),
          details: { configured: false, silent: false },
        }),
      ],
    });
    expect(item(unset, "sepay").level).toBe("unknown");
    expect(item({ ...healthy(), heartbeats: [] }, "sepay").level).toBe("unknown");
  });
});

describe("evaluateHealth: e-invoices (G2B-07)", () => {
  it("is green with no invoice failed for over a day", () => {
    expect(item(healthy(), "invoices").level).toBe("ok");
  });

  it("is red when an invoice failed for over a day", () => {
    const failed = {
      ...healthy(),
      invoices: { failedOverDay: 2, oldestFailedSince: new Date(NOW.getTime() - 30 * 3_600_000) },
    };
    expect(item(failed, "invoices").level).toBe("critical");
    expect(item(failed, "invoices").summary).toContain("2 hóa đơn");
    expect(evaluateHealth(failed).critical).toContain("Hóa đơn điện tử");
  });
});

describe("evaluateHealth: overall", () => {
  it("is green when everything is fine", () => {
    const report = evaluateHealth(healthy());
    expect(report.level).toBe("ok");
    expect(report.critical).toEqual([]);
    expect(report.items.map((i) => i.level)).not.toContain("warning");
  });

  it("takes the worst level and lists red items for the warning line", () => {
    const report = evaluateHealth(
      healthy({
        metrics: metrics({
          disk: { usedPct: 85, totalBytes: 100, freeBytes: 15 },
          backup: {
            configured: true,
            status: "failed",
            step: "check",
            startedAt: null,
            finishedAt: null,
            bytes: null,
          },
        }),
      }),
    );
    expect(report.level).toBe("critical");
    expect(report.critical).toEqual(["Sao lưu đêm qua"]);
  });
});

describe("evaluateHealth: disk", () => {
  const at = (usedPct: number) =>
    item(
      healthy({ metrics: metrics({ disk: { usedPct, totalBytes: 100 * GB, freeBytes: GB } }) }),
      "disk",
    ).level;
  it("turns yellow at 80% and red at 90%", () => {
    expect(at(79.9)).toBe("ok");
    expect(at(80)).toBe("warning");
    expect(at(89.9)).toBe("warning");
    expect(at(90)).toBe("critical");
  });
});

describe("evaluateHealth: RAM and CPU", () => {
  it("warns only after 10 minutes above 90%", () => {
    const cpu = (usedPct: number, highSinceMin: number | null) =>
      item(
        healthy({
          metrics: metrics({
            cpu: {
              usedPct,
              cores: 4,
              highSince: highSinceMin === null ? null : ago(highSinceMin).toISOString(),
            },
          }),
        }),
        "cpu",
      );
    expect(cpu(95, 9).level).toBe("ok");
    expect(cpu(95, 10).level).toBe("warning");
    expect(cpu(95, 10).summary).toContain("10 phút");
    expect(cpu(90, 30).level).toBe("ok");
    expect(cpu(20, null).summary).toBe("Đang dùng 20% (4 nhân).");
  });

  it("applies the same rule to RAM", () => {
    const ram = item(
      healthy({
        metrics: metrics({
          memory: { usedPct: 93, totalBytes: 8 * GB, highSince: ago(12).toISOString() },
        }),
      }),
      "memory",
    );
    expect(ram.level).toBe("warning");
  });
});

describe("evaluateHealth: queue", () => {
  it("warns above 100 pending jobs", () => {
    const q = (pending: number) =>
      item(healthy({ metrics: metrics({ queue: { pending } }) }), "queue").level;
    expect(q(100)).toBe("ok");
    expect(q(101)).toBe("warning");
  });
});

describe("evaluateHealth: backup", () => {
  const backup = (b: MetricsDetails["backup"], production = true) =>
    item({ ...healthy({ metrics: metrics({ backup: b }) }), production }, "backup");

  it("is green for last night's successful run", () => {
    const ok = backup(metrics().backup);
    expect(ok.level).toBe("ok");
    expect(ok.summary).toBe("Xong lúc 02:41 18/12, 1,2 GB.");
  });

  it("turns red the morning after a failure", () => {
    const failed = backup({
      configured: true,
      status: "failed",
      step: "upload",
      startedAt: "2026-12-17T19:30:00Z",
      finishedAt: "2026-12-17T19:35:00Z",
      bytes: null,
    });
    expect(failed.level).toBe("critical");
    expect(failed.summary).toBe("Sao lưu lúc 02:35 18/12 thất bại (bước upload).");
  });

  it("turns red when no backup ran for 26 hours", () => {
    const stale = backup({
      ...metrics().backup,
      finishedAt: ago(26 * 60 + 1).toISOString(),
    } as MetricsDetails["backup"]);
    expect(stale.level).toBe("critical");
    expect(
      backup({
        ...metrics().backup,
        finishedAt: ago(25 * 60).toISOString(),
      } as MetricsDetails["backup"]).level,
    ).toBe("ok");
  });

  it("treats a missing or unreadable status file as red", () => {
    const missing = {
      configured: true,
      status: "missing",
      step: null,
      startedAt: null,
      finishedAt: null,
      bytes: null,
    } as const;
    expect(backup(missing).level).toBe("critical");
    expect(backup({ ...missing, status: "unreadable" }).level).toBe("critical");
  });

  it("is red in production but only 'no data' on a dev machine when not set up", () => {
    expect(backup({ configured: false }, true).level).toBe("critical");
    expect(backup({ configured: false }, false).level).toBe("unknown");
  });
});

describe("evaluateHealth: HTTPS certificate", () => {
  const https = (validTo: string | null, production = true) =>
    item(
      {
        ...healthy({
          beats: [
            beat("https-certificate", {
              details: { configured: true, host: "h", validTo, error: null },
            }),
          ],
        }),
        production,
      },
      "https",
    );
  const inDays = (days: number) =>
    new Date(NOW.getTime() + days * 86_400_000 + 3_600_000).toISOString();

  it("warns under 14 days and is red under 3 days or when expired", () => {
    expect(https(inDays(14)).level).toBe("ok");
    expect(https(inDays(13)).level).toBe("warning");
    expect(https(inDays(3)).level).toBe("warning");
    expect(https(inDays(2)).level).toBe("critical");
    expect(https(ago(60).toISOString()).level).toBe("critical");
  });

  it("warns when the check could not read the certificate", () => {
    expect(https(null).level).toBe("warning");
  });

  it("reports no data when the hourly check is late", () => {
    const late = item(
      healthy({
        beats: [
          beat("https-certificate", { lastSuccessAt: ago(181), details: { configured: false } }),
        ],
      }),
      "https",
    );
    expect(late.level).toBe("unknown");
  });
});

describe("evaluateHealth: audit partitions", () => {
  const part = (lastDay: string | null) =>
    item({ ...healthy(), partitionLastDay: lastDay }, "auditPartitions");
  it("warns under 14 days ahead and is red under 3", () => {
    expect(part("2027-01-01").level).toBe("ok"); // 14 ngày / days
    expect(part("2026-12-31").level).toBe("warning");
    expect(part("2026-12-21").level).toBe("warning");
    expect(part("2026-12-20").level).toBe("critical");
    expect(part(null).level).toBe("critical");
  });
});

describe("evaluateHealth: worker and daily jobs", () => {
  it("is red when the worker stopped reporting, and resources show no data", () => {
    const input = healthy({
      beats: [beat("system-metrics", { lastSuccessAt: ago(11), details: metrics() })],
    });
    expect(item(input, "worker").level).toBe("critical");
    expect(item(input, "worker").summary).toContain("11 phút");
    expect(item(input, "disk").level).toBe("unknown");
    expect(item(input, "backup").level).toBe("unknown");
    expect(
      item(
        healthy({ beats: [beat("system-metrics", { lastSuccessAt: ago(9), details: metrics() })] }),
        "worker",
      ).level,
    ).toBe("ok");
  });

  it("is red when the worker never ran", () => {
    const input = { ...healthy(), heartbeats: [] };
    expect(item(input, "worker").level).toBe("critical");
    expect(item(input, "jobs").summary).toContain("chưa chạy lần nào");
  });

  it("warns about a late or failed daily job", () => {
    expect(
      item(
        healthy({ beats: [beat("auth-session-cleanup", { lastSuccessAt: ago(26 * 60 + 1) })] }),
        "jobs",
      ).summary,
    ).toBe('"xóa phiên đăng nhập cũ" chạy trễ.');
    const failed = item(
      healthy({ beats: [beat("audit-partitions", { lastStatus: "FAILED" })] }),
      "jobs",
    );
    expect(failed.level).toBe("warning");
    expect(failed.summary).toContain("lỗi ở lần chạy gần nhất");
    expect(item(healthy(), "jobs").summary).toBe("Cả 8 tác vụ hằng ngày chạy đúng hẹn.");
  });
});

describe("evaluateHealth: application errors", () => {
  it("warns when errors happened in the last 24 hours", () => {
    expect(item({ ...healthy(), recentErrorGroups: 0 }, "errors").level).toBe("ok");
    const some = item({ ...healthy(), recentErrorGroups: 2 }, "errors");
    expect(some.level).toBe("warning");
    expect(some.summary).toBe("2 loại lỗi trong 24 giờ qua.");
  });
});

describe("evaluateHealth: dead-letters (G2-04)", () => {
  it("is amber with unresolved dead-letters and red once one is older than 24 hours", () => {
    expect(item(healthy(), "deadLetters").level).toBe("ok");
    const fresh = item(
      { ...healthy(), deadLetters: { unresolved: 2, oldestFailedAt: ago(60) } },
      "deadLetters",
    );
    expect(fresh.level).toBe("warning");
    expect(fresh.summary).toContain("2 sự kiện không xử lý được");
    const stale = { ...healthy(), deadLetters: { unresolved: 1, oldestFailedAt: ago(25 * 60) } };
    expect(item(stale, "deadLetters").level).toBe("critical");
    expect(evaluateHealth(stale).critical).toContain("Sự kiện xử lý lỗi");
  });
});

describe("formatBytes", () => {
  it("uses Vietnamese decimals", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1.25 * GB)).toBe("1,3 GB");
  });
});
