/**
 * [VI] Số liệu hàng đợi sự kiện (outbox, ADR-0003) cho ô "Tình trạng hệ thống": bao nhiêu sự kiện chưa được gửi đi.
 *      Dispatcher thật có ở G2-04; trước đó con số này luôn bằng số sự kiện đã ghi mà chưa gửi.
 * [EN] Event queue (outbox, ADR-0003) figures for the system health tile: how many events are not dispatched yet.
 *      The real dispatcher arrives in G2-04; until then this equals the events written but not yet dispatched.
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
