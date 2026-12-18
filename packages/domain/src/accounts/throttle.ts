/**
 * [VI] Bộ đếm sai mật khẩu (3A): sai 5 lần liên tiếp thì khóa tên đăng nhập 15 phút, kể cả khi lần sau nhập đúng.
 *      Đếm theo tên đăng nhập đã chuẩn hóa, có tồn tại hay không cũng đếm như nhau, để không dò được tên nào có thật.
 *      Mỗi lần thử phải "giữ chỗ" trước khi kiểm mật khẩu: gửi 50 yêu cầu cùng lúc thì chỉ 5 cái được kiểm, phần còn lại
 *      bị từ chối ngay (review bảo mật G1-07). Thêm giới hạn theo IP: 30 lần thử chưa thành công trong 15 phút, chặn
 *      một máy dò mật khẩu trên nhiều tài khoản hoặc khóa hàng loạt tài khoản người khác.
 *      Bản Redis dùng cho app (ADR-0002), mỗi thao tác là một script Lua nên không bị đua. Bản bộ nhớ dùng cho test.
 * [EN] Failed-password counter (3A): 5 consecutive failures lock the username for 15 minutes, even if the next attempt
 *      is correct. Counted per normalised username whether or not it exists, so it cannot reveal which usernames are real.
 *      Every attempt must "reserve a slot" before the password is checked: of 50 simultaneous requests only 5 get
 *      checked and the rest are refused at once (G1-07 security review). A per-IP limit of 30 unsuccessful attempts per
 *      15 minutes stops one machine from spraying passwords over many accounts or locking other people out en masse.
 *      The Redis version serves the apps (ADR-0002); each operation is one Lua script, so there are no races.
 *      The in-memory version is for tests.
 * @req 3A, 9
 * @see ADR-0002, ADR-0005
 */
import { LOCKOUT_SECONDS, MAX_FAILED_SIGN_INS, MAX_FAILED_SIGN_INS_PER_NETWORK } from "./rules";

/** [VI] Kết quả giữ chỗ cho một lần thử. / [EN] Outcome of reserving one attempt. */
export type Reservation =
  | { allowed: true; attempt: number }
  | { allowed: false; scope: "username" | "network"; retryAfterSeconds: number };

/** [VI] Trạng thái sau một lần sai. / [EN] State after a failed attempt. */
export type ThrottleState =
  { locked: false; failuresLeft: number } | { locked: true; retryAfterSeconds: number };

/** [VI] Cổng tới bộ đếm, để service không phụ thuộc Redis. / [EN] Port to the counter so the service does not depend on Redis. */
export interface LoginThrottle {
  /** [VI] Giữ chỗ trước khi kiểm mật khẩu. / [EN] Reserve a slot before checking the password. */
  reserve(username: string, ip?: string): Promise<Reservation>;
  /** [VI] Lần thử số `attempt` sai; đủ ngưỡng thì khóa. / [EN] Attempt number `attempt` failed; lock at the threshold. */
  recordFailure(username: string, attempt: number): Promise<ThrottleState>;
  /** [VI] Đăng nhập đúng: xóa bộ đếm tên, trả lại chỗ cho IP. / [EN] Success: clear the name counter, give the IP slot back. */
  succeeded(username: string, ip?: string): Promise<void>;
  /** [VI] Số giây khóa còn lại, null khi không bị khóa (G1-11). / [EN] Seconds left on the lock, null when unlocked (G1-11). */
  lockedFor(username: string): Promise<number | null>;
  /** [VI] Admin mở khóa sớm: xóa khóa và bộ đếm của tên (G1-11). / [EN] Admin early unlock: clears the name's lock and counter (G1-11). */
  clear(username: string): Promise<void>;
}

