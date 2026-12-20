/**
 * [VI] Webhook LiveKit (4P, 3F, G4-04): trang công khai thứ hai sau webhook SePay, nên tự bảo vệ: chỉ POST, body tối đa
 *      64 KB, chữ ký JWT của LiveKit (khóa API trong `.env`, kiểm cả hash của body) phải đúng, không thì 401 mà không đọc
 *      gì. Hợp lệ thì ghi nhật ký vào/ra hoặc đóng phòng trống sau giờ học. Không trả dữ liệu nào; log không chứa tên
 *      hay mã người dùng.
 * [EN] LiveKit webhook (4P, 3F, G4-04): the second public endpoint after the SePay webhook, so it guards itself: POST
 *      only, a body of at most 64 KB, and LiveKit's JWT signature (API key from `.env`, covering the body hash) must
 *      verify, else 401 without reading anything. Valid calls log joins/leaves or close an empty room after class.
 *      Nothing is returned; logs carry no names or user ids.
 * @req 4P, 3F, 9
 */
import { callsRuntime, receiveCallWebhook } from "@ttt/domain/calls";

const MAX_BODY_BYTES = 64 * 1024;

/** [VI] Trả trạng thái rỗng, không lưu cache. / [EN] Answers an empty status, never cached. */
const answer = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/**
 * [VI] POST: nhận một sự kiện từ LiveKit. / [EN] POST: receives one event from LiveKit.
 * @req 4P, 3F, 9
 */
export async function POST(request: Request): Promise<Response> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return answer(413);
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) return answer(413);
  let deps;
  try {
    deps = callsRuntime();
  } catch {
    // [VI] Chưa cấu hình LIVEKIT_*: chưa bật gọi video. / [EN] LIVEKIT_* missing: video is not enabled.
    return answer(503);
  }
  try {
    const result = await receiveCallWebhook(deps, {
      body,
      authorization: request.headers.get("authorization"),
    });
    if (!result.ok) return answer(401);
    if (result.handled === "closed") console.info("[livekit] webhook closed an empty room");
    return answer(200);
  } catch (error) {
    console.error("[livekit] webhook failed", error instanceof Error ? error.name : "unknown");
    return answer(500);
  }
}
