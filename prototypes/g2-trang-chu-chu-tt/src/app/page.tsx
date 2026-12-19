/**
 * [VI] Trang mở đầu: giới thiệu 4 phiên bản trang chủ Chủ TT theo bộ nhận diện Himi, mỗi phiên bản một thẻ có bảng màu và mô tả.
 * [EN] Landing page: the 4 owner-home versions in the Himi brand, one card each with its palette and description.
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LogoWide, Mascot } from "@/components/bits";
import { VERSIONS } from "@/lib/data";

const SWATCH: Record<number, string[]> = {
  1: ["#FFFFFF", "#FFF5F3", "#D93A2B", "#FF8E2D", "#222222"],
  2: ["#222222", "#F6F6F7", "#FFFFFF", "#FF4C3B", "#FF8E2D"],
  3: ["#F6F6F7", "#FFFFFF", "#222222", "#D93A2B", "#FF8E2D"],
  4: ["#FF4C3B", "#FF8E2D", "#FFF1E3", "#222222", "#FFFFFF"],
};

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:py-14">
      <LogoWide className="h-9 w-auto" />
      <div className="mt-8 flex items-center gap-5">
        <div className="flex-1">
          <p className="text-sm font-semibold text-red-ink">Bản mẫu · Trang chủ Chủ trung tâm</p>
          <h1 className="mt-1 font-heading text-3xl leading-tight font-black sm:text-[40px]">4 phiên bản, cùng bộ nhận diện Himi</h1>
          <p className="mt-3 max-w-2xl text-muted">
            Cả 4 bản dùng đúng 4 màu của cẩm nang: Đỏ Nhiệt Huyết #FF4C3B, Cam Năng Động #FF8E2D, Đen Mascot #222222, Trắng. Tiêu đề Nunito, nội dung Inter.
            Cùng dữ liệu mẫu, khác bố cục và cảm giác. Bấm Duyệt trên một yêu cầu để thử luồng duyệt có hoàn tác.
          </p>
        </div>
        <Mascot size={120} className="wave hidden sm:block" />
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2">
        {VERSIONS.map((v) => (
          <li key={v.n}>
            <Link href={`/${v.n}`} className="group flex h-full flex-col rounded-3xl border border-line bg-white p-5 transition-shadow hover:shadow-[0_18px_40px_-24px_rgb(34_34_34/0.45)]">
              <div className="flex items-center gap-3">
                <span className="scarf grid size-11 place-items-center rounded-2xl font-heading text-xl font-black text-ink">{v.n}</span>
                <h2 className="font-heading text-xl font-black">{v.name}</h2>
                <ArrowRight className="ml-auto size-5 text-muted transition-transform group-hover:translate-x-1" aria-hidden />
              </div>
              <p className="mt-3 flex-1 text-sm text-muted">{v.hint}</p>
              <div className="mt-4 flex gap-1.5" aria-hidden>
                {SWATCH[v.n]?.map((c) => (
                  <span key={c} className="h-6 flex-1 rounded-lg ring-1 ring-line" style={{ background: c }} />
                ))}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-muted">
        Mẹo: trong trang của từng bản, bấm phím <kbd className="rounded border border-line px-1">1</kbd>–<kbd className="rounded border border-line px-1">4</kbd> để đổi nhanh.
        Nút đỏ có chữ dùng đỏ đậm #D93A2B vì chữ trắng trên #FF4C3B không đủ độ tương phản để dễ đọc.
      </p>
    </main>
  );
}
