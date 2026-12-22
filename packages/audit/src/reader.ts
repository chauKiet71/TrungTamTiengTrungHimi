/**
 * [VI] Đọc audit log (chỉ đọc, 3M, G6-03) cho trang "Nhật ký hệ thống" của Chủ TT: lọc theo khoảng thời gian (để chỉ
 *      quét các partition cần thiết), tiền tố hành động và người làm; mới nhất trước, có phân trang. Gói vẫn không có
 *      hàm sửa hay xóa. Quyền xem (`auditLog.view`) do module gọi kiểm.
 * [EN] Reads the audit log (read-only, 3M, G6-03) for the owner's "System log" page: filters by time window (so only
 *      the needed partitions are scanned), action prefix and actor; newest first, paginated. The package still has no
 *      update or delete function. The caller checks the `auditLog.view` permission.
 * @req 3M, 7
 */
import type { AuditDb } from "./writer";

/** [VI] Một dòng audit log để hiển thị. / [EN] One audit log row for display. */
export interface AuditRow {
  id: string;
  occurredAt: Date;
  actorKind: "user" | "system";
  actorId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  /** [VI] Metadata đã kiểm lúc ghi (không bí mật, không văn bản tự do). / [EN] Metadata validated at write time. */
  metadata: unknown;
}

/** [VI] Bộ lọc đọc audit log. / [EN] Audit log read filter. */
export interface AuditQuery {
  /** [VI] Từ lúc nào (bao gồm). / [EN] From (inclusive). */
  since: Date;
  /** [VI] Tới lúc nào (không bao gồm). / [EN] Until (exclusive). */
  until: Date;
  /** [VI] Tiền tố hành động, ví dụ "payroll." hoặc "chat.read". / [EN] Action prefix, e.g. "payroll.". */
  actionPrefix?: string;
  actorId?: string;
  skip: number;
  take: number;
}

/**
 * [VI] Đọc một trang audit log và tổng số dòng khớp bộ lọc. / [EN] Reads one page of the audit log and the match count.
 * @req 3M
 */
export async function listAuditEntries(
  db: AuditDb,
  query: AuditQuery,
): Promise<{ rows: AuditRow[]; total: number }> {
  const where = {
    occurredAt: { gte: query.since, lt: query.until },
    ...(query.actionPrefix ? { action: { startsWith: query.actionPrefix } } : {}),
    ...(query.actorId ? { actorId: query.actorId } : {}),
  };
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      skip: query.skip,
      take: query.take,
      select: {
        id: true,
        occurredAt: true,
        actorKind: true,
        actorId: true,
        actorRole: true,
        action: true,
        resourceType: true,
        resourceId: true,
        metadata: true,
      },
    }),
    db.auditLog.count({ where }),
  ]);
  return { rows, total };
}
