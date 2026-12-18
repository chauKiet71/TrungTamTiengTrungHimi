/**
 * [VI] Thanh phân trang: "Trang x/y", nút trước/sau và dãy số rút gọn. Hai cách dùng: trang do máy chủ dựng thì truyền
 *      `hrefFor` (mỗi trang là một link, chia sẻ được); bảng chạy trên trình duyệt thì truyền `onPageChange`.
 * [EN] Pagination bar: "Page x/y", previous/next and a compact page list. Two modes: server-rendered pages pass
 *      `hrefFor` (each page is a shareable link); in-browser tables pass `onPageChange`.
 * @req 10
 * @see implementation-plan 2A.3
 */
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { pageWindow } from "./logic/table";
import { cx } from "./styles";

type LinkLike = ComponentType<{
  href: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
  "aria-current"?: "page";
}>;

/** [VI] Link thường khi nơi dùng không truyền `linkComponent`. / [EN] Plain link when no `linkComponent` is passed. */
const PlainAnchor: LinkLike = (props) => <a {...props} />;

const CELL =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-ctl px-2 text-sm font-semibold tabular-nums transition-colors duration-150";

/**
 * [VI] Thanh phân trang. Chỉ có 1 trang thì không hiện gì. `linkComponent` cho phép dùng `next/link`.
 * [EN] Pagination bar. Renders nothing for a single page. `linkComponent` lets callers use `next/link`.
 * @req 10
 */
export function Pagination({
  page,
  pageCount,
  hrefFor,
  onPageChange,
  linkComponent,
  label = "Phân trang",
}: {
  page: number;
  pageCount: number;
  hrefFor?: (page: number) => string;
  onPageChange?: (page: number) => void;
  linkComponent?: LinkLike;
  label?: string;
}) {
  if (pageCount <= 1) return null;
  const Anchor = linkComponent ?? PlainAnchor;

  const go = (target: number, content: ReactNode, aria: string, current = false) => {
    const className = cx(
      CELL,
      current ? "bg-primary text-primary-fg" : "text-ink hover:bg-surface-2",
    );
    if (hrefFor) {
      return (
        <Anchor
          href={hrefFor(target)}
          className={className}
          aria-label={aria}
          aria-current={current ? "page" : undefined}
        >
          {content}
        </Anchor>
      );
    }
    return (
      <button
        type="button"
        className={cx(className, "cursor-pointer")}
        aria-label={aria}
        aria-current={current ? "page" : undefined}
        onClick={() => onPageChange?.(target)}
      >
        {content}
      </button>
    );
  };

  const disabled = (content: ReactNode) => (
    <span className={cx(CELL, "text-muted/50")} aria-hidden>
      {content}
    </span>
  );

  return (
    <nav aria-label={label} className="flex items-center justify-between gap-3">
      <p className="text-sm text-muted tabular-nums">
        Trang {page}/{pageCount}
      </p>
      <ul className="flex items-center gap-1">
        <li>
          {page > 1
            ? go(page - 1, <ChevronLeft className="size-5" aria-hidden />, "Trang trước")
            : disabled(<ChevronLeft className="size-5" />)}
        </li>
        {pageWindow(page, pageCount).map((item, index) => (
          <li key={item === "gap" ? `gap-${String(index)}` : item} className="hidden sm:block">
            {item === "gap"
              ? disabled("…")
              : go(item, item, `Trang ${String(item)}`, item === page)}
          </li>
        ))}
        <li>
          {page < pageCount
            ? go(page + 1, <ChevronRight className="size-5" aria-hidden />, "Trang sau")
            : disabled(<ChevronRight className="size-5" />)}
        </li>
      </ul>
    </nav>
  );
}
