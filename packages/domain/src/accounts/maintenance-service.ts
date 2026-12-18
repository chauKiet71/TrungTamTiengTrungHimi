/**
 * [VI] Việc dọn dẹp định kỳ của module tài khoản, do worker gọi hằng ngày (G1-15, ADR-0005): xóa phiên đăng nhập đã
 *      kết thúc quá 30 ngày. Phiên đang dùng không bao giờ bị xóa.
 * [EN] Scheduled housekeeping for the accounts module, called daily by the worker (G1-15, ADR-0005): deletes sign-in
 *      sessions that ended more than 30 days ago. Live sessions are never deleted.
 * @req 3A, 8.1
 * @see ADR-0005
 */
import * as repo from "./repo";
import type { AccountsDb } from "./repo";
import { ADMIN_IDLE_TIMEOUT_SECONDS, IDLE_TIMEOUT_SECONDS } from "./rules";

/** [VI] Giữ phiên đã kết thúc bao nhiêu ngày. / [EN] How many days ended sessions are kept. */
export const ENDED_SESSION_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * [VI] Xóa phiên kết thúc trước (bây giờ − 30 ngày). Phiên hết hạn vì nhàn rỗi kết thúc lúc "lần cuối dùng + thời gian
 *      chờ", nên mốc cho cột lastSeenAt lùi thêm thời gian chờ dài nhất. Trả về số phiên đã xóa.
 * [EN] Deletes sessions that ended before (now − 30 days). An idle session ends at "last use + idle timeout", so the
 *      lastSeenAt cutoff moves back by the longest idle timeout. Returns how many sessions were deleted.
 * @req 3A, 8.1
 */
export async function purgeEndedSessions(deps: {
  db: AccountsDb;
  now: () => Date;
}): Promise<number> {
  const cutoff = new Date(deps.now().getTime() - ENDED_SESSION_RETENTION_DAYS * DAY_MS);
  const longestIdleMs = Math.max(IDLE_TIMEOUT_SECONDS, ADMIN_IDLE_TIMEOUT_SECONDS) * 1000;
  return repo.deleteSessionsEndedBefore(
    deps.db,
    cutoff,
    new Date(cutoff.getTime() - longestIdleMs),
  );
}
