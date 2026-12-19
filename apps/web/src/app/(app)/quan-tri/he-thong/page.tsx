/**
 * [VI] Trang "Tình trạng hệ thống" chỉ Chủ TT xem (G1-15, mục 9.1). Trang có:
 *      - đủ 10 mục kèm mức và giải thích;
 *      - các nhóm lỗi ứng dụng 30 ngày qua (đã lọc dữ liệu cá nhân, mở ra xem stack);
 *      - bảng ngưỡng xanh/vàng/đỏ.
 *      Không gửi cảnh báo ra ngoài: chỉ hiện ở đây và trên trang chủ. Người khác vào thì thấy trang 404.
 * [EN] The owner-only "System health" page (G1-15, section 9.1). It shows:
 *      - all 10 items with their level and explanation;
 *      - application error groups from the last 30 days (scrubbed of personal data, expandable stack);
 *      - the green/yellow/red thresholds table.
 *      No external alerts: shown only here and on the home page. Anyone else gets a 404.
 * @req 9.1, 7, 10
 */
import {
  BACKUP_MAX_AGE_HOURS,
  CERT_CRITICAL_DAYS,
  CERT_WARNING_DAYS,
  DEAD_LETTER_CRITICAL_HOURS,
  DISK_CRITICAL_PCT,
  DISK_WARNING_PCT,
  ERROR_RETENTION_DAYS,
  formatVnDateTime,
  JOBS,
  opsRuntime,
  PARTITION_CRITICAL_DAYS,
  PARTITION_WARNING_DAYS,
  QUEUE_WARNING_PENDING,
  recentErrors,
  RESOURCE_HIGH_MINUTES,
  RESOURCE_HIGH_PCT,
  systemHealth,
  type ErrorGroupRow,
} from "@ttt/domain/ops";
import { WEBHOOK_SILENCE_DAYS } from "@ttt/domain/payments";
import { Badge, EmptyState } from "@ttt/ui";
import { ArrowLeft, Bug, Gauge, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CriticalAlert, HealthItemRow, LevelBadge } from "@/components/system-health";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tình trạng hệ thống" };

/** [VI] Tên dịch vụ hiện cho người đọc. / [EN] Service names shown to readers. */
const SERVICE_LABEL: Record<string, string> = {
  web: "Web",
  worker: "Worker",
  realtime: "Realtime",
};

/** [VI] Bảng ngưỡng, đọc từ hằng số của luật để không lệch. / [EN] Threshold table, read from the rule constants so it never drifts. */
const THRESHOLDS: readonly { item: string; warning: string; critical: string }[] = [
  {
    item: "Ổ đĩa",
    warning: `Từ ${String(DISK_WARNING_PCT)}%`,
    critical: `Từ ${String(DISK_CRITICAL_PCT)}%`,
  },
  {
    item: "RAM, CPU",
    warning: `Trên ${String(RESOURCE_HIGH_PCT)}% liên tục ${String(RESOURCE_HIGH_MINUTES)} phút`,
    critical: "—",
  },
  {
    item: "Hàng đợi công việc",
    warning: `Trên ${String(QUEUE_WARNING_PENDING)} việc chờ`,
    critical: "—",
  },
  {
    item: "Sự kiện xử lý lỗi",
    warning: "Có sự kiện không xử lý được",
    critical: `Có sự kiện lỗi quá ${String(DEAD_LETTER_CRITICAL_HOURS)} giờ chưa xử lý`,
  },
  {
    item: "Sao lưu",
    warning: "—",
    critical: `Lần gần nhất lỗi, hoặc ${String(BACKUP_MAX_AGE_HOURS)} giờ không có bản nào`,
  },
  {
    item: "Chứng chỉ HTTPS",
    warning: `Còn dưới ${String(CERT_WARNING_DAYS)} ngày`,
    critical: `Còn dưới ${String(CERT_CRITICAL_DAYS)} ngày hoặc đã hết hạn`,
  },
  {
    item: "Nhật ký thao tác (audit)",
    warning: `Tạo sẵn dưới ${String(PARTITION_WARNING_DAYS)} ngày`,
    critical: `Tạo sẵn dưới ${String(PARTITION_CRITICAL_DAYS)} ngày`,
  },
  { item: "Tác vụ nền (worker)", warning: "—", critical: "10 phút không gửi số liệu" },
  { item: "Tác vụ hằng ngày", warning: "Chạy trễ hoặc lỗi", critical: "—" },
  { item: "Lỗi ứng dụng", warning: "Có lỗi trong 24 giờ qua", critical: "—" },
  {
    item: "Nhắc học phí",
    warning: "Lần chạy gần nhất lỗi",
    critical: `${String(JOBS["tuition-reminders"].lateAfterMinutes / 60)} giờ không chạy được`,
  },
  {
    item: "Chuyển khoản SePay",
    warning: "Lần gọi API SePay gần nhất lỗi",
    critical: `${String(JOBS["sepay-reconcile"].lateAfterMinutes)} phút không đối soát được, hoặc ${String(WEBHOOK_SILENCE_DAYS)} ngày không có giao dịch nào khi còn khoản thu mở`,
  },
];

/**
 * [VI] Trang tình trạng hệ thống. / [EN] The system health page.
 * @req 9.1, 10
 */
