/**
 * [VI] Mảnh giao diện dùng chung cho lớp học (3D, G2-03): huy hiệu trạng thái, thước sĩ số (đã có / tối đa, vạch sĩ số
 *      tối thiểu, đổi màu khi đủ hoặc đầy) và dòng lịch học. Không có hook nên dùng được ở Server Component.
 * [EN] Shared class UI pieces (3D, G2-03): status badge, seat meter (enrolled / max, a minimum-size marker, colour once
 *      the class is viable or full) and the schedule line. No hooks, so they work in Server Components.
 * @req 3D, Q, 10
 */
import { Badge, cx } from "@ttt/ui";
import { CalendarClock } from "lucide-react";
import {
  CLASS_STATUS,
  formatSchedule,
  type ClassStatusKey,
  type SlotLike,
} from "@/lib/class-messages";

/**
 * [VI] Huy hiệu trạng thái lớp. / [EN] Class status badge.
 * @req 3D
 */
export function ClassStatusBadge({ status }: { status: ClassStatusKey }) {
  const meta = CLASS_STATUS[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

/**
 * [VI] Thước sĩ số: thanh đầy dần theo số HV, vạch dọc ở sĩ số tối thiểu. Chưa đủ tối thiểu: màu cam; đủ: xanh; đầy:
 *      màu chính. Trình đọc màn hình đọc câu đầy đủ.
 * [EN] Seat meter: the bar fills with students, a tick marks the minimum size. Below minimum: amber; viable: green;
 *      full: brand colour. Screen readers get a full sentence.
 * @req 3D, Q
 */
export function SeatMeter({
  enrolled,
  min,
  max,
  compact = false,
}: {
  enrolled: number;
  min: number;
  max: number;
  compact?: boolean;
}) {
  const percent = max > 0 ? Math.min(100, (enrolled / max) * 100) : 0;
  const minPercent = max > 0 ? Math.min(100, (min / max) * 100) : 0;
  const full = enrolled >= max;
  const viable = enrolled >= min;
  const tone = full ? "bg-brand" : viable ? "bg-success" : "bg-warning";
  const sentence = `${String(enrolled)} trên ${String(max)} HV, tối thiểu ${String(min)}${
    full ? ", lớp đã đầy" : viable ? ", đã đủ để mở lớp" : ", chưa đủ để mở lớp"
  }`;
  return (
    <div className={cx("min-w-0", compact ? "w-28" : "w-full")}>
      <div className="flex items-baseline justify-between gap-2 text-sm" aria-hidden>
        <span className="font-semibold tabular-nums">
          {enrolled}/{max}
        </span>
        {compact ? null : (
          <span className="text-xs text-muted">
            {full ? "Đã đầy" : viable ? "Đủ để mở" : `Cần ít nhất ${String(min)}`}
          </span>
        )}
      </div>
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={enrolled}
        aria-label={sentence}
        className="relative mt-1 h-2 overflow-hidden rounded-full bg-surface-2"
      >
        <div
          className={cx("h-full rounded-full transition-[width]", tone)}
          style={{ width: `${String(percent)}%` }}
        />
        {min > 0 && min < max ? (
          <span
            aria-hidden
            className="absolute top-0 h-full w-0.5 bg-ink/40"
            style={{ left: `calc(${String(minPercent)}% - 1px)` }}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * [VI] Dòng lịch học có biểu tượng. / [EN] Schedule line with an icon.
 * @req 3D
 */
export function ScheduleLine({
  slots,
  className,
}: {
  slots: readonly SlotLike[];
  className?: string;
}) {
  return (
    <span className={cx("inline-flex items-center gap-1.5", className)}>
      <CalendarClock className="size-4 shrink-0 text-muted" aria-hidden />
      <span className="tabular-nums">{formatSchedule(slots)}</span>
    </span>
  );
}
