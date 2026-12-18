/**
 * [VI] Ô tìm kiếm chung `Ctrl+K` (mục 2A.2): gõ để lọc lệnh có sẵn (đi tới trang, đổi giao diện…) và tìm dữ liệu trên
 *      máy chủ (học viên, tài khoản; sau này thêm lớp, lead). Không phân biệt dấu ("lan" ra "Lân"). Dùng hoàn toàn bằng
 *      bàn phím: mũi tên để chọn, Enter để mở, Esc để đóng; đúng mẫu combobox cho trình đọc màn hình.
 * [EN] The global `Ctrl+K` search (section 2A.2): typing filters built-in commands (go to a page, switch theme…) and
 *      searches server data (students, accounts; classes and leads later). Accent-insensitive ("lan" finds "Lân").
 *      Fully keyboard-driven: arrows pick, Enter opens, Esc closes; a proper combobox for screen readers.
 * @req 10
 * @see implementation-plan 2A.2, 2A.3
 */
"use client";
import { CornerDownLeft, LoaderCircle, Search, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { foldText, rankByQuery } from "./logic/text";
import { cx } from "./styles";

/** [VI] Một dòng kết quả/lệnh. / [EN] One result/command row. */
export interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon?: LucideIcon;
  /** [VI] Từ khóa thêm để lọc ("doi mat khau"). / [EN] Extra words to match ("doi mat khau"). */
  keywords?: string;
  href?: string;
}

/** [VI] Số ký tự tối thiểu trước khi hỏi máy chủ. / [EN] Characters needed before querying the server. */
export const REMOTE_MIN_CHARS = 2;
const DEBOUNCE_MS = 200;
const MAX_COMMANDS = 8;

type Remote =
  | { status: "idle" | "loading" | "error"; items: CommandItem[] }
  | { status: "ready"; items: CommandItem[] };

/**
 * [VI] Hộp tìm kiếm. `search` (nếu có) hỏi máy chủ; `onSelect` nhận dòng được chọn (nơi dùng tự điều hướng).
 * [EN] The search dialog. `search` (when given) asks the server; `onSelect` receives the chosen row (the caller
 *      navigates).
 * @req 10
 */
export function CommandPalette({
  open,
  onClose,
  commands,
  search,
  onSelect,
  placeholder = "Tìm trang, học viên, tài khoản…",
}: {
  open: boolean;
  onClose: () => void;
  commands: readonly CommandItem[];
  search?: (query: string) => Promise<CommandItem[]>;
  onSelect: (item: CommandItem) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Tìm kiếm"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-0 mx-auto mt-[8dvh] w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-card border border-line bg-surface p-0 text-left text-ink shadow-card backdrop:bg-ink/40 backdrop:backdrop-blur-[2px]"
    >
      {open ? (
        <PaletteBody
          commands={commands}
          search={search}
          onSelect={onSelect}
          placeholder={placeholder}
        />
      ) : null}
    </dialog>
  );
}

/**
 * [VI] Phần trong của hộp tìm kiếm; chỉ dựng khi mở nên mỗi lần mở là ô trống. / [EN] The dialog's inside; mounted
 *      only while open, so every opening starts blank.
 */
