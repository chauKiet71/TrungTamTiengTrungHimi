/**
 * [VI] Hình dạng một dòng audit log và kiểm tra trước khi ghi: tên hành động, loại đối tượng, người làm,
 *      metadata nhỏ gọn và không chứa bí mật (mật khẩu, token, OTP).
 * [EN] Shape of one audit log entry and its pre-write checks: action name, resource type, actor,
 *      and small metadata free of secrets (passwords, tokens, OTPs).
 * @req 3M, 9
 */
import type { Role } from "@ttt/db";

/** [VI] Người dùng thật đã đăng nhập. / [EN] A signed-in user. */
export interface UserActor {
  kind: "user";
  userId: string;
  role: Role;
}

/** [VI] Tác vụ hệ thống, ví dụ `worker.retention`. / [EN] A system job, e.g. `worker.retention`. */
export interface SystemActor {
  kind: "system";
  job: string;
}

export type AuditActor = UserActor | SystemActor;

/** [VI] Giá trị JSON cho metadata. / [EN] JSON value for metadata. */
export type AuditJson =
  string | number | boolean | null | readonly AuditJson[] | { readonly [key: string]: AuditJson };

/** [VI] Một sự việc cần ghi. / [EN] One fact to record. */
export interface AuditEntry {
  actor: AuditActor;
  /** [VI] `<đối tượng>.<việc>` viết camelCase, ví dụ `student.contactViewed`. / [EN] `<resource>.<verb>` in camelCase. */
  action: string;
  resource: { type: string; id?: string };
  branchId?: string;
  ip?: string;
  correlationId?: string;
  metadata?: Readonly<Record<string, AuditJson>>;
}

/** [VI] Kích thước metadata tối đa (byte, dạng JSON). / [EN] Maximum metadata size (bytes, as JSON). */
export const MAX_AUDIT_METADATA_BYTES = 4096;

const ACTION_RE = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*){1,3}$/;
const RESOURCE_TYPE_RE = /^[A-Z][A-Za-z0-9]{1,63}$/;
const JOB_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-zA-Z0-9-]*)+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET_KEY_RE = /pass(word)?|secret|token|otp|totp|api[-_]?key|private[-_]?key|cookie/i;

/** [VI] Dòng audit sai dạng. / [EN] A malformed audit entry. */
export class AuditEntryError extends Error {
  override name = "AuditEntryError";
}

/**
 * [VI] Tìm khóa metadata có tên giống bí mật, ở mọi tầng lồng nhau. Trả về đường dẫn khóa đầu tiên gặp.
 * [EN] Finds a metadata key that looks like a secret, at any depth. Returns the first offending key path.
 */
export function findSecretKey(value: AuditJson, path = ""): string | undefined {
  if (value === null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    for (const [i, item] of (value as readonly AuditJson[]).entries()) {
      const hit = findSecretKey(item, `${path}[${String(i)}]`);
      if (hit !== undefined) return hit;
    }
    return undefined;
  }
  for (const [key, item] of Object.entries(value as { readonly [key: string]: AuditJson })) {
    const keyPath = path === "" ? key : `${path}.${key}`;
    if (SECRET_KEY_RE.test(key)) return keyPath;
    const hit = findSecretKey(item, keyPath);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/**
 * [VI] Kiểm tra một dòng audit. Ném AuditEntryError với lý do song ngữ khi sai.
 * [EN] Validates an audit entry. Throws AuditEntryError with a bilingual reason when invalid.
 */
export function validateAuditEntry(entry: AuditEntry): void {
  const fail = (vi: string, en: string): never => {
    throw new AuditEntryError(`[audit] ${vi} / ${en}`);
  };
  if (!ACTION_RE.test(entry.action)) {
    fail(`action sai dạng: "${entry.action}"`, "action must look like resource.verb");
  }
  if (!RESOURCE_TYPE_RE.test(entry.resource.type)) {
    fail(`resource.type sai dạng: "${entry.resource.type}"`, "resource.type must be PascalCase");
  }
  if (entry.actor.kind === "user" && !UUID_RE.test(entry.actor.userId)) {
    fail("userId không phải UUID", "userId must be a UUID");
  }
  if (entry.actor.kind === "system" && !JOB_RE.test(entry.actor.job)) {
    fail(`tên job sai dạng: "${entry.actor.job}"`, "system job must look like worker.name");
  }
  if (entry.branchId !== undefined && !UUID_RE.test(entry.branchId)) {
    fail("branchId không phải UUID", "branchId must be a UUID");
  }
  if (entry.metadata !== undefined) {
    const secret = findSecretKey(entry.metadata);
    if (secret !== undefined) {
      fail(`metadata có khóa giống bí mật: ${secret}`, "metadata must not carry secrets");
    }
    const size = new TextEncoder().encode(JSON.stringify(entry.metadata)).length;
    if (size > MAX_AUDIT_METADATA_BYTES) {
      fail(`metadata quá lớn (${String(size)} byte)`, "metadata exceeds 4096 bytes");
    }
  }
}
