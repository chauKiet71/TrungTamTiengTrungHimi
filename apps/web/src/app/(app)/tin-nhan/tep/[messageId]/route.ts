/**
 * [VI] Mở ảnh/tệp trong chat (G3-13/G3-14): kiểm phiên và quyền (thành viên cuộc trò chuyện hoặc Chủ TT), rồi chuyển
 *      sang link tạm của kho file. Không có quyền, tin đã thu hồi hay không có tệp thì 404.
 * [EN] Opens a chat image/file (G3-13/G3-14): checks the session and access (conversation member or the owner), then
 *      redirects to the file store's short-lived link. No access, a recalled message or no file gives a 404.
 * @req 4O, 9
 */
import { attachmentLink, chatFileRuntime } from "@ttt/domain/chat";
import { requireSession } from "@/lib/session";

/**
 * [VI] GET: chuyển tới tệp hoặc 404. / [EN] GET: redirects to the file or 404s.
 * @req 4O, 9
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/tin-nhan/tep/[messageId]">,
): Promise<Response> {
  const session = await requireSession();
  const { messageId } = await context.params;
  let link: Awaited<ReturnType<typeof attachmentLink>> = { ok: false, reason: "notFound" };
  try {
    link = await attachmentLink(chatFileRuntime(), session, messageId);
  } catch (error) {
    console.error(
      "[web] chat attachment failed",
      error instanceof Error ? error.message : "unknown",
    );
  }
  if (!link.ok) {
    return new Response("Không tìm thấy tệp.", {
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
