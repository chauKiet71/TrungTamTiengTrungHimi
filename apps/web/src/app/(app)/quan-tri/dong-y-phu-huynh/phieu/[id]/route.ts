/**
 * [VI] Mở file scan phiếu đồng ý (3A, G1-10): kiểm tra phiên và quyền, ghi audit, rồi chuyển sang link tạm 5 phút của
 *      kho file. Link thật không bao giờ nằm trong trang, nên chép link trang cũng không mở được phiếu khi chưa đăng nhập.
 * [EN] Opens a consent form scan (3A, G1-10): checks the session and permission, audits, then redirects to the file
 *      store's 5-minute link. The real link never sits in the page, so a copied page link opens nothing without sign-in.
 * @req 3A, 3M, 9
 */
import { consentScanLink } from "@ttt/domain/students";
import { requireSession } from "@/lib/session";
import { studentsDeps } from "@/lib/runtime";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

/**
 * [VI] GET: chuyển tới file, hoặc 404 khi không có quyền hay không có file (không lộ phiếu nào tồn tại).
 * [EN] GET: redirects to the file, or 404 without permission or file (does not reveal which forms exist).
 * @req 3A, 3M, 9
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/quan-tri/dong-y-phu-huynh/phieu/[id]">,
): Promise<Response> {
  const session = await requireSession();
  const { id } = await context.params;
  const link = await consentScanLink(await studentsDeps(), session, id);
  if (!link.ok) {
    return new Response("Không tìm thấy phiếu.", {
      status: 404,
      headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(null, { status: 302, headers: { ...NO_STORE, Location: link.url } });
}
