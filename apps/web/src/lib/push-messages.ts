/**
 * [VI] Chữ và hàm thuần cho nút bật thông báo đẩy (G4-06): đổi khóa VAPID base64url sang byte cho `pushManager`, câu
 *      giải thích theo từng trạng thái của trình duyệt.
 * [EN] Copy and pure helpers for the push switch (G4-06): converts the base64url VAPID key to bytes for `pushManager`,
 *      and the explanation for each browser state.
 * @req 4O, 10
 */

/** [VI] Trạng thái nút bật push. / [EN] States of the push switch. */
export type PushSwitchState = "checking" | "unsupported" | "denied" | "off" | "on";

/** [VI] Câu giải thích dưới nút. / [EN] The line under the switch. */
export const PUSH_STATE_TEXT: Record<PushSwitchState, string> = {
  checking: "Đang kiểm tra trình duyệt…",
  unsupported:
    "Trình duyệt này chưa nhận được thông báo đẩy. Trên iPhone, thêm app vào Màn hình chính rồi mở từ đó.",
  denied: "Bạn đã chặn thông báo cho trang này. Mở cài đặt trang của trình duyệt để cho phép lại.",
  off: "Đang tắt. Bạn vẫn xem thông báo trong mục Thông báo.",
  on: "Đang bật trên trình duyệt này. Thông báo chỉ báo có tin mới, không hiện nội dung.",
};

/** [VI] Lời báo khi bật/tắt lỗi. / [EN] The notice when turning on/off fails. */
export const PUSH_FAILED = "Chưa bật được thông báo. Bạn thử lại sau nhé.";

/**
 * [VI] Đổi khóa công khai VAPID (base64url) sang mảng byte cho `applicationServerKey`.
 * [EN] Converts the base64url VAPID public key into bytes for `applicationServerKey`.
 * @req 4O
 */
export function vapidKeyBytes(key: string): Uint8Array<ArrayBuffer> {
  const padded = `${key}${"=".repeat((4 - (key.length % 4)) % 4)}`
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
