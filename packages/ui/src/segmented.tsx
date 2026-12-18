/**
 * [VI] Nút chọn một trong vài lựa chọn (ví dụ Sáng / Tối / Theo máy). Đúng mẫu radiogroup: Tab vào nhóm, phím mũi tên
 *      đổi lựa chọn, lựa chọn đang chọn có dấu và màu nền.
 * [EN] Segmented control for picking one of a few options (e.g. Light / Dark / System). A proper radiogroup: Tab enters
 *      the group, arrow keys move the choice, the chosen option gets a check-free filled background.
 * @req 10
 */
"use client";
import type { LucideIcon } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import { cx } from "./styles";

/** [VI] Một lựa chọn. / [EN] One option. */
export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

/**
 * [VI] Nhóm lựa chọn. / [EN] The option group.
 * @req 10
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const index = options.findIndex((option) => option.value === value);
    const next = (index + step + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="inline-flex rounded-ctl border border-line bg-surface-2 p-1"
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => {
              onChange(option.value);
            }}
            className={cx(
              "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[9px] px-3 text-sm font-semibold transition-colors duration-150",
              checked ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink",
            )}
          >
            {Icon ? <Icon className="size-4" aria-hidden /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
