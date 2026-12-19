/**
 * [VI] Thanh dưới đáy nền đen theo phong cách bản 2, trên điện thoại và máy tính bảng (dưới 1024px), nơi GV và HV dùng
 *      nhiều nhất; mục đang mở có vạch khăn đỏ cam ở mép trên. Tối đa 5 nút to
 *      (cao 64px, dễ bấm bằng ngón cái), có chữ dưới biểu tượng. Quá 5 mục thì nút "Thêm" mở các mục giữa, còn "Tôi"
 *      vẫn ở cuối thanh (G2-02).
 *      Chừa chỗ cho thanh điều hướng của iPhone (safe area).
 * [EN] Bottom bar on phones and tablets (under 1024px), where teachers and students spend most time: up to 5 large
 *      buttons (64px tall, thumb friendly) with a label under each icon. Over 5 items, the last button is "More" and
 *      opens the rest. Leaves room for the iPhone home indicator (safe area).
 * @req 10
 * @see implementation-plan 2A.1
 */
"use client";
import type { Role } from "@ttt/shared";
import { cx, Dialog } from "@ttt/ui";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { isActive, navFor, splitForBottomNav, type NavItem } from "@/lib/navigation";

const ITEM =
  "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 px-1 text-xs font-medium transition-colors duration-150";

/**
 * [VI] Thanh dưới đáy. / [EN] The bottom bar.
 * @req 10
 */
export function BottomNav({ roles }: { roles: readonly Role[] }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const { shown, more, last } = splitForBottomNav(navFor(roles));
  const moreActive = more.some((item) => isActive(pathname, item.href));

  return (
    <nav
      aria-label="Menu chính"
      className="fixed inset-x-0 bottom-0 z-(--z-nav) bg-nav pb-[env(safe-area-inset-bottom)] text-nav-fg lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {shown.map((item) => (
          <NavButton key={item.href} item={item} pathname={pathname} />
        ))}
        {more.length > 0 ? (
          <li className="flex flex-1">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(true);
              }}
              className={cx(
                ITEM,
                "relative cursor-pointer",
                moreActive ? "text-nav-fg" : "text-nav-muted hover:text-nav-fg",
              )}
            >
              {moreActive ? <ActiveBar /> : null}
              <span className="grid h-7 w-12 place-items-center rounded-full">
                <Ellipsis className="size-5" aria-hidden />
              </span>
              Thêm
            </button>
          </li>
        ) : null}
        {last ? <NavButton item={last} pathname={pathname} /> : null}
      </ul>
      <Dialog
        open={moreOpen}
        onClose={() => {
          setMoreOpen(false);
        }}
        title="Thêm"
      >
        <ul className="space-y-1">
          {more.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={() => {
                  setMoreOpen(false);
                }}
                aria-current={isActive(pathname, href) ? "page" : undefined}
                className="flex min-h-12 items-center gap-3 rounded-ctl px-3 font-medium hover:bg-surface-2"
              >
                <Icon className="size-5 text-muted" aria-hidden />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </Dialog>
    </nav>
  );
}

/**
 * [VI] Một nút trên thanh dưới đáy. / [EN] One bottom bar button.
 */
function NavButton({ item, pathname }: { item: NavItem; pathname: string }) {
  const { href, label, icon: Icon } = item;
  const active = isActive(pathname, href);
  return (
    <li className="flex flex-1">
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cx(
          ITEM,
          "relative",
          active ? "text-nav-fg" : "text-nav-muted hover:text-nav-fg",
        )}
      >
        {active ? <ActiveBar /> : null}
        <span
          className={cx(
            "grid h-7 w-12 place-items-center rounded-full transition-colors duration-150",
            active && "bg-nav-active",
          )}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        {label}
      </Link>
    </li>
  );
}

/**
 * [VI] Vạch khăn đỏ cam ở mép trên của nút đang mở. / [EN] Red-orange scarf bar on top of the active button.
 */
function ActiveBar() {
  return (
    <span
      className="scarf absolute top-0 left-1/2 h-1 w-10 -translate-x-1/2 rounded-b-full"
      aria-hidden
    />
  );
}
