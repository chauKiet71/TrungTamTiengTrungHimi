/**
 * [VI] Nút đổi giao diện sáng/tối. `ThemeToggle` là nút biểu tượng ở thanh trên (bấm là đổi ngay sang chế độ ngược
 *      lại); `ThemeChooser` là nhóm 3 lựa chọn Sáng / Tối / Theo máy ở trang "Tôi".
 * [EN] Light/dark controls. `ThemeToggle` is the top-bar icon button (one tap flips to the other mode); `ThemeChooser`
 *      is the Light / Dark / System group on the "Me" page.
 * @req 10
 * @see implementation-plan 2A.1
 */
"use client";
import { Segmented } from "@ttt/ui";
import { Monitor, Moon, Sun } from "lucide-react";
import { setTheme, useIsDark, useThemeChoice, type ThemeChoice } from "@/lib/theme";

/**
 * [VI] Nút biểu tượng đổi sáng/tối. / [EN] Icon button that flips light/dark.
 * @req 10
 */
export function ThemeToggle() {
  const dark = useIsDark();
  const label = dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối";
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={() => {
        setTheme(dark ? "light" : "dark");
      }}
      aria-label={label}
      title={label}
      className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-ctl text-ink transition-colors duration-150 hover:bg-surface-2"
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

const OPTIONS = [
  { value: "light", label: "Sáng", icon: Sun },
  { value: "dark", label: "Tối", icon: Moon },
  { value: "system", label: "Theo máy", icon: Monitor },
] as const;

/**
 * [VI] Chọn Sáng / Tối / Theo máy. / [EN] Light / Dark / System picker.
 * @req 10
 */
export function ThemeChooser() {
  const choice = useThemeChoice();
  return (
    <Segmented<ThemeChoice>
      label="Giao diện"
      value={choice}
      options={OPTIONS}
      onChange={(value) => {
        setTheme(value);
      }}
    />
  );
}
