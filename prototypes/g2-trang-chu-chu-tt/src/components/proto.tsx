"use client";
/**
 * [VI] Trạng thái dùng chung cho 4 phiên bản: danh sách chờ duyệt (duyệt/từ chối có hoàn tác 6 giây) và toast.
 *      Thanh đen trên cùng chỉ có ở bản mẫu: đổi phiên bản (phím 1–4), đặt lại dữ liệu.
 * [EN] Shared state for the 4 versions: approval queue (approve/reject with 6-second undo) and toasts.
 *      The black top bar exists only in the prototype: switch version (keys 1–4), reset data.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, RotateCcw, Undo2, X } from "lucide-react";
import { approvals as seed, vnd, VERSIONS, type Approval } from "@/lib/data";

type Toast = { id: number; text: string; undo?: () => void };

type Ctx = {
  approvals: Approval[];
  decide: (id: string, approved: boolean) => void;
  toast: (text: string, undo?: () => void) => void;
  reset: () => void;
};

const ProtoCtx = createContext<Ctx | null>(null);

/** [VI] Đọc trạng thái bản mẫu. [EN] Read prototype state. */
export function useProto(): Ctx {
  const ctx = useContext(ProtoCtx);
  if (!ctx) throw new Error("useProto outside ProtoProvider");
  return ctx;
}

/** [VI] Bọc toàn bộ app. [EN] Wraps the whole app. */
export function ProtoProvider({ children }: { children: ReactNode }) {
  const [approvals, setApprovals] = useState<Approval[]>(seed);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback(
    (text: string, undo?: () => void) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-2), { id, text, undo }]);
      window.setTimeout(() => dismiss(id), 6000);
    },
    [dismiss],
  );

  const decide = useCallback(
    (id: string, approved: boolean) => {
      const index = approvals.findIndex((a) => a.id === id);
      const item = approvals[index];
      if (!item) return;
      setApprovals(approvals.filter((a) => a.id !== id));
      toast(`${approved ? "Đã duyệt" : "Đã từ chối"} ${item.kind.toLowerCase()} ${vnd(item.amount)} · ${item.who}`, () =>
        setApprovals((cur) => (cur.some((a) => a.id === id) ? cur : [...cur.slice(0, index), item, ...cur.slice(index)])),
      );
    },
    [approvals, toast],
  );

  const reset = useCallback(() => {
    setApprovals(seed);
    toast("Đã đặt lại dữ liệu mẫu");
  }, [toast]);

  return (
    <ProtoCtx.Provider value={{ approvals, decide, toast, reset }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-3 lg:bottom-6">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="rise pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-2 text-sm text-white shadow-[0_12px_32px_-12px_rgb(0_0_0/0.5)]"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/15">
              <Check className="size-3.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 py-1.5">{t.text}</span>
            {t.undo ? (
              <button
                type="button"
                onClick={() => {
                  t.undo?.();
                  dismiss(t.id);
                }}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-3 font-semibold text-orange hover:bg-white/10"
              >
                <Undo2 className="size-4" aria-hidden /> Hoàn tác
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Đóng thông báo"
              onClick={() => dismiss(t.id)}
              className="grid size-9 cursor-pointer place-items-center rounded-full text-white/70 hover:bg-white/10"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ProtoCtx.Provider>
  );
}

/**
 * [VI] Thanh đen của bản mẫu: tên phiên bản, nút 1–4, đặt lại. Phím 1–4 đổi nhanh.
 * [EN] Prototype bar: version name, buttons 1–4, reset. Keys 1–4 switch fast.
 */
export function ProtoBar() {
  const path = usePathname();
  const router = useRouter();
  const { reset } = useProto();
  const current = Number(path.replace("/", "")) || 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && ["INPUT", "TEXTAREA"].includes(el.tagName)) return;
      if (["1", "2", "3", "4"].includes(e.key)) router.push(`/${e.key}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const v = VERSIONS.find((x) => x.n === current);
  return (
    <div className="relative z-40 flex h-11 items-center gap-2 bg-[#141414] px-3 text-[13px] text-white/80">
      <Link href="/" className="hidden font-semibold text-white hover:underline sm:inline">
        Bản mẫu · 4 phiên bản
      </Link>
      <span className="hidden text-white/30 sm:inline">/</span>
      <span className="truncate text-white">{v ? `${v.n}. ${v.name}` : "Chọn phiên bản"}</span>
      <div className="ml-auto flex items-center gap-1" role="group" aria-label="Đổi phiên bản">
        {VERSIONS.map((x) => (
          <Link
            key={x.n}
            href={`/${x.n}`}
            aria-current={x.n === current ? "page" : undefined}
            title={x.name}
            className={`grid size-8 place-items-center rounded-lg font-semibold ${
              x.n === current ? "bg-red-ink text-white" : "text-white/70 hover:bg-white/10"
            }`}
          >
            {x.n}
          </Link>
        ))}
        <button
          type="button"
          onClick={reset}
          title="Đặt lại dữ liệu mẫu"
          aria-label="Đặt lại dữ liệu mẫu"
          className="ml-1 grid size-8 cursor-pointer place-items-center rounded-lg text-white/70 hover:bg-white/10"
        >
          <RotateCcw className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
