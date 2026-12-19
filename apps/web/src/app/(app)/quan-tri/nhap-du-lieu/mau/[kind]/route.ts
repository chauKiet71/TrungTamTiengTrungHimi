/**
 * [VI] Tải file mẫu Excel của một loại dữ liệu (mục I.2, G2-22): kiểm phiên và quyền nhập dữ liệu, trả file .xlsx tạo
 *      mới mỗi lần (trang "Dữ liệu" chỉ có tiêu đề, trang "Hướng dẫn" ghi cách điền). Không có quyền thì 404.
 * [EN] Downloads the Excel template of a kind (section I.2, G2-22): checks the session and import permission, then
 *      returns a freshly built .xlsx (a header-only "Dữ liệu" sheet and a "Hướng dẫn" guide). No permission → 404.
 * @req I.2, 7
 */
import { importsRuntime, importTemplateFor } from "@ttt/domain/imports";
import { kindOfSlug } from "@/lib/import-messages";
import { requireSession } from "@/lib/session";

/**
 * [VI] GET: file mẫu, hoặc 404. / [EN] GET: the template, or 404.
 * @req I.2
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/quan-tri/nhap-du-lieu/mau/[kind]">,
): Promise<Response> {
  const session = await requireSession();
  const { kind } = await context.params;
  const result = await importTemplateFor(importsRuntime(), session, kindOfSlug(kind) ?? "");
  if (!result.ok) {
    return new Response("Không tìm thấy file mẫu.", {
      status: 404,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(result.bytes as BodyInit, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${result.fileName}"`,
    },
  });
}
