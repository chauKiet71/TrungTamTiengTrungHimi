/**
 * [VI] Mở một ảnh đại diện (6.1, G2-09): kiểm phiên và quyền xem (ảnh đã duyệt: ai đăng nhập cũng xem; ảnh chờ: chủ ảnh
 *      và người duyệt), rồi chuyển sang link tạm 5 phút của kho file. Trình duyệt giữ lệnh chuyển 4 phút để không hỏi lại
 *      máy chủ mỗi lần vẽ menu. Không có quyền hay không có ảnh thì 404.
 * [EN] Opens one avatar (6.1, G2-09): checks the session and access (approved: any signed-in user; pending: owner and
 *      reviewers), then redirects to the file store's 5-minute link. Browsers keep the redirect for 4 minutes so menus
 *      do not hit the server on every render. No access or no photo gives a 404.
 * @req 6.1, 9
 */
import { photoLink, photoRuntime } from "@ttt/domain/accounts";
import { requireSession } from "@/lib/session";

/**
 * [VI] GET: chuyển tới ảnh hoặc 404. / [EN] GET: redirects to the photo or 404s.
 * @req 6.1, 9
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/anh-dai-dien/[id]">,
): Promise<Response> {
  const session = await requireSession();
  const { id } = await context.params;
  const link = await photoLink(photoRuntime(), session, id);
  if (!link.ok) {
    return new Response("Không tìm thấy ảnh.", {
      status: 404,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(null, {
    status: 302,
    headers: {
      "Cache-Control": "private, max-age=240",
      "Referrer-Policy": "no-referrer",
      Location: link.url,
    },
  });
}
