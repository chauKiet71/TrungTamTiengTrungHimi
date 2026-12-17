"use client";
/**
 * [VI] Trạng thái chung của bản mẫu: hướng giao diện (A/B), chế độ tối, kiểu dữ liệu đang xem
 *      (có dữ liệu / đang tải / trống) và toast có nút hoàn tác. Lưu lựa chọn vào localStorage.
 * [EN] Shared prototype state: UI direction (A/B), dark mode, which data state is shown
 *      (data / loading / empty) and toasts with an undo action. Choices persist in localStorage.
 * @req 2A.1, 2A.5
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CheckCircle2, X } from "lucide-react";

export type Direction = "a" | "b";
export type DataView = "data" | "loading" | "empty";

type Toast = { id: number; message: string; undo?: () => void };

type Ctx = {
  dir: Direction;
  setDir: (d: Direction) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  view: DataView;
  setView: (v: DataView) => void;
  /** [VI] Đang nhúng trong trang so sánh thì ẩn thanh điều khiển. [EN] Embedded in the compare page: hide the control bar. */
  embed: boolean;
  toast: (message: string, undo?: () => void) => void;
};

const PrototypeCtx = createContext<Ctx | null>(null);

/**
 * [VI] Lấy trạng thái bản mẫu; dùng trong mọi component con.
 * [EN] Read the prototype state; used by every child component.
 */
export function usePrototype(): Ctx {
  const ctx = useContext(PrototypeCtx);
  if (!ctx) throw new Error("usePrototype must be used inside <PrototypeProvider>");
  return ctx;
}

// [VI] <html> là nguồn sự thật cho hướng và chế độ tối (script khởi động đặt trước khi vẽ); React chỉ theo dõi nó.
// [EN] <html> is the source of truth for direction and dark mode (the boot script sets it before paint); React just observes it.
function subscribeHtml(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-dir", "class"] });
  return () => mo.disconnect();
}
const noSubscribe = () => () => {};
const readQuery = (key: string) => new URLSearchParams(window.location.search).get(key);

export function PrototypeProvider({ children }: { children: React.ReactNode }) {
  const dir = useSyncExternalStore<Direction>(
    subscribeHtml,
    () => (document.documentElement.dataset.dir === "b" ? "b" : "a"),
    () => "a",
  );
  const dark = useSyncExternalStore(subscribeHtml, () => document.documentElement.classList.contains("dark"), () => false);
  const embed = useSyncExternalStore(noSubscribe, () => readQuery("embed") === "1", () => false);
  const urlView = useSyncExternalStore(noSubscribe, () => readQuery("view"), () => null);
  const [viewOverride, setViewOverride] = useState<DataView | null>(null);
  const view: DataView = viewOverride ?? (urlView === "loading" || urlView === "empty" ? urlView : "data");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const setDir = useCallback((d: Direction) => {
    document.documentElement.dataset.dir = d;
    localStorage.setItem("g100-dir", d);
  }, []);

  const setDark = useCallback((v: boolean) => {
    document.documentElement.classList.toggle("dark", v);
    localStorage.setItem("g100-theme", v ? "dark" : "light");
  }, []);

  const setView = useCallback((v: DataView) => setViewOverride(v), []);

  const toast = useCallback((message: string, undo?: () => void) => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, message, undo }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const value = useMemo(
    () => ({ dir, setDir, dark, setDark, view, setView, embed, toast }),
    [dir, setDir, dark, setDark, view, setView, embed, toast],
  );

  return (
    <PrototypeCtx.Provider value={value}>
      {children}
      {/* [VI] Toast nằm trên thanh điều hướng dưới đáy. [EN] Toasts sit above the bottom navigation. */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="rise pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-ctl bg-primary px-4 py-3 text-sm text-primary-fg shadow-lg"
          >
            <CheckCircle2 className="size-5 shrink-0" aria-hidden />
            <span className="flex-1">{t.message}</span>
            {t.undo && (
              <button
                type="button"
                onClick={() => {
                  t.undo?.();
                  setToasts((all) => all.filter((x) => x.id !== t.id));
                }}
                className="cursor-pointer rounded-md px-2 py-1 font-semibold underline-offset-2 hover:underline"
              >
                Hoàn tác
              </button>
            )}
            <button
              type="button"
              aria-label="Đóng thông báo"
              onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
              className="cursor-pointer rounded-md p-1 opacity-80 hover:opacity-100"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </PrototypeCtx.Provider>
  );
}
