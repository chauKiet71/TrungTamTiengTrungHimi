/**
 * [VI] Cổng gửi Web Push (4O, G4-06): bản thật dùng thư viện `web-push` với khóa VAPID trong `.env`, bản trong bộ nhớ
 *      cho test. Service chỉ thấy giao diện này. Dịch vụ push trả 404/410 nghĩa là trình duyệt đã bỏ đăng ký.
 * [EN] The Web Push port (4O, G4-06): the real one uses the `web-push` library with VAPID keys from `.env`, the
 *      in-memory one serves tests. Services only see this interface. A 404/410 from the push service means the browser
 *      dropped the subscription.
 * @req 4O, 13
 */
import { sendNotification, WebPushError } from "web-push";
import { PUSH_LIMITS, type PushKeys, type PushPayload } from "./push-rules";

/** [VI] Kết quả gửi một push. / [EN] Outcome of one push. */
export type PushOutcome = "sent" | "gone" | "failed";

/** [VI] Cổng gửi push. / [EN] The push port. */
export interface PushSender {
  /** [VI] Khóa VAPID công khai, trình duyệt cần để đăng ký. / [EN] Public VAPID key browsers subscribe with. */
  readonly publicKey: string;
  send(keys: PushKeys, payload: PushPayload): Promise<PushOutcome>;
}

/** [VI] Cấu hình VAPID. / [EN] VAPID configuration. */
export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** [VI] `mailto:` hoặc `https:` để dịch vụ push liên hệ. / [EN] `mailto:` or `https:` contact for push services. */
  subject: string;
}

/**
 * [VI] Cổng push thật qua `web-push`. Lỗi mạng hay 5xx là "failed" (thử lại sau), 404/410 là "gone".
 * [EN] The real push port via `web-push`. Network errors and 5xx are "failed" (retried later), 404/410 is "gone".
 * @req 4O
 */
export function createWebPushSender(config: VapidConfig): PushSender {
  return {
    publicKey: config.publicKey,
    async send(keys, payload) {
      try {
        await sendNotification(
          { endpoint: keys.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
          JSON.stringify(payload),
          { TTL: PUSH_LIMITS.ttlSeconds, urgency: "normal", vapidDetails: config },
        );
        return "sent";
      } catch (error) {
        if (
          error instanceof WebPushError &&
          (error.statusCode === 404 || error.statusCode === 410)
        ) {
          return "gone";
        }
        return "failed";
      }
    },
  };
}

/** [VI] Cổng push trong bộ nhớ cho test. / [EN] In-memory push port for tests. */
export interface MemoryPushSender extends PushSender {
  readonly sent: { endpoint: string; payload: PushPayload }[];
  /** [VI] Kết quả ép cho từng địa chỉ; mặc định "sent". / [EN] Forced outcome per endpoint; "sent" by default. */
  readonly outcomes: Map<string, PushOutcome>;
}

/**
 * [VI] Tạo cổng push trong bộ nhớ. / [EN] Creates the in-memory push port.
 * @req 4O
 */
export function createMemoryPushSender(): MemoryPushSender {
  const sent: { endpoint: string; payload: PushPayload }[] = [];
  const outcomes = new Map<string, PushOutcome>();
  return {
    publicKey: "khoa-cong-khai-thu",
    sent,
    outcomes,
    send(keys, payload) {
      const outcome = outcomes.get(keys.endpoint) ?? "sent";
      if (outcome === "sent") sent.push({ endpoint: keys.endpoint, payload });
      return Promise.resolve(outcome);
    },
  };
}
