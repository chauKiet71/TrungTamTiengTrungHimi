/**
 * [VI] Bộ đếm giới hạn số request theo cửa sổ cố định (I.5 "có giới hạn số request", G2-16). Bản Redis dùng cho app:
 *      một script Lua INCR + EXPIRE nên không bị đua giữa các tiến trình. Bản bộ nhớ dùng cho test.
 * [EN] Fixed-window request limiter (I.5 "rate limited", G2-16). The Redis version serves apps: one Lua INCR + EXPIRE
 *      script, so processes never race. The in-memory version is for tests.
 * @req I.5, 9
 */

/** [VI] Cổng tới bộ đếm. / [EN] Port to the counter. */
export interface RateLimiter {
  /** [VI] Tính thêm một lần cho `key`; false khi đã vượt giới hạn. / [EN] Counts one hit; false once over the limit. */
  hit(key: string): Promise<boolean>;
}

/** [VI] Phần tối thiểu của Redis client cần dùng. / [EN] The minimal slice of a Redis client this needs. */
export interface RedisEvalClient {
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

const HIT_SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return n
`;

/**
 * [VI] Bộ đếm Redis: tối đa `limit` lần trong mỗi `windowSeconds` giây cho một khóa.
 * [EN] Redis limiter: at most `limit` hits per `windowSeconds` for one key.
 * @req I.5, 9
 */
export function createRedisRateLimiter(
  redis: RedisEvalClient,
  options: { prefix: string; limit: number; windowSeconds: number },
): RateLimiter {
  return {
    async hit(key) {
      const count = await redis.eval(HIT_SCRIPT, {
        keys: [`rl:${options.prefix}:${key}`],
        arguments: [String(options.windowSeconds)],
      });
      return Number(count) <= options.limit;
    },
  };
}

/**
 * [VI] Bộ đếm trong bộ nhớ cho test; `now` để test tua thời gian.
 * [EN] In-memory limiter for tests; `now` lets tests move time.
 * @req I.5
 */
export function createMemoryRateLimiter(
  options: { limit: number; windowSeconds: number },
  now: () => number = Date.now,
): RateLimiter {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    hit(key) {
      const at = now();
      const current = windows.get(key);
      const window =
        current && current.resetAt > at
          ? current
          : { count: 0, resetAt: at + options.windowSeconds * 1000 };
      window.count += 1;
      windows.set(key, window);
      return Promise.resolve(window.count <= options.limit);
    },
  };
}
