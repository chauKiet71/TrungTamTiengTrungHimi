/**
 * [VI] Ghi audit log, chỉ thêm, không sửa, không xóa. Dọn sau 12 tháng bằng cách bỏ nguyên partition theo ngày.
 * [EN] Audit log writer: insert-only, never update or delete. Purged after 12 months by dropping whole daily partitions.
 * @req 3M, 8.1
 */
export {
  AuditEntryError,
  MAX_AUDIT_METADATA_BYTES,
  findSecretKey,
  validateAuditEntry,
  type AuditActor,
  type AuditEntry,
  type AuditJson,
  type SystemActor,
  type UserActor,
} from "./entry";
export { recordAudit, type AuditDb, type RecordedAudit } from "./writer";
export { listAuditEntries, type AuditQuery, type AuditRow } from "./reader";
export {
  DEFAULT_PARTITION_DAYS_AHEAD,
  ensureAuditPartitions,
  getAuditPartitionCoverage,
  purgeExpiredAuditPartitions,
  type AuditPartitionCoverage,
} from "./partitions";
