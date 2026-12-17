/**
 * [VI] Cổng gửi SMS (3A, G1-10). Chưa chọn nhà cung cấp thật (mục 14), nên bản đầu là nhà cung cấp giả lập: tin nhắn
 *      vào một hộp thư trong Redis (50 tin gần nhất, giữ 1 ngày) để xem ở trang /dev/sms trên máy dev. Trên production
 *      không có nhà cung cấp thì báo lỗi rõ ràng, không giả vờ đã gửi. Không ghi nội dung tin (có mã) ra log (mục 9).
 * [EN] SMS sending port (3A, G1-10). No real provider is chosen yet (section 14), so the first version is a fake one:
 *      messages land in a Redis inbox (last 50, kept for 1 day) shown at /dev/sms on dev machines. In production without a
 *      provider it fails loudly instead of pretending to send. Message text (it holds codes) is never logged (section 9).
 * @req 3A, 9
 */

/** [VI] Cổng gửi SMS. / [EN] SMS sending port. */
export interface SmsSender {
  send(to: string, text: string): Promise<void>;
}

/** [VI] Một tin trong hộp thư giả lập. / [EN] One message in the fake inbox. */
export interface FakeSms {
  to: string;
  text: string;
  sentAt: string;
}

/** [VI] Phần Redis cần dùng. / [EN] The slice of Redis this needs. */
export interface SmsRedis {
  lPush(key: string, value: string): Promise<unknown>;
  lTrim(key: string, start: number, stop: number): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  lRange(key: string, start: number, stop: number): Promise<string[]>;
}

const INBOX_KEY = "dev:sms";
const INBOX_SIZE = 50;
const INBOX_SECONDS = 24 * 60 * 60;

/**
 * [VI] Nhà cung cấp giả lập: đẩy tin vào hộp thư Redis. / [EN] Fake provider: pushes messages into the Redis inbox.
 * @req 3A
 */
export function createFakeSmsSender(
  redis: SmsRedis,
  now: () => Date = () => new Date(),
): SmsSender {
  return {
    async send(to, text) {
      const entry: FakeSms = { to, text, sentAt: now().toISOString() };
      await redis.lPush(INBOX_KEY, JSON.stringify(entry));
      await redis.lTrim(INBOX_KEY, 0, INBOX_SIZE - 1);
      await redis.expire(INBOX_KEY, INBOX_SECONDS);
    },
  };
}

/**
 * [VI] Đọc hộp thư giả lập, tin mới nhất trước. / [EN] Reads the fake inbox, newest first.
 * @req 3A
 */
export async function readFakeSmsInbox(redis: SmsRedis): Promise<FakeSms[]> {
  const raw = await redis.lRange(INBOX_KEY, 0, INBOX_SIZE - 1);
  return raw.map((line) => JSON.parse(line) as FakeSms);
}

/** [VI] Bản ghi lại tin đã gửi, cho test. / [EN] Recording sender for tests. */
export interface MemorySmsSender extends SmsSender {
  sent: { to: string; text: string }[];
}

/** [VI] Gửi SMS vào mảng trong bộ nhớ. / [EN] Sends SMS into an in-memory array. */
export function createMemorySmsSender(): MemorySmsSender {
  const sent: { to: string; text: string }[] = [];
  return {
    sent,
    send(to, text) {
      sent.push({ to, text });
      return Promise.resolve();
    },
  };
}

/**
 * [VI] Khi chưa có nhà cung cấp: mọi lần gửi đều lỗi. / [EN] Without a provider: every send fails.
 */
export const NO_SMS_PROVIDER: SmsSender = {
  send() {
    return Promise.reject(
      new Error("[kernel] chưa cấu hình nhà cung cấp SMS / no SMS provider configured"),
    );
  },
};
