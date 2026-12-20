/**
 * [VI] Tải tệp XML của hóa đơn đã phát hành (mục U, G2B-07): kiểm phiên và quyền xem (Chủ TT, Giáo vụ; HV chỉ hóa đơn
 *      của mình), trả tệp UTF-8 tạo mới mỗi lần. Chưa phát hành hoặc không có quyền thì 404.
 * [EN] Downloads the XML of an issued invoice (section U, G2B-07): checks the session and view rights (owners, staff;
 *      students only their own), returns a freshly built UTF-8 file. Unissued or not allowed → 404.
 * @req U, 7
 */
import { invoiceXmlFile, invoicingRuntime } from "@ttt/domain/invoicing";
import { requireSession } from "@/lib/session";

/**
 * [VI] GET: tệp XML, hoặc 404. / [EN] GET: the XML file, or 404.
 * @req U
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/hoa-don/[id]/xml">,
): Promise<Response> {
  const session = await requireSession();
  const { id } = await context.params;
  const file = await invoiceXmlFile(invoicingRuntime(), session, id);
  if (!file) {
    return new Response("Không tìm thấy hóa đơn.", {
      status: 404,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(file.xml, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
    },
  });
}
