/**
 * [VI] Tín hiệu realtime cho trang chuyển khoản của HV (I.5, G4-08): khi ghi nhận một khoản đóng, worker báo qua Redis
 *      kênh `PAYMENT_CHANNEL`; app realtime chuyển tới socket của đúng HV để trang tự tải lại. Tín hiệu chỉ có mã người
 *      dùng và mã đợt, không có số tiền. Mất tín hiệu thì trang vẫn tự hỏi lại định kỳ.
 * [EN] Realtime signal for the student transfer page (I.5, G4-08): when a payment is recorded the worker publishes on the
 *      Redis channel `PAYMENT_CHANNEL`; the realtime app forwards it to that student's sockets so the page refreshes.
 *      The signal carries only the user id and installment id, never amounts. A lost signal falls back to page polling.
 * @req I.5, 10
 */
import { getRedis } from "../kernel/runtime";

/** [VI] Kênh Redis báo trang thanh toán. / [EN] Redis channel nudging payment pages. */
export const PAYMENT_CHANNEL = "ttt:payments";

/** [VI] Một tín hiệu thanh toán. / [EN] One payment signal. */
export interface PaymentSignal {
  type: "tuition";
  userId: string;
  installmentId: string;
}

/** [VI] Hàm phát tín hiệu. / [EN] A signal publisher. */
export type PaymentPublisher = (signal: PaymentSignal) => Promise<void>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [VI] Đọc tín hiệu từ chuỗi JSON (app realtime nhận qua Redis); sai dạng thì null.
 * [EN] Parses a signal from JSON (the realtime app receives it over Redis); null when malformed.
 * @req I.5
 */
export function parsePaymentSignal(raw: string): PaymentSignal | null {
  try {
    const value = JSON.parse(raw) as Partial<PaymentSignal>;
    if (value.type !== "tuition") return null;
    if (typeof value.userId !== "string" || !UUID_RE.test(value.userId)) return null;
    if (typeof value.installmentId !== "string" || !UUID_RE.test(value.installmentId)) return null;
    return { type: "tuition", userId: value.userId, installmentId: value.installmentId };
  } catch {
    return null;
  }
}

/** [VI] Phát qua Redis thật. / [EN] Publishes over the real Redis. */
const redisPublisher: PaymentPublisher = async (signal) => {
  const redis = await getRedis();
  await redis.publish(PAYMENT_CHANNEL, JSON.stringify(signal));
};

let publisher: PaymentPublisher = redisPublisher;

/**
 * [VI] Đổi hàm phát tín hiệu (test); gọi không tham số để về Redis thật.
 * [EN] Swaps the publisher (tests); call without an argument to restore Redis.
 * @req I.5
 */
export function setPaymentPublisher(next?: PaymentPublisher): void {
  publisher = next ?? redisPublisher;
}

/**
 * [VI] Báo trang thanh toán của một HV; lỗi thì bỏ qua (trang vẫn tự hỏi lại).
 * [EN] Nudges one student's payment page; failures are ignored (the page still polls).
 * @req I.5
 */
export async function signalPaymentPage(signal: PaymentSignal): Promise<void> {
  try {
    await publisher(signal);
  } catch {
    // [VI] Realtime là phần thêm. / [EN] Realtime is best effort.
  }
}
