/**
 * [VI] Thông báo nổi (toast) sau mỗi thao tác (mục 2A.1), có nút "Hoàn tác" cho việc nhỏ. Tự ẩn sau 5 giây (8 giây nếu
 *      có nút), dừng đếm khi rê chuột hoặc focus vào. Vùng thông báo đọc cho trình đọc màn hình (`aria-live`). Trên điện
 *      thoại nằm trên thanh điều hướng dưới đáy để không che nút.
 * [EN] Toasts after each action (section 2A.1), with "Undo" for small actions. They hide after 5 seconds (8 with an
 *      action) and pause while hovered or focused. The region is announced to screen readers (`aria-live`). On phones
 *      it sits above the bottom navigation so it never covers it.
 * @req 10
 * @see implementation-plan 2A.1
 */
"use client";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cx } from "./styles";

/** [VI] Một thông báo cần hiện. / [EN] A toast to show. */
export interface ToastInput {
  title: string;
  body?: string;
  tone?: "success" | "info" | "danger";
  action?: { label: string; onClick: () => void };
}

interface ToastItem extends ToastInput {
  id: number;
}

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

const TONE = {
  success: { Icon: CircleCheck, icon: "text-success" },
  info: { Icon: Info, icon: "text-info" },
  danger: { Icon: CircleAlert, icon: "text-danger" },
} as const;

/**
 * [VI] Bọc app để mọi component gọi được `useToast()`. / [EN] Wraps the app so any component can call `useToast()`.
 * @req 10
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);

  const schedule = useCallback(
    (id: number, ms: number) => {
      const old = timers.current.get(id);
      if (old) clearTimeout(old);
      timers.current.set(
        id,
        setTimeout(() => {
          dismiss(id);
        }, ms),
      );
    },
    [dismiss],
  );

  const push = useCallback(
    (toast: ToastInput) => {
      const id = nextId.current++;
      // [VI] Giữ tối đa 3 thông báo, bỏ cái cũ nhất. / [EN] Keep at most 3 toasts, dropping the oldest.
      setItems((list) => [...list.slice(-2), { ...toast, id }]);
      schedule(id, toast.action ? 8000 : 5000);
    },
    [schedule],
  );

  const pause = (id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
  };

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom)+0.75rem)] z-[var(--z-toast)] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:px-6"
      >
        {items.map((item) => {
          const { Icon, icon } = TONE[item.tone ?? "success"];
          return (
            <div
              key={item.id}
              role="status"
              onMouseEnter={() => {
                pause(item.id);
              }}
              onMouseLeave={() => {
                schedule(item.id, 3000);
              }}
              onFocus={() => {
                pause(item.id);
              }}
              onBlur={() => {
                schedule(item.id, 3000);
              }}
              className="rise pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-card"
            >
              <Icon className={cx("mt-0.5 size-5 shrink-0", icon)} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{item.title}</p>
                {item.body ? <p className="mt-0.5 text-sm text-muted">{item.body}</p> : null}
              </div>
              {item.action ? (
                <button
                  type="button"
                  onClick={() => {
                    item.action?.onClick();
                    dismiss(item.id);
                  }}
                  className="-my-1 inline-flex min-h-11 cursor-pointer items-center rounded-ctl px-2 text-sm font-semibold text-brand hover:bg-brand-soft"
                >
                  {item.action.label}
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => {
                  dismiss(item.id);
                }}
                className="-my-1 -mr-2 inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-ctl text-muted hover:bg-surface-2"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * [VI] Lấy hàm hiện thông báo. Phải nằm trong `ToastProvider`. / [EN] Gets the show-toast function. Must be inside
 *      `ToastProvider`.
 * @req 10
 */
export function useToast(): (toast: ToastInput) => void {
  const push = useContext(ToastContext);
  if (!push) throw new Error("useToast must be used inside <ToastProvider>");
  return useMemo(() => push, [push]);
}
