/**
 * [VI] Quyết định khi nào một tác vụ đến hạn chạy. Hàm thuần nên test được mọi mốc giờ.
 *      - Tác vụ theo chu kỳ: chạy ngay khi worker khởi động, sau đó cứ đủ N phút kể từ lần bắt đầu trước thì chạy lại.
 *      - Tác vụ hằng ngày: chạy khi đã qua giờ hẹn (giờ Việt Nam) mà từ giờ hẹn tới nay chưa có lần nào thành công. Vì
 *        thế worker khởi động lại lúc 9:00 vẫn chạy bù tác vụ 3:00 bị lỡ. Lần trước lỗi thì đợi 15 phút rồi thử lại.
 *      Việt Nam không đổi giờ mùa hè, nên giờ Việt Nam luôn là UTC+7.
 * [EN] Decides when a job is due. Pure, so every clock edge is testable.
 *      - Interval jobs: run as soon as the worker starts, then again once N minutes have passed since the last start.
 *      - Daily jobs: run once the slot (Vietnam time) has passed and nothing succeeded since that slot. A worker
 *        restarted at 9:00 therefore still catches up on a missed 3:00 job. After a failure, wait 15 minutes to retry.
 *      Vietnam has no daylight saving time, so Vietnam time is always UTC+7.
 * @req 9.1
 */
import type { JobSchedule } from "@ttt/domain/ops";

const MINUTE = 60_000;
const VN_OFFSET_MS = 7 * 60 * MINUTE;
/** [VI] Thử lại tác vụ hằng ngày bị lỗi sau bao nhiêu phút. / [EN] Minutes before retrying a failed daily job. */
export const DAILY_RETRY_MINUTES = 15;

/**
 * [VI] Mốc giờ hẹn gần nhất (≤ now) của tác vụ hằng ngày, theo giờ Việt Nam.
 * [EN] The latest daily slot (≤ now) in Vietnam time.
 * @req 9.1
 */
export function latestDailySlot(at: string, now: Date): Date {
  const [hour = 0, minute = 0] = at.split(":").map(Number);
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS);
  const slotVn = Date.UTC(
    vnNow.getUTCFullYear(),
    vnNow.getUTCMonth(),
    vnNow.getUTCDate(),
    hour,
    minute,
  );
  const slot = slotVn - VN_OFFSET_MS;
  return new Date(slot <= now.getTime() ? slot : slot - 24 * 60 * MINUTE);
}

/** [VI] Trạng thái một tác vụ mà worker biết. / [EN] What the worker knows about one job. */
export interface JobState {
  /** [VI] Lần bắt đầu gần nhất trong tiến trình này. / [EN] Latest start within this process. */
  lastStartedAt: Date | null;
  /** [VI] Lần thành công gần nhất (đọc từ DB lúc khởi động). / [EN] Latest success (read from the DB at start-up). */
  lastSuccessAt: Date | null;
}

/**
 * [VI] Tác vụ đã đến hạn chưa. / [EN] Whether the job is due now.
 * @req 9.1
 */
export function isDue(schedule: JobSchedule, state: JobState, now: Date): boolean {
  if (schedule.kind === "interval") {
    return (
      state.lastStartedAt === null ||
      now.getTime() - state.lastStartedAt.getTime() >= schedule.minutes * MINUTE
    );
  }
  const slot = latestDailySlot(schedule.at, now);
  if (state.lastSuccessAt !== null && state.lastSuccessAt >= slot) return false;
  return (
    state.lastStartedAt === null ||
    now.getTime() - state.lastStartedAt.getTime() >= DAILY_RETRY_MINUTES * MINUTE
  );
}
