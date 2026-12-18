/**
 * [VI] Hiển thị tình trạng hệ thống (G1-15, mục 9.1) cho Chủ TT: ô tóm tắt trên trang chủ và danh sách đầy đủ ở trang
 *      "Hệ thống". Mỗi mức luôn có chữ và biểu tượng, không chỉ dựa vào màu. Mục đỏ thì hiện dòng "Cần xử lý ngay" dạng
 *      cảnh báo (role="alert").
 * [EN] System health display (G1-15, section 9.1) for the owner: the summary tile on the home page and the full list
 *      on the "System" page. Every level carries text and an icon, never colour alone. Red items show a
 *      "needs action now" line as an alert (role="alert").
 * @req 9.1, 10
 */
import type { HealthItem, HealthLevel, HealthReport } from "@ttt/domain/ops";
import { formatVnDateTime } from "@ttt/domain/ops";
import { Badge } from "@ttt/ui";
import {
  Activity,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

/** [VI] Chữ, sắc thái, biểu tượng của từng mức. / [EN] Text, tone and icon per level. */
export const LEVEL_META = {
  ok: { label: "Ổn", tone: "success", icon: CircleCheck },
  warning: { label: "Cần chú ý", tone: "warning", icon: TriangleAlert },
  critical: { label: "Có sự cố", tone: "danger", icon: OctagonAlert },
  unknown: { label: "Chưa có số liệu", tone: "neutral", icon: CircleDashed },
} as const satisfies Record<
  HealthLevel,
  { label: string; tone: "success" | "warning" | "danger" | "neutral"; icon: LucideIcon }
>;

/** [VI] Câu tóm tắt cho mức chung. / [EN] Headline for the overall level. */
const OVERALL_TEXT: Record<HealthReport["level"], string> = {
  ok: "Mọi thứ đang ổn.",
  warning: "Có mục cần chú ý.",
  critical: "Có sự cố cần xử lý.",
};

/**
 * [VI] Huy hiệu một mức. / [EN] Badge for one level.
 * @req 9.1, 10
 */
export function LevelBadge({ level }: { level: HealthLevel }) {
  const meta = LEVEL_META[level];
  return (
    <Badge tone={meta.tone} icon={meta.icon}>
      {meta.label}
    </Badge>
  );
}

/**
 * [VI] Dòng cảnh báo khi có mục đỏ. / [EN] Warning line when some item is red.
 * @req 9.1
 */
export function CriticalAlert({ report }: { report: HealthReport }) {
  if (report.critical.length === 0) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-ctl border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger"
    >
      <OctagonAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p>
        <span className="font-semibold">Cần xử lý ngay:</span> {report.critical.join(", ")}. Báo
        người phụ trách kỹ thuật kèm ảnh chụp trang này.
      </p>
    </div>
  );
}

/**
 * [VI] Một dòng mục: huy hiệu mức, tên mục, câu giải thích. / [EN] One item row: level badge, label, explanation.
 * @req 9.1, 10
 */
export function HealthItemRow({ item }: { item: HealthItem }) {
  return (
    <li className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4">
      <span className="sm:w-32 sm:shrink-0">
        <LevelBadge level={item.level} />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{item.label}</span>
        <span className="block text-sm text-muted">{item.summary}</span>
      </span>
    </li>
  );
}

/**
 * [VI] Ô "Tình trạng hệ thống" trên trang chủ Chủ TT: mức chung, cảnh báo mục đỏ, chỉ liệt kê mục chưa ổn (mục ổn gom
 *      thành một dòng), và link tới trang chi tiết.
 * [EN] The "System health" tile on the owner's home page: overall level, red-item alert, only the items that are not
 *      fine (fine ones collapse into one line), and a link to the detail page.
 * @req 9.1, 10
 */
export function SystemHealthTile({ report }: { report: HealthReport }) {
  const problems = report.items.filter((i) => i.level === "warning" || i.level === "critical");
  const fine = report.items.filter((i) => i.level === "ok").length;
  const noData = report.items.filter((i) => i.level === "unknown").length;
  return (
    <section
      aria-labelledby="system-health-title"
      className="mt-8 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="system-health-title" className="flex items-center gap-2 font-heading text-lg">
          <Activity className="size-5 text-brand" aria-hidden />
          Tình trạng hệ thống
        </h2>
        <LevelBadge level={report.level} />
      </div>
      <p className="mt-1 text-sm text-muted">
        {OVERALL_TEXT[report.level]} Kiểm tra lúc {formatVnDateTime(report.checkedAt)}.
      </p>

      {report.critical.length > 0 ? (
        <div className="mt-4">
          <CriticalAlert report={report} />
        </div>
      ) : null}

      {problems.length > 0 ? (
        <ul className="mt-2 divide-y divide-line">
          {problems.map((item) => (
            <HealthItemRow key={item.key} item={item} />
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <p className="text-sm text-muted">
          {fine} mục ổn
          {noData > 0 ? `, ${String(noData)} mục chưa có số liệu` : ""}.
        </p>
        <Link
          href="/quan-tri/he-thong"
          className="group inline-flex min-h-11 items-center gap-1 rounded-ctl text-sm font-semibold text-brand hover:underline hover:underline-offset-4"
        >
          Xem chi tiết
          <ChevronRight
            className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
            aria-hidden
          />
        </Link>
      </div>
    </section>
  );
}
