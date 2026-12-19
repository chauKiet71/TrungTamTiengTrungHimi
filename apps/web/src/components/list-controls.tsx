/**
 * [VI] Điều khiển dùng chung cho các trang danh sách quản trị (HV G2-01, GV G2-02): hàng nút lọc có số đếm (cuộn ngang
 *      trên điện thoại) và nút trang trước/sau. Lọc bằng đường dẫn nên nút "Quay lại" của trình duyệt vẫn đúng.
 * [EN] Shared controls for admin list pages (students G2-01, teachers G2-02): filter chips with counts (scrolling on
 *      phones) and previous/next page links. Filters live in the URL, so the browser Back button keeps working.
 * @req 10
 */
import { cx } from "@ttt/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

/**
 * [VI] Một hàng nút lọc, cuộn ngang trên điện thoại. / [EN] A row of filter chips, scrolling on phones.
 * @req 10
 */
export function FilterChips({
  label,
  options,
}: {
  label: string;
  options: { label: string; href: string; active: boolean; count?: number }[];
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="hidden w-20 shrink-0 pt-2.5 text-sm text-muted sm:block">{label}</span>
      <ul
        aria-label={label}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        {options.map((option) => (
          <li key={option.href} className="shrink-0">
            <Link
              href={option.href}
              aria-current={option.active ? "page" : undefined}
              className={cx(
                "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors duration-150",
                option.active
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-line bg-surface text-ink hover:bg-surface-2",
              )}
            >
              {option.label}
              {option.count !== undefined ? (
                <span
                  className={cx(
                    "tabular-nums",
                    option.active ? "text-primary-fg/80" : "text-muted",
                  )}
                >
                  {option.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * [VI] Nút trang trước/sau. / [EN] Previous/next page link.
 * @req 10
 */
export function PageLink({
  href,
  disabled,
  direction,
}: {
  href: string;
  disabled: boolean;
  direction: "prev" | "next";
}) {
  const content =
    direction === "prev" ? (
      <>
        <ChevronLeft className="size-4" aria-hidden />
        Trang trước
      </>
    ) : (
      <>
        Trang sau
        <ChevronRight className="size-4" aria-hidden />
      </>
    );
  const className =
    "inline-flex min-h-11 items-center gap-1 rounded-ctl border border-line bg-surface px-3 font-semibold";
  return disabled ? (
    <span aria-disabled className={cx(className, "text-muted opacity-50")}>
      {content}
    </span>
  ) : (
    <Link href={href} className={cx(className, "hover:bg-surface-2")}>
      {content}
    </Link>
  );
}
