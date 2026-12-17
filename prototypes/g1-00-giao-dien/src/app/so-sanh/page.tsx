"use client";
/**
 * [VI] So sánh song song: cùng một trang chủ vai trò hiển thị ở hướng A và hướng B cạnh nhau,
 *      xem ở cỡ điện thoại (390px) hoặc máy tính (1280px thu nhỏ). Bấm "Chọn hướng này" để lưu lựa chọn.
 * [EN] Side-by-side comparison: the same role home rendered in direction A and B next to each other,
 *      at phone size (390px) or desktop (1280px, scaled down). "Pick this direction" saves the choice.
 * @req 2A.5
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Monitor, Smartphone } from "lucide-react";
import { PrototypeBar, ROLES, type RoleKey } from "@/components/app-shell";
import { usePrototype, type Direction } from "@/components/prototype-provider";
import { Button, cx } from "@/components/ui";

const DESKTOP_W = 1280;
const DESKTOP_H = 860;

function Frame({ role, dir, device, theme }: { role: RoleKey; dir: Direction; device: "phone" | "desktop"; theme: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    if (device !== "desktop" || !box.current) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / DESKTOP_W));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [device]);
  const src = `/${role}?dir=${dir}&embed=1&theme=${theme}`;
  if (device === "phone") {
    return (
      <iframe
        key={src}
        title={`Hướng ${dir.toUpperCase()} · ${ROLES[role].label}`}
        src={src}
        className="h-[760px] w-[390px] max-w-full rounded-[28px] border-8 border-neutral-900 bg-white shadow-xl"
      />
    );
  }
  return (
    <div ref={box} className="w-full overflow-hidden rounded-card border border-line shadow-xl" style={{ height: DESKTOP_H * scale }}>
      <iframe
        key={src}
        title={`Hướng ${dir.toUpperCase()} · ${ROLES[role].label}`}
        src={src}
        style={{ width: DESKTOP_W, height: DESKTOP_H, transform: `scale(${scale})`, transformOrigin: "0 0" }}
      />
    </div>
  );
}

export default function Compare() {
  const { dir, setDir, dark } = usePrototype();
  // [VI] Vai trò ban đầu lấy từ ?role=, sau đó người dùng tự đổi. [EN] Initial role comes from ?role=, then the user switches.
  const urlRole = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("role"),
    () => null,
  );
  const [picked, setRole] = useState<RoleKey | null>(null);
  const role: RoleKey = picked ?? (urlRole && urlRole in ROLES ? (urlRole as RoleKey) : "hoc-vien");
  const [device, setDevice] = useState<"phone" | "desktop">("phone");

  return (
    <div className="min-h-dvh">
      <PrototypeBar role={role} />
      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading mr-auto text-2xl">So sánh hướng A và B</h1>
          <div role="radiogroup" aria-label="Vai trò" className="flex flex-wrap gap-1 rounded-ctl border border-line bg-surface p-1">
            {(Object.keys(ROLES) as RoleKey[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={role === k}
                onClick={() => setRole(k)}
                className={cx("min-h-10 cursor-pointer rounded-ctl px-3 text-sm font-semibold", role === k ? "bg-primary text-primary-fg" : "text-muted hover:text-ink")}
              >
                {ROLES[k].label}
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Cỡ màn hình" className="flex gap-1 rounded-ctl border border-line bg-surface p-1">
            {(
              [
                ["phone", Smartphone, "Điện thoại"],
                ["desktop", Monitor, "Máy tính"],
              ] as const
            ).map(([k, Icon, l]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={device === k}
                onClick={() => setDevice(k)}
                className={cx("inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-ctl px-3 text-sm font-semibold", device === k ? "bg-primary text-primary-fg" : "text-muted hover:text-ink")}
              >
                <Icon className="size-4" aria-hidden /> {l}
              </button>
            ))}
          </div>
        </div>

        <div className={cx("mt-6 grid gap-6", device === "phone" ? "justify-items-center md:grid-cols-2" : "xl:grid-cols-2")}>
          {(["a", "b"] as Direction[]).map((d) => (
            <section key={d} className="flex w-full flex-col items-center gap-3">
              <div className={cx("flex w-full items-center justify-between gap-2", device === "phone" && "max-w-[390px]")}>
                <p className="font-heading text-lg">{d === "a" ? "A · Mực & Son" : "B · Ngọc bích"}</p>
                <Button variant={dir === d ? "primary" : "secondary"} icon={dir === d ? Check : undefined} onClick={() => setDir(d)}>
                  {dir === d ? "Đang chọn" : "Chọn hướng này"}
                </Button>
              </div>
              <Frame role={role} dir={d} device={device} theme={dark ? "dark" : "light"} />
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
