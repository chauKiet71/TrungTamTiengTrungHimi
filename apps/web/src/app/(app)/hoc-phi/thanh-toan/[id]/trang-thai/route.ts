/**
 * [VI] Trạng thái một đợt học phí cho trang chuyển khoản hỏi lại mỗi 3 giây (I.5, G2-15). Chỉ HV chủ đợt đọc được;
 *      người khác 404. Chỉ có GET: không có đường nào cho HV tự đánh dấu đã trả.
 * [EN] One installment's status, polled every 3 seconds by the transfer page (I.5, G2-15). Only the owning student
 *      can read it; others get a 404. GET only: there is no way for a student to mark anything paid.
 * @req I.5, 9
 */
import { paymentsRuntime, transferStatus } from "@ttt/domain/payments";
import { requireSession } from "@/lib/session";

const NO_STORE = { "Cache-Control": "no-store", "Content-Type": "application/json" };

/**
 * [VI] GET: `{ paid, paidVnd, remainingVnd }` hoặc 404. / [EN] GET: `{ paid, paidVnd, remainingVnd }` or 404.
 * @req I.5, 9
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/hoc-phi/thanh-toan/[id]/trang-thai">,
): Promise<Response> {
  const session = await requireSession();
  const { id } = await context.params;
  const status = await transferStatus(paymentsRuntime(), session, id);
  if (!status.ok) {
    return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: NO_STORE });
  }
  return new Response(
    JSON.stringify({
      paid: status.paid,
      paidVnd: status.paidVnd,
      remainingVnd: status.remainingVnd,
    }),
    { status: 200, headers: NO_STORE },
  );
}
