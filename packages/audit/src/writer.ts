/**
 * [VI] Ghi một dòng audit log, trong cùng transaction với việc được ghi lại. Gói chỉ có hàm thêm:
 *      không có hàm sửa, xóa, và DB cũng chặn ở tầng quyền + trigger (G1-05).
 * [EN] Records one audit log entry, inside the same transaction as the action it describes. The package only
 *      appends: there is no update or delete function, and the DB blocks both via grants and a trigger (G1-05).
 * @req 3M
 */
import type { ModuleDb } from "@ttt/db";
import { validateAuditEntry, type AuditEntry } from "./entry";

/** [VI] Phần DB mà audit được dùng: chỉ bảng AuditLog. / [EN] The DB slice audit may use: the AuditLog table only. */
export type AuditDb = ModuleDb<"audit">;

/** [VI] Kết quả ghi. / [EN] Write result. */
export interface RecordedAudit {
  id: string;
  occurredAt: Date;
}

/**
 * [VI] Kiểm tra rồi ghi. Truyền transaction client của nghiệp vụ để log và thay đổi cùng thành công hoặc cùng hủy.
 * [EN] Validates then writes. Pass the business transaction client so the log and the change commit or roll back together.
 */
export async function recordAudit(db: AuditDb, entry: AuditEntry): Promise<RecordedAudit> {
  validateAuditEntry(entry);
  const { actor } = entry;
  const metadata =
    actor.kind === "system" ? { ...entry.metadata, job: actor.job } : (entry.metadata ?? undefined);
  const row = await db.auditLog.create({
    data: {
      actorKind: actor.kind,
      actorId: actor.kind === "user" ? actor.userId : null,
      actorRole: actor.kind === "user" ? actor.role : null,
      action: entry.action,
      resourceType: entry.resource.type,
      resourceId: entry.resource.id ?? null,
      branchId: entry.branchId ?? null,
      ip: entry.ip ?? null,
      correlationId: entry.correlationId ?? null,
      ...(metadata === undefined ? {} : { metadata }),
    },
    select: { id: true, occurredAt: true },
  });
  return row;
}