function PaletteBody({
  commands,
  search,
  onSelect,
  placeholder,
}: {
  commands: readonly CommandItem[];
  search?: (query: string) => Promise<CommandItem[]>;
  onSelect: (item: CommandItem) => void;
  placeholder: string;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<Remote>({ status: "idle", items: [] });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);
  const listId = useId();
  const optionId = (index: number) => `${listId}-opt-${String(index)}`;

  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  const local = rankByQuery(
    commands,
    query,
    (item) => `${item.label} ${item.keywords ?? ""}`,
  ).slice(0, MAX_COMMANDS);
  const results = [...local, ...(remote.status === "ready" ? remote.items : [])];

  const onChange = (value: string) => {
    setQuery(value);
    setActive(0);
    clearTimeout(timer.current);
    if (!search || foldText(value).length < REMOTE_MIN_CHARS) {
      setRemote({ status: "idle", items: [] });
      return;
    }
    setRemote((current) => ({ status: "loading", items: current.items }));
    const ticket = ++latest.current;
    timer.current = setTimeout(() => {
      search(value).then(
        (items) => {
          if (ticket === latest.current) setRemote({ status: "ready", items });
        },
        () => {
          if (ticket === latest.current) setRemote({ status: "error", items: [] });
        },
      );
    }, DEBOUNCE_MS);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (active + step + results.length) % results.length;
      setActive(next);
      document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = results[active];
      if (item) onSelect(item);
    }
  };

  // [VI] Gom theo nhóm nhưng giữ chỉ số phẳng để phím mũi tên chạy xuyên nhóm. / [EN] Group rows while keeping a flat index for the arrow keys.
  const groups: { name: string; rows: { item: CommandItem; index: number }[] }[] = [];
  results.forEach((item, index) => {
    const group = groups.find((g) => g.name === item.group);
    if (group) group.rows.push({ item, index });
    else groups.push({ name: item.group, rows: [{ item, index }] });
  });

  const typed = foldText(query).length > 0;
  const nothing = typed && results.length === 0 && remote.status !== "loading";

  return (
    <div className="flex max-h-[70dvh] flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="size-5 shrink-0 text-muted" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length > 0 ? optionId(active) : undefined}
          aria-label="Tìm kiếm"
          value={query}
          placeholder={placeholder}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
          className="min-h-14 flex-1 bg-transparent text-base text-ink placeholder:text-muted/70 focus:outline-none"
        />
        {remote.status === "loading" ? (
          <LoaderCircle
            className="size-5 shrink-0 animate-spin text-muted motion-reduce:animate-none"
            aria-label="Đang tìm"
          />
        ) : null}
      </div>

      <div id={listId} role="listbox" aria-label="Kết quả" className="flex-1 overflow-y-auto p-2">
        {groups.map((group) => (
          <div key={group.name} role="group" aria-label={group.name} className="mb-1">
            <p
              aria-hidden
              className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted uppercase"
            >
              {group.name}
            </p>
            {group.rows.map(({ item, index }) => {
              const Icon = item.icon;
              const selected = index === active;
              return (
                <div
                  key={item.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={selected}
                  onMouseMove={() => {
                    if (!selected) setActive(index);
                  }}
                  onClick={() => {
                    onSelect(item);
                  }}
                  className={cx(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-ctl px-3 py-2",
                    selected ? "bg-surface-2" : "",
                  )}
                >
                  {Icon ? <Icon className="size-[18px] shrink-0 text-muted" aria-hidden /> : null}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium text-ink">{item.label}</p>
                    {item.hint ? <p className="truncate text-xs text-muted">{item.hint}</p> : null}
                  </div>
                  {selected ? (
                    <CornerDownLeft className="size-4 shrink-0 text-muted" aria-hidden />
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}

        {remote.status === "error" ? (
          <p role="alert" className="px-3 py-4 text-sm text-danger">
            Chưa tìm được trên máy chủ. Kiểm tra mạng rồi gõ lại.
          </p>
        ) : null}
        {nothing ? (
          <div className="px-3 py-8 text-center">
            <p className="font-semibold text-ink">Không tìm thấy “{query.trim()}”</p>
            <p className="mt-1 text-sm text-muted">
              Thử gõ ít chữ hơn, hoặc tên đăng nhập (ví dụ hv.an).
            </p>
          </div>
        ) : null}
        {!typed && results.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted">Gõ để tìm.</p>
        ) : null}
      </div>

      <p className="hidden border-t border-line px-4 py-2 text-xs text-muted sm:block">
        <kbd className="font-sans font-semibold">↑</kbd>{" "}
        <kbd className="font-sans font-semibold">↓</kbd> để chọn ·{" "}
        <kbd className="font-sans font-semibold">Enter</kbd> để mở ·{" "}
        <kbd className="font-sans font-semibold">Esc</kbd> để đóng
      </p>
    </div>
  );
}
