/**
 * [VI] Mã SMS đồng ý của phụ huynh, lưu trong Redis (3A, G1-10). Chỉ lưu hash của mã, sống 10 phút. Gửi lại sau 60
 *      giây, tối đa 5 tin/ngày cho một phụ huynh (chống tốn tiền SMS và làm phiền). Sai 5 lần thì mã hết hiệu lực.
 *      Mỗi thao tác là một script Lua nên hai yêu cầu cùng lúc không đua được.
 * [EN] Parental consent SMS codes, kept in Redis (3A, G1-10). Only the code's hash is stored, for 10 minutes. Resend after
 *      60 seconds, at most 5 messages a day per guardian (limits SMS cost and nuisance). Five wrong tries void the code.
 *      Each operation is one Lua script, so simultaneous requests cannot race.
 * @req 3A, 9
 */
import { createHash, randomInt } from "node:crypto";
import {
  CONSENT_CODE_ATTEMPTS,
  CONSENT_CODE_SECONDS,
  CONSENT_CODES_PER_DAY,
  CONSENT_RESEND_SECONDS,
} from "./rules";

/** [VI] Phần Redis cần dùng. / [EN] The slice of Redis this needs. */
export interface OtpRedis {
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
  del(keys: string[]): Promise<unknown>;
}

/** [VI] Kết quả tạo mã. / [EN] Code issue outcome. */
export type IssueResult =
  | { ok: true; code: string }
  | { ok: false; reason: "resend_too_soon" | "daily_limit"; retryAfterSeconds: number };

/** [VI] Kết quả kiểm mã. / [EN] Code check outcome. */
export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "no_code" | "too_many_wrong" }
  | { ok: false; reason: "wrong_code"; attemptsLeft: number };

/** [VI] Cổng lưu mã. / [EN] Code store port. */
export interface ConsentOtpStore {
  issue(studentId: string, guardianId: string): Promise<IssueResult>;
  verify(studentId: string, guardianId: string, code: string): Promise<VerifyResult>;
  /** [VI] Hủy mã (gửi SMS thất bại). / [EN] Cancels a code (SMS send failed). */
  cancel(studentId: string, guardianId: string): Promise<void>;
}

// [VI] KEYS: chờ gửi lại, đếm theo ngày, mã. ARGV: hash, sống, chờ, tối đa/ngày.
// [EN] KEYS: resend wait, daily count, code. ARGV: hash, ttl, wait, daily max.
const ISSUE_SCRIPT = `
local wait = redis.call('TTL', KEYS[1])
if wait > 0 then return {1, wait} end
local n = redis.call('INCR', KEYS[2])
if n == 1 then redis.call('EXPIRE', KEYS[2], 86400) end
if n > tonumber(ARGV[4]) then
  redis.call('DECR', KEYS[2])
  return {2, math.max(redis.call('TTL', KEYS[2]), 1)}
end
redis.call('DEL', KEYS[3])
redis.call('HSET', KEYS[3], 'h', ARGV[1], 'n', 0)
redis.call('EXPIRE', KEYS[3], ARGV[2])
redis.call('SET', KEYS[1], '1', 'EX', ARGV[3])
return {0, 0}
`;

// [VI] KEYS: mã. ARGV: hash nhập vào, số lần tối đa. / [EN] KEYS: code. ARGV: entered hash, max attempts.
const VERIFY_SCRIPT = `
local h = redis.call('HGET', KEYS[1], 'h')
if not h then return {1, 0} end
if h == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return {0, 0}
end
local n = redis.call('HINCRBY', KEYS[1], 'n', 1)
if n >= tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
  return {2, 0}
end
return {3, tonumber(ARGV[2]) - n}
`;

const codeKey = (studentId: string, guardianId: string) => `consent:otp:${studentId}:${guardianId}`;
const hashCode = (studentId: string, guardianId: string, code: string) =>
  createHash("sha256").update(`${studentId}:${guardianId}:${code}`).digest("hex");
// [VI] Redis trả số nguyên Lua dạng number; vẫn ép kiểu phòng client trả chuỗi.
// [EN] Redis returns Lua integers as numbers; still coerce in case a client returns strings.
const pair = (raw: unknown): [number, number] => {
  const [kind, value] = raw as [unknown, unknown];
  return [Number(kind), Number(value)];
};

/**
 * [VI] Kho mã trên Redis. / [EN] Redis-backed code store.
 * @req 3A, 9
 */
export function createRedisConsentOtpStore(redis: OtpRedis): ConsentOtpStore {
  return {
    async issue(studentId, guardianId) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const [kind, value] = pair(
        await redis.eval(ISSUE_SCRIPT, {
          keys: [
            `consent:otp:wait:${guardianId}`,
            `consent:otp:day:${guardianId}`,
            codeKey(studentId, guardianId),
          ],
          arguments: [
            hashCode(studentId, guardianId, code),
            String(CONSENT_CODE_SECONDS),
            String(CONSENT_RESEND_SECONDS),
            String(CONSENT_CODES_PER_DAY),
          ],
        }),
      );
      if (kind === 1) return { ok: false, reason: "resend_too_soon", retryAfterSeconds: value };
      if (kind === 2) return { ok: false, reason: "daily_limit", retryAfterSeconds: value };
      return { ok: true, code };
    },
    async verify(studentId, guardianId, code) {
      const [kind, value] = pair(
        await redis.eval(VERIFY_SCRIPT, {
          keys: [codeKey(studentId, guardianId)],
          arguments: [hashCode(studentId, guardianId, code), String(CONSENT_CODE_ATTEMPTS)],
        }),
      );
      if (kind === 0) return { ok: true };
      if (kind === 1) return { ok: false, reason: "no_code" };
      if (kind === 2) return { ok: false, reason: "too_many_wrong" };
      return { ok: false, reason: "wrong_code", attemptsLeft: value };
    },
    async cancel(studentId, guardianId) {
      await redis.del([codeKey(studentId, guardianId), `consent:otp:wait:${guardianId}`]);
    },
  };
}
