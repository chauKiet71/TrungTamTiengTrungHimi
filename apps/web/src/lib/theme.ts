/**
 * [VI] Chế độ sáng/tối (mục 2A.1): người dùng chọn Sáng, Tối hoặc Theo máy; lựa chọn lưu ở trình duyệt (khóa
 *      `ttt-theme`, cùng khóa với đoạn script chạy trước khi vẽ ở layout gốc nên không nháy). "Theo máy" đi theo cài đặt
 *      hệ điều hành, kể cả khi hệ điều hành tự đổi lúc tối. Mọi nút đổi giao diện trong app đọc chung một nguồn.
 * [EN] Light/dark mode (section 2A.1): the user picks Light, Dark or System; the choice is stored in the browser (key
 *      `ttt-theme`, the same key the pre-paint script in the root layout reads, so there is no flash). "System" follows
 *      the OS, including when the OS switches at night. Every theme control in the app reads one shared source.
 * @req 10
 * @see implementation-plan 2A.1
 */
import { useSyncExternalStore } from "react";

/** [VI] Lựa chọn giao diện. / [EN] Theme choice. */
export type ThemeChoice = "light" | "dark" | "system";

/** [VI] Khóa lưu ở localStorage (trùng script ở layout gốc). / [EN] localStorage key (matches the root layout script). */
export const THEME_KEY = "ttt-theme";
const CHANGE_EVENT = "ttt-theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * [VI] Đọc lựa chọn đã lưu; không có hoặc không đọc được thì là "Theo máy".
 * [EN] Reads the saved choice; missing or unreadable means "System".
 * @req 10
 */
export function readTheme(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

/**
 * [VI] Áp giao diện lên trang (thêm/bỏ class `dark` ở thẻ html). / [EN] Applies the theme (adds/removes `dark` on html).
 * @req 10
 */
export function applyTheme(choice: ThemeChoice): void {
  const dark = choice === "dark" || (choice === "system" && matchMedia(DARK_QUERY).matches);
  document.documentElement.classList.toggle("dark", dark);
}

/**
 * [VI] Đổi giao diện: lưu lại, áp ngay, báo mọi nút đang hiện. / [EN] Changes the theme: saves, applies, notifies
 *      every control on screen.
 * @req 10
 */
export function setTheme(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // [VI] Trình duyệt chặn lưu (chế độ riêng tư): vẫn áp cho trang này. / [EN] Storage blocked (private mode): still apply here.
  }
  applyTheme(choice);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * [VI] Theo dõi thay đổi: từ tab khác, từ nút khác, hoặc hệ điều hành đổi sáng/tối khi đang "Theo máy".
 * [EN] Watches for changes: from another tab, another control, or the OS switching while on "System".
 * @req 10
 */
export function subscribeTheme(onChange: () => void): () => void {
  const media = matchMedia(DARK_QUERY);
  const onMedia = () => {
    if (readTheme() === "system") applyTheme("system");
    onChange();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_KEY) return;
    applyTheme(readTheme());
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  media.addEventListener("change", onMedia);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
    media.removeEventListener("change", onMedia);
  };
}

/**
 * [VI] Hook đọc lựa chọn hiện tại (máy chủ luôn coi là "Theo máy"). / [EN] Hook for the current choice (the server
 *      always sees "System").
 * @req 10
 */
export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribeTheme, readTheme, () => "system");
}

/**
 * [VI] Hook cho biết trang đang tối thật hay không (sau khi tính "Theo máy"); máy chủ coi là sáng.
 * [EN] Hook telling whether the page is actually dark (after resolving "System"); the server assumes light.
 * @req 10
 */
export function useIsDark(): boolean {
  return useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}
