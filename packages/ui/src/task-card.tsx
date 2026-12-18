/**
 * [VI] Thẻ việc cần làm cho trang chủ (mục 2A.1: trang chủ là danh sách việc, mỗi thẻ có sẵn nút hành động). Thẻ nói
 *      việc gì, của ai, hạn lúc nào; việc gấp có vạch màu bên trái và chữ "Gấp" (không chỉ dựa vào màu).
 * [EN] To-do card for home pages (section 2A.1: the home page is a task list, every card carries its action). The card
 *      says what, for whom and by when; urgent work gets a coloured left rule and the word "Gấp" (never colour alone).
 * @req 10
 * @see implementation-plan 2A.1, 2A.2
 */
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "./badge";
import { cx, TONE_SOFT, type Tone } from "./styles";

/**
 * [VI] Một thẻ việc. `actions` là các nút/link hành động (nút chính đặt đầu tiên).
 * [EN] One task card. `actions` are the action buttons/links (main action first).
 * @req 10
 */
export function TaskCard({
  icon: Icon,
  tone = "brand",
  title,
  meta,
  due,
  urgent = false,
  actions,
  children,
}: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  meta?: ReactNode;
  due?: string;
  urgent?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article
      className={cx(
        "relative flex flex-col gap-3 overflow-hidden rounded-card border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:p-5",
        urgent && "border-l-4 border-l-danger",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          className={cx("grid size-10 shrink-0 place-items-center rounded-ctl", TONE_SOFT[tone])}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-ink">{title}</h3>
            {urgent ? <Badge tone="danger">Gấp</Badge> : null}
          </div>
          {meta ? <div className="mt-0.5 text-sm text-muted">{meta}</div> : null}
          {due ? <p className="mt-1 text-xs font-medium text-muted">Hạn: {due}</p> : null}
          {children}
        </div>
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">{actions}</div>
      ) : null}
    </article>
  );
}
