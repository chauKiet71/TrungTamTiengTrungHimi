/**
 * [VI] Webhook SePay (I.5, G2-16): ngoại lệ duy nhất của "mọi trang phải đăng nhập", nên tự bảo vệ theo thứ tự:
 *      1. Chỉ POST (Next tự trả 405 cho phương thức khác).
 *      2. Lọc IP nếu đã cấu hình `SEPAY_ALLOWED_IPS` (dải IP SePay công bố).
 *      3. Giới hạn 120 request/phút mỗi IP (trước bước kiểm khóa để không dò khóa được).
 *      4. Kiểm `Authorization: Apikey <SEPAY_WEBHOOK_KEY>` bằng so sánh thời gian hằng.
 *      5. Body tối đa 64 KB, đúng dạng webhook SePay.
 *      Hợp lệ thì lưu dữ liệu thô, đối chiếu và trả `{"success": true}` (cả khi trùng hay chưa khớp: SePay không cần
 *      gửi lại). Không trả dữ liệu nào khác; log không chứa nội dung chuyển khoản hay số tài khoản.
 * [EN] SePay webhook (I.5, G2-16): the only exception to "every page needs sign-in", so it guards itself in order:
 *      POST only (Next answers 405 otherwise); IP filter when `SEPAY_ALLOWED_IPS` is set; 120 requests/minute per IP
 *      (before the key check so keys cannot be brute-forced); constant-time `Authorization: Apikey <key>` check; a
 *      body of at most 64 KB in SePay's webhook shape. Valid calls store the raw data, match it and answer
 *      `{"success": true}` (also for duplicates and unmatched: SePay need not resend). Nothing else is returned; logs
 *      never contain the transfer note or account numbers.
 * @req I.5, 9
 */
import {
  ingestTransfer,
  ipAllowed,
  parseSepayWebhook,
  paymentsRuntime,
  sepayKeyMatches,
  sepayWebhookConfig,
  sepayWebhookLimiter,
} from "@ttt/domain/payments";
import { clientIp } from "@/lib/request-info";

const MAX_BODY_BYTES = 64 * 1024;

/** [VI] Trả JSON trạng thái, không lưu cache. / [EN] Answers a status JSON, never cached. */
function answer(status: number, success: boolean): Response {
  return new Response(JSON.stringify({ success }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** [VI] Có được qua giới hạn request không; Redis lỗi thì cho qua (vẫn còn kiểm khóa). / [EN] Rate limit; fail open. */
async function withinLimit(ip: string | undefined): Promise<boolean> {
  try {
    return await (await sepayWebhookLimiter()).hit(ip ?? "unknown");
  } catch (error) {
    console.error("[sepay] rate limiter unavailable", error instanceof Error ? error.message : "");
    return true;
  }
}

/**
 * [VI] POST: nhận một giao dịch từ SePay. / [EN] POST: receives one transaction from SePay.
 * @req I.5, 9
 */
export async function POST(request: Request): Promise<Response> {
  const config = sepayWebhookConfig();
  if (config.key.length === 0) return answer(503, false);
  const ip = clientIp(request.headers);
  if (!ipAllowed(ip, config.allowedIps)) return answer(403, false);
  if (!(await withinLimit(ip))) return answer(429, false);
  if (!sepayKeyMatches(request.headers.get("authorization"), config.key)) return answer(401, false);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return answer(413, false);
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) return answer(413, false);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return answer(400, false);
  }
  const transfer = parseSepayWebhook(body);
  if (!transfer) return answer(400, false);

  try {
    const result = await ingestTransfer(paymentsRuntime(), transfer, "WEBHOOK");
    console.info("[sepay] webhook", result.status);
    return answer(200, true);
  } catch (error) {
    console.error("[sepay] webhook failed", error instanceof Error ? error.name : "unknown");
    return answer(500, false);
  }
}