export default function SystemHealthPage() {
  return (
    <Suspense fallback={<HealthSkeleton />}>
      <HealthScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, kiểm quyền (chỉ Chủ TT), tính tình trạng và lấy nhóm lỗi.
 * [EN] Reads the session, checks permission (owner only), computes health and loads error groups.
 * @req 9.1, 7
 */
async function HealthScreen() {
  const session = await requireSession();
  const deps = opsRuntime();
  const [report, errors] = await Promise.all([
    systemHealth(deps, session),
    recentErrors(deps, session),
  ]);
  if (report === null || errors === null) notFound();

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Trang chủ
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-3xl leading-tight">Tình trạng hệ thống</h1>
        <LevelBadge level={report.level} />
      </div>
      <p className="mt-2 max-w-prose text-muted">
        Worker đo máy chủ mỗi phút và chạy các việc dọn dẹp mỗi đêm. Hệ thống không gửi cảnh báo qua
        email hay tin nhắn: mọi cảnh báo chỉ hiện ở đây và trên trang chủ của bạn. Kiểm tra lúc{" "}
        {formatVnDateTime(report.checkedAt)}, tải lại trang để xem số mới.
      </p>

      {report.critical.length > 0 ? (
        <div className="mt-6">
          <CriticalAlert report={report} />
        </div>
      ) : null}

      <section
        aria-labelledby="items-title"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        <h2 id="items-title" className="flex items-center gap-2 font-heading text-lg">
          <Gauge className="size-5 text-brand" aria-hidden />
          Các mục theo dõi
        </h2>
        <ul className="mt-2 divide-y divide-line">
          {report.items.map((item) => (
            <HealthItemRow key={item.key} item={item} />
          ))}
        </ul>
      </section>

      <ErrorList errors={errors} />

      <section
        aria-labelledby="thresholds-title"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        <h2 id="thresholds-title" className="flex items-center gap-2 font-heading text-lg">
          <Info className="size-5 text-brand" aria-hidden />
          Khi nào chuyển vàng, chuyển đỏ
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-4 font-semibold">
                  Mục
                </th>
                <th scope="col" className="py-2 pr-4 font-semibold">
                  <LevelBadge level="warning" />
                </th>
                <th scope="col" className="py-2 font-semibold">
                  <LevelBadge level="critical" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {THRESHOLDS.map((row) => (
                <tr key={row.item}>
                  <th scope="row" className="py-2 pr-4 font-semibold">
                    {row.item}
                  </th>
                  <td className="py-2 pr-4 text-muted">{row.warning}</td>
                  <td className="py-2 text-muted">{row.critical}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/**
 * [VI] Danh sách nhóm lỗi: mỗi nhóm là một loại lỗi ở một chỗ, kèm số lần và lần gặp cuối. Stack ẩn trong
 *      <details> để danh sách gọn mà người kỹ thuật vẫn xem được.
 * [EN] Error group list: each group is one kind of error at one place, with its count and last-seen time. The stack
 *      sits in <details> so the list stays short while technical staff can still read it.
 * @req 9.1, 10
 */
function ErrorList({ errors }: { errors: ErrorGroupRow[] }) {
  return (
    <section
      aria-labelledby="errors-title"
      className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <h2 id="errors-title" className="flex items-center gap-2 font-heading text-lg">
        <Bug className="size-5 text-brand" aria-hidden />
        Lỗi ứng dụng {ERROR_RETENTION_DAYS} ngày qua
      </h2>
      <p className="mt-1 text-sm text-muted">
        Tên, số điện thoại, email và giá trị người dùng nhập đã được lọc bỏ trước khi ghi. Lỗi cũ
        hơn {ERROR_RETENTION_DAYS} ngày tự xóa.
      </p>
      {errors.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            illustration="done"
            compact
            title="Không có lỗi nào"
            hint={`Web, realtime và worker chưa gặp lỗi nào trong ${String(ERROR_RETENTION_DAYS)} ngày qua.`}
          />
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {errors.map((error) => (
            <li key={error.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{SERVICE_LABEL[error.service] ?? error.service}</Badge>
                <Badge tone="warning">{error.count} lần</Badge>
                <span className="text-xs text-muted">
                  Gần nhất {formatVnDateTime(error.lastSeenAt)} · đầu tiên{" "}
                  {formatVnDateTime(error.firstSeenAt)}
                </span>
              </div>
              <p className="mt-1.5 font-semibold break-words">
                {error.name}
                {error.message ? `: ${error.message}` : ""}
              </p>
              {error.location ? (
                <p className="font-mono text-xs break-all text-muted">{error.location}</p>
              ) : null}
              {error.stack ? (
                <details className="mt-1.5">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">
                    Xem chỗ xảy ra lỗi
                  </summary>
                  <pre className="mt-1 max-h-64 overflow-auto rounded-ctl bg-surface-2 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                    {error.stack}
                  </pre>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function HealthSkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
      <div className="skeleton h-4 w-24 rounded" />
      <div className="skeleton h-9 w-72 rounded" />
      <div className="skeleton h-80 rounded-card" />
      <div className="skeleton h-48 rounded-card" />
    </div>
  );
}
