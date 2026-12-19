/**
 * [VI] Tìm nhanh `Ctrl+K` (mục 2A.2): mở bằng Ctrl+K / ⌘K hoặc phím "/" (khi không đang gõ chữ), hoặc bấm ô tìm ở
 *      thanh trên. Gõ để lọc trang và thao tác có sẵn (không cần dấu: "bao mat" ra "Bảo mật"); admin gõ từ 2 ký tự còn
 *      tìm cả học viên và tài khoản trên máy chủ (G2-01). Chọn một dòng thì chuyển trang hoặc đổi giao diện.
 * [EN] `Ctrl+K` quick search (section 2A.2): opens with Ctrl+K / ⌘K or "/" (when not typing), or by clicking the
 *      top-bar search box. Typing filters built-in pages and actions (accent-free: "bao mat" finds "Bảo mật"); admins
 *      typing 2+ characters also search students and accounts on the server (G2-01). Picking a row navigates or switches the theme.
 * @req 10
 * @see implementation-plan 2A.2
 */
"use client";
import type { Role } from "@ttt/shared";
import { CommandPalette, type CommandItem } from "@ttt/ui";
import { GraduationCap, Presentation, School, Search, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { commandsFor, THEME_COMMANDS } from "@/lib/navigation";
import { quickSearchAction } from "@/lib/search-actions";
import { setTheme } from "@/lib/theme";

/**
 * [VI] Phím tắt có nên mở ô tìm không: Ctrl/⌘+K luôn mở; "/" chỉ mở khi không đang gõ trong ô nhập.
 * [EN] Whether a key press should open search: Ctrl/⌘+K always does; "/" only when not typing in a field.
 */
function isOpenShortcut(event: KeyboardEvent): boolean {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") return true;
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return true;
  return !(target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

const ICONS = {
  student: GraduationCap,
  teacher: Presentation,
  account: UserRound,
  class: School,
} as const;

/** [VI] Tìm trên máy chủ, gắn biểu tượng ở trình duyệt. / [EN] Server search, icons attached in the browser. */
async function remoteSearch(query: string): Promise<CommandItem[]> {
  const rows = await quickSearchAction(query);
  return rows.map((row) => ({ ...row, icon: ICONS[row.kind] }));
}

/**
 * [VI] Nút mở tìm nhanh và hộp tìm. `wide` là ô dài ở máy tính, còn lại là nút biểu tượng ở điện thoại.
 * [EN] The quick search trigger and dialog. `wide` is the long box on desktop, otherwise an icon button on phones.
 * @req 10
 */
export function CommandSearch({
  roles,
  canSearchServer,
}: {
  roles: readonly Role[];
  canSearchServer: boolean;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const commands = useMemo(() => commandsFor(roles), [roles]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isOpenShortcut(event)) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const onSelect = (item: CommandItem) => {
    setOpen(false);
    if (item.id in THEME_COMMANDS) {
      setTheme(THEME_COMMANDS[item.id as keyof typeof THEME_COMMANDS]);
      return;
    }
    if (item.href) router.push(item.href);
  };

  const openPalette = () => {
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={openPalette}
        aria-label="Tìm nhanh"
        title="Tìm nhanh (Ctrl+K)"
        className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-ctl text-ink transition-colors duration-150 hover:bg-surface-2 sm:hidden"
      >
        <Search className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={openPalette}
        aria-keyshortcuts="Control+K"
        className="hidden min-h-11 w-full max-w-sm cursor-pointer items-center gap-3 rounded-ctl border border-line bg-surface-2/60 px-3 text-left text-muted transition-colors duration-150 hover:border-brand/40 sm:flex"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="flex-1 truncate text-sm">Tìm nhanh…</span>
        <kbd className="rounded border border-line bg-surface px-1.5 font-sans text-xs">Ctrl K</kbd>
      </button>
      <CommandPalette
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        commands={commands}
        search={canSearchServer ? remoteSearch : undefined}
        onSelect={onSelect}
        placeholder={canSearchServer ? "Tìm trang, tài khoản…" : "Tìm trang, thao tác…"}
      />
    </>
  );
}
