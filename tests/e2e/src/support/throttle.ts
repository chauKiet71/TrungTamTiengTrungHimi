/**
 * [VI] Xóa bộ đếm "đăng nhập sai từ cùng mạng" (tối đa 30 lần, G1-07) cho địa chỉ máy mình trước khi chạy test. Mọi
 *      test đều chạy từ 127.0.0.1, và test cố ý nhập sai vài lần, nên chạy lại nhiều lần liền sẽ chạm giới hạn và bị
 *      chặn đúng như thiết kế. Chỉ xóa khóa của địa chỉ loopback, chỉ khi Redis ở máy; luật chặn của app không đổi.
 * [EN] Clears the "failed sign-ins from one network" counter (30 max, G1-07) for the local address before the tests.
 *      Every test runs from 127.0.0.1 and some type wrong passwords on purpose, so several runs in a row would hit the
 *      limit and get blocked, exactly as designed. Only loopback keys are removed, only on a local Redis; the app's
 *      blocking rule is unchanged.
 * @req 3A, 13
 * @see implementation-plan G1-14
 */
import { createClient } from "redis";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

// [VI] "-" là khóa khi không biết IP (máy chủ dev không có proxy). / [EN] "-" is the key when the IP is unknown (no proxy in dev).
const LOOPBACK_KEYS = ["-", "127.0.0.1", "::1", "::ffff:127.0.0.1"].map((ip) => `auth:ip:${ip}`);

/**
 * [VI] Xóa bộ đếm theo mạng của địa chỉ loopback. / [EN] Clears the per-network counters of loopback addresses.
 * @req 3A, 13
 */
export async function resetLoopbackSignInThrottle(): Promise<void> {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("[e2e] thiếu REDIS_URL / missing REDIS_URL");
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host) && process.env.E2E_ALLOW_REMOTE_DB !== "1") {
    throw new Error(`[e2e] Redis không ở máy (${host}) / Redis is not local`);
  }
  const redis = createClient({ url });
  await redis.connect();
  try {
    await redis.del(LOOPBACK_KEYS);
  } finally {
    redis.destroy();
  }
}