/** [VI] Phần tối thiểu của Redis client cần dùng. / [EN] The minimal slice of a Redis client this needs. */
export interface RedisEval {
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

// [VI] KEYS: fail, lock, ip. ARGV: tối đa theo tên, cửa sổ, tối đa theo IP, có IP ('1'/'0').
//      Trả {0, số lần} khi được phép, {1, giây} khi tên bị khóa, {2, giây} khi IP vượt giới hạn.
// [EN] KEYS: fail, lock, ip. ARGV: per-name max, window, per-IP max, has IP ('1'/'0').
//      Returns {0, attempt} when allowed, {1, seconds} when the name is locked, {2, seconds} when the IP is over its limit.
const RESERVE_SCRIPT = `
local ttl = redis.call('TTL', KEYS[2])
if ttl > 0 then return {1, ttl} end
if ARGV[4] == '1' then
  local n = redis.call('INCR', KEYS[3])
  if n == 1 then redis.call('EXPIRE', KEYS[3], ARGV[2]) end
  if n > tonumber(ARGV[3]) then
    redis.call('DECR', KEYS[3])
    return {2, math.max(redis.call('TTL', KEYS[3]), 1)}
  end
end
local attempt = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
if attempt > tonumber(ARGV[1]) then
  if ARGV[4] == '1' then redis.call('DECR', KEYS[3]) end
  return {1, tonumber(ARGV[2])}
end
return {0, attempt}
`;

// [VI] KEYS: fail, lock. ARGV: tối đa, cửa sổ, số lần thử. / [EN] KEYS: fail, lock. ARGV: max, window, attempt number.
const FAIL_SCRIPT = `
if tonumber(ARGV[3]) >= tonumber(ARGV[1]) then
  redis.call('SET', KEYS[2], '1', 'EX', ARGV[2])
  redis.call('DEL', KEYS[1])
  return {1, tonumber(ARGV[2])}
end
return {0, tonumber(ARGV[3])}
`;

// [VI] KEYS: fail, ip. ARGV: có IP. Chỉ giảm bộ đếm IP khi khóa còn tồn tại, để không để lại khóa không hạn.
// [EN] KEYS: fail, ip. ARGV: has IP. Only decrement the IP counter while it exists, so no TTL-less key is left behind.
const SUCCESS_SCRIPT = `
redis.call('DEL', KEYS[1])
if ARGV[1] == '1' and redis.call('EXISTS', KEYS[2]) == 1 then
  if redis.call('DECR', KEYS[2]) <= 0 then redis.call('DEL', KEYS[2]) end
end
return 0
`;

// [VI] KEYS: lock. Trả TTL (giây), -2 khi không có khóa. / [EN] KEYS: lock. Returns the TTL in seconds, -2 when absent.
const LOCK_TTL_SCRIPT = `return redis.call('TTL', KEYS[1])`;

// [VI] KEYS: fail, lock. / [EN] KEYS: fail, lock.
const CLEAR_SCRIPT = `redis.call('DEL', KEYS[1], KEYS[2]) return 0`;

/**
 * [VI] Đổi cặp số Lua trả về thành Reservation. / [EN] Turns the Lua number pair into a Reservation.
 */
function toReservation(reply: unknown): Reservation {
  const [flag, value] = pair(reply);
  if (flag === 0) return { allowed: true, attempt: value };
  return { allowed: false, scope: flag === 2 ? "network" : "username", retryAfterSeconds: value };
}

/**
 * [VI] Đổi cặp số Lua trả về thành ThrottleState. / [EN] Turns the Lua number pair into a ThrottleState.
 */
function toState(reply: unknown): ThrottleState {
  const [flag, value] = pair(reply);
  return flag === 1
    ? { locked: true, retryAfterSeconds: value }
    : { locked: false, failuresLeft: Math.max(0, MAX_FAILED_SIGN_INS - value) };
}

/**
 * [VI] Kiểm dạng trả về của script. / [EN] Validates a script reply shape.
 */
function pair(reply: unknown): [number, number] {
  if (!Array.isArray(reply) || reply.length !== 2) {
    throw new Error("[accounts] redis throttle trả về sai dạng / unexpected throttle reply");
  }
  return [Number(reply[0]), Number(reply[1])];
}

/**
 * [VI] Bộ đếm trên Redis, khóa dạng `auth:fail:<tên>`, `auth:lock:<tên>`, `auth:ip:<ip>`.
 * [EN] Redis-backed counter using keys `auth:fail:<name>`, `auth:lock:<name>` and `auth:ip:<ip>`.
 * @req 3A, 9
 */
export function createRedisLoginThrottle(redis: RedisEval, prefix = "auth"): LoginThrottle {
  const fail = (username: string) => `${prefix}:fail:${username}`;
  const lock = (username: string) => `${prefix}:lock:${username}`;
  const net = (ip?: string) => `${prefix}:ip:${ip ?? "-"}`;
  const window = String(LOCKOUT_SECONDS);
  return {
    async reserve(username, ip) {
      return toReservation(
        await redis.eval(RESERVE_SCRIPT, {
          keys: [fail(username), lock(username), net(ip)],
          arguments: [
            String(MAX_FAILED_SIGN_INS),
            window,
            String(MAX_FAILED_SIGN_INS_PER_NETWORK),
            ip ? "1" : "0",
          ],
        }),
      );
    },
    async recordFailure(username, attempt) {
      return toState(
        await redis.eval(FAIL_SCRIPT, {
          keys: [fail(username), lock(username)],
          arguments: [String(MAX_FAILED_SIGN_INS), window, String(attempt)],
        }),
      );
    },
    async succeeded(username, ip) {
      await redis.eval(SUCCESS_SCRIPT, {
        keys: [fail(username), net(ip)],
        arguments: [ip ? "1" : "0"],
      });
    },
    async lockedFor(username) {
      const ttl = Number(
        await redis.eval(LOCK_TTL_SCRIPT, { keys: [lock(username)], arguments: [] }),
      );
      return ttl > 0 ? ttl : null;
    },
    async clear(username) {
      await redis.eval(CLEAR_SCRIPT, { keys: [fail(username), lock(username)], arguments: [] });
    },
  };
}

/**
 * [VI] Bộ đếm trong bộ nhớ cho test, cùng luật với bản Redis. Không dùng khi chạy thật (mỗi tiến trình một bản).
 * [EN] In-memory counter for tests with the same rules as the Redis one. Not for production (one copy per process).
 * @req 3A, 9
 */
export function createMemoryLoginThrottle(now: () => Date): LoginThrottle {
  const counters = new Map<string, { count: number; until: number }>();
  const locks = new Map<string, number>();
  const windowMs = LOCKOUT_SECONDS * 1000;

  const secondsUntil = (until: number) => Math.ceil((until - now().getTime()) / 1000);
  const live = (key: string) => {
    const entry = counters.get(key);
    if (entry && entry.until > now().getTime()) return entry;
    counters.delete(key);
    return undefined;
  };

  return {
    reserve(username, ip) {
      const lockLeft = secondsUntil(locks.get(username) ?? 0);
      if (lockLeft > 0) {
        return Promise.resolve({ allowed: false, scope: "username", retryAfterSeconds: lockLeft });
      }
      const ipKey = `ip:${ip ?? ""}`;
      if (ip) {
        const entry = live(ipKey) ?? { count: 0, until: now().getTime() + windowMs };
        if (entry.count + 1 > MAX_FAILED_SIGN_INS_PER_NETWORK) {
          return Promise.resolve({
            allowed: false,
            scope: "network",
            retryAfterSeconds: Math.max(1, secondsUntil(entry.until)),
          });
        }
        counters.set(ipKey, { ...entry, count: entry.count + 1 });
      }
      const userKey = `fail:${username}`;
      const attempt = (live(userKey)?.count ?? 0) + 1;
      counters.set(userKey, { count: attempt, until: now().getTime() + windowMs });
      if (attempt > MAX_FAILED_SIGN_INS) {
        if (ip) {
          const entry = live(ipKey);
          if (entry) counters.set(ipKey, { ...entry, count: entry.count - 1 });
        }
        return Promise.resolve({
          allowed: false,
          scope: "username",
          retryAfterSeconds: LOCKOUT_SECONDS,
        });
      }
      return Promise.resolve({ allowed: true, attempt });
    },
    recordFailure(username, attempt) {
      if (attempt >= MAX_FAILED_SIGN_INS) {
        counters.delete(`fail:${username}`);
        locks.set(username, now().getTime() + windowMs);
        return Promise.resolve({ locked: true, retryAfterSeconds: LOCKOUT_SECONDS });
      }
      return Promise.resolve({ locked: false, failuresLeft: MAX_FAILED_SIGN_INS - attempt });
    },
    succeeded(username, ip) {
      counters.delete(`fail:${username}`);
      if (ip) {
        const entry = live(`ip:${ip}`);
        if (entry) counters.set(`ip:${ip}`, { ...entry, count: Math.max(0, entry.count - 1) });
      }
      return Promise.resolve();
    },
    lockedFor(username) {
      const left = secondsUntil(locks.get(username) ?? 0);
      return Promise.resolve(left > 0 ? left : null);
    },
    clear(username) {
      locks.delete(username);
      counters.delete(`fail:${username}`);
      return Promise.resolve();
    },
  };
}
