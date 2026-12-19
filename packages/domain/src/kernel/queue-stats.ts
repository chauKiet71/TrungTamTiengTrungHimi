/**
 * [VI] Số liệu hàng đợi sự kiện (outbox, ADR-0003) cho ô "Tình trạng hệ thống": bao nhiêu sự kiện chưa được gửi đi
 *      và bao nhiêu dead-letter chưa xử lý.
 *      Dispatcher của worker (G2-04) gửi sự kiện trong vài giây; số này tăng dần nghĩa là worker đang dừng hoặc lỗi.
 * [EN] Event queue (outbox, ADR-0003) figures for the system health tile: how many events are not dispatched yet
 *      and how many dead-letters are unresolved.
 *      The worker dispatcher (G2-04) sends events within seconds; a growing number means the worker is down or failing.
 * @req 9.1
 * @see ADR-0003
 */
import type { DbClient } from "@ttt/db";

/**
 * [VI] Đếm sự kiện outbox chưa gửi. / [EN] Counts outbox events not yet dispatched.
 * @req 9.1
 */
export async function countPendingEvents(db: DbClient): Promise<number> {
  return db.outbox.count({ where: { dispatchedAt: null } });
}

/** [VI] Số liệu dead-letter chưa xử lý. / [EN] Unresolved dead-letter figures. */
export interface DeadLetterStats {
  unresolved: number;
  /** [VI] Lần lỗi đầu tiên của dead-letter cũ nhất chưa xử lý. / [EN] First failure of the oldest unresolved one. */
  oldestFailedAt: Date | null;
}

/**
 * [VI] Đếm dead-letter chưa xử lý và lấy cái cũ nhất (G2-04): ô "Tình trạng hệ thống" vàng khi có, đỏ khi tồn quá
 *      24 giờ (ADR-0003 mục 5).
 * [EN] Counts unresolved dead-letters and finds the oldest (G2-04): the system health tile turns amber when any
 *      exist and red when one is older than 24 hours (ADR-0003 section 5).
 * @req 9.1
 */
export async function deadLetterStats(db: DbClient): Promise<DeadLetterStats> {
  const [unresolved, oldest] = await Promise.all([
    db.deadLetter.count({ where: { resolvedAt: null } }),
    db.deadLetter.aggregate({ where: { resolvedAt: null }, _min: { firstFailedAt: true } }),
  ]);
  return { unresolved, oldestFailedAt: oldest._min.firstFailedAt };
}
