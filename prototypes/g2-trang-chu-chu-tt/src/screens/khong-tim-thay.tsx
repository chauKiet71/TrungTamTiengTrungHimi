/**
 * [VI] Màn 404 tiếng Việt: linh vật, lời giải thích ngắn, nút về trang chủ.
 * [EN] Vietnamese 404 screen: mascot, short explanation, back-home button.
 */
import { Home } from "lucide-react";
import { LogoWide, Mascot } from "@/components/bits";

export function KhongTimThay() {
  return (
    <div className="grid min-h-[calc(100vh-44px)] place-items-center bg-mist px-5 py-10">
      <div className="w-full max-w-md text-center">
        <LogoWide className="mx-auto h-8 w-auto" />
        <div className="relative mx-auto mt-8 w-fit">
          <p className="num font-heading text-[120px] leading-none font-black text-ink/10" aria-hidden>
            404
          </p>
          <Mascot size={120} className="absolute inset-x-0 -bottom-4 mx-auto" />
        </div>
        <h1 className="mt-6 font-heading text-2xl font-black">Không tìm thấy trang</h1>
        <p className="mt-2 text-muted">Trang này không tồn tại hoặc bạn không có quyền xem. Kiểm tra lại đường dẫn, hoặc quay về trang chủ.</p>
        <a href="#" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-ink px-5 font-semibold text-white hover:bg-red-deep">
          <Home className="size-4" aria-hidden /> Về trang chủ
        </a>
      </div>
    </div>
  );
}
