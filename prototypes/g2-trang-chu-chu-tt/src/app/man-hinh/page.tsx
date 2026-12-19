/**
 * [VI] Mục lục các màn đã có code, dựng lại theo phong cách bản 2. Nhóm theo khu vực, ghi vai trò đang xem và đường dẫn thật.
 * [EN] Index of already-built screens redone in version-2 style. Grouped by area, with the viewing role and the real route.
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LogoWide } from "@/components/bits";
import { ROLE_LABEL, SCREENS } from "@/lib/screens";

export default function ScreensIndex() {
  const groups = [...new Set(SCREENS.map((s) => s.group))];
  return (
    <main className="min-h-screen bg-mist">
      <div className="mx-auto max-w-5xl px-5 py-10">
        <div className="flex items-center gap-3">
          <LogoWide className="h-8 w-auto" />
          <Link href="/" className="ml-auto text-sm font-semibold text-red-ink hover:underline">
            ← 4 phiên bản trang chủ
          </Link>
        </div>
        <p className="mt-8 text-xs font-semibold tracking-wider text-muted uppercase">Bản mẫu · phong cách bản 2 “Bảng điều hành”</p>
        <h1 className="font-heading text-3xl font-black sm:text-4xl">Các màn đã có trong app</h1>
        <p className="mt-2 max-w-2xl text-muted">
          {SCREENS.length} màn đang chạy trong app thật, dựng lại theo phong cách đã chọn. Dữ liệu là dữ liệu mẫu. Trong từng màn, bấm phím ← → để chuyển màn.
        </p>
        <div className="mt-8 space-y-6">
          {groups.map((g) => (
            <section key={g}>
              <h2 className="mb-2 font-heading text-lg font-extrabold">{g}</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
                {SCREENS.filter((s) => s.group === g).map((s) => (
                  <li key={s.slug}>
                    <Link href={`/man-hinh/${s.slug}`} className="group flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-mist/60">
                      <span className="num grid size-8 shrink-0 place-items-center rounded-lg bg-ink text-xs font-bold text-white">{SCREENS.indexOf(s) + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{s.title}</span>
                        <span className="block truncate font-mono text-xs text-muted">{s.route}</span>
                      </span>
                      <span className="hidden rounded-md bg-mist px-2 py-0.5 text-xs font-semibold text-muted sm:inline">
                        {s.role === "guest" ? "Chưa đăng nhập" : ROLE_LABEL[s.role]}
                      </span>
                      <ArrowRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
