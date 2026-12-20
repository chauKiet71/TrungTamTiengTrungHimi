/**
 * [VI] Luật thuần của thông báo đẩy (4O, I.4, 13, G4-06): push chỉ mang một câu chung theo loại thông báo và đường dẫn
 *      trong app, không bao giờ mang tiêu đề hay nội dung thật (màn hình khóa ai cũng đọc được). Kiểm dữ liệu đăng ký
 *      push trình duyệt gửi lên: địa chỉ HTTPS, khóa base64url đúng độ dài.
 * [EN] Pure push notification rules (4O, I.4, 13, G4-06): a push carries only a generic line per notification kind and
 *      an in-app link, never the real title or body (anyone can read a lock screen). Validates the push subscription a
 *      browser sends: an HTTPS endpoint and base64url keys of sane length.
 * @req 4O, I.4, 13
 */
import { isInAppHref, type NotificationKindId } from "./rules";

/** [VI] Giới hạn của push. / [EN] Push limits. */
export const PUSH_LIMITS = {
  endpoint: 1000,
  p256dh: 200,
  auth: 100,
  /** [VI] Số lần thử gửi một thông báo. / [EN] Tries per notification. */
  maxAttempts: 5,
  /** [VI] Lỗi liên tiếp trước khi bỏ một trình duyệt. / [EN] Consecutive failures before a browser is dropped. */
  maxFailures: 5,
  batch: 100,
  /** [VI] Độ dài tối đa của tên người gửi tin chat. / [EN] Max length of a chat sender name. */
  senderName: 60,
  /** [VI] Push còn giá trị trong 1 ngày. / [EN] A push stays worth delivering for 1 day. */
  ttlSeconds: 86_400,
  /** [VI] Giữ hàng đợi đã gửi (không khóa chống trùng) 7 ngày. / [EN] Keep sent rows without a key 7 days. */
  keepDays: 7,
  /** [VI] Hàng có khóa chống trùng giữ 400 ngày để không đẩy lại. / [EN] Keyed rows stay 400 days so they never resend. */
  keepKeyedDays: 400,
} as const;

/** [VI] Tiêu đề chung của mọi push. / [EN] The shared title of every push. */
export const PUSH_TITLE = "Himi Chinese";

/** [VI] Câu chung theo loại thông báo, không có tên, số tiền hay nội dung. / [EN] Generic lines per kind. */
export const PUSH_LINE: Readonly<Record<NotificationKindId, string>> = {
  TUITION_REMINDER: "Bạn có nhắc học phí mới.",
  TUITION_OVERDUE: "Bạn có khoản học phí quá hạn.",
  BANK_ACCOUNT_CHANGED: "Thông tin chuyển khoản học phí của trung tâm vừa thay đổi.",
  AVATAR_APPROVED: "Ảnh đại diện của bạn đã được duyệt.",
  AVATAR_REJECTED: "Ảnh đại diện của bạn chưa được duyệt.",
  PAYMENT_RECEIVED: "Trung tâm đã nhận học phí của bạn.",
  SCHEDULE_CHANGED: "Lịch học của bạn vừa thay đổi.",
  HOLIDAY_ADDED: "Trung tâm có lịch nghỉ mới.",
  GENERAL: "Bạn có thông báo mới.",
  CHAT_MESSAGE: "Bạn có tin nhắn mới.",
};

/** [VI] Trang mở khi bấm push không có đường dẫn. / [EN] Page opened when a push has no link. */
export const PUSH_FALLBACK_URL = "/thong-bao";

/** [VI] Dữ liệu một push gửi tới trình duyệt. / [EN] One push payload sent to the browser. */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: NotificationKindId;
}

/**
 * [VI] Dữ liệu push của một thông báo: câu chung theo loại, đường dẫn trong app (lạ thì về trang thông báo). Tin chat chỉ
 *      có "Bạn có tin nhắn mới từ [tên]" (mục 4O), tên đã được che liên lạc ở nơi gọi.
 * [EN] A notification's push payload: the generic line for its kind and an in-app link (anything else falls back to
 *      the notifications page). Chat only says "Bạn có tin nhắn mới từ [name]" (section 4O); the caller masks the name.
 * @req 4O, 13
 */
export function pushPayload(
  kind: NotificationKindId,
  href: string | null,
  senderName: string | null = null,
): PushPayload {
  const name = senderName?.trim();
  return {
    title: PUSH_TITLE,
    body: kind === "CHAT_MESSAGE" && name ? `Bạn có tin nhắn mới từ ${name}.` : PUSH_LINE[kind],
    url: href && isInAppHref(href) ? href : PUSH_FALLBACK_URL,
    tag: kind,
  };
}

/** [VI] Đăng ký push của một trình duyệt. / [EN] One browser's push subscription. */
export interface PushKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

const key = (value: unknown, min: number, max: number): string | null =>
  typeof value === "string" && value.length >= min && value.length <= max && BASE64URL.test(value)
    ? value
    : null;

/**
 * [VI] Đọc đăng ký push trình duyệt gửi lên (dạng `PushSubscription.toJSON()`); sai dạng thì null.
 * [EN] Reads the subscription a browser sends (`PushSubscription.toJSON()` shape); null when malformed.
 * @req 4O, 9
 */
export function parsePushSubscription(input: unknown): PushKeys | null {
  if (typeof input !== "object" || input === null) return null;
  const row = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } | null };
  if (typeof row.endpoint !== "string" || row.endpoint.length > PUSH_LIMITS.endpoint) return null;
  let url: URL;
  try {
    url = new URL(row.endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const p256dh = key(row.keys?.p256dh, 40, PUSH_LIMITS.p256dh);
  const auth = key(row.keys?.auth, 16, PUSH_LIMITS.auth);
  if (!p256dh || !auth) return null;
  return { endpoint: row.endpoint, p256dh, auth };
}
