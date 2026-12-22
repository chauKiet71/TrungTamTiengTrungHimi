/**
 * [VI] Luật thuần của việc admin gửi thông báo (3K, G6-05): ba phạm vi (toàn trung tâm, một lớp, một người), kiểm tiêu
 *      đề và nội dung (không rỗng, không quá dài; dài quá thì báo lỗi chứ không tự cắt), kiểm đích khớp phạm vi.
 * [EN] Pure rules for admin broadcasts (3K, G6-05): three scopes (whole centre, one class, one person), title and body
 *      checks (not blank, not too long; over-long text is an error, never silently cut), target matching the scope.
 * @req 3K
 */
import { NOTIFICATION_LIMITS } from "./rules";

/** [VI] Các phạm vi gửi (khớp enum trong DB). / [EN] Broadcast scopes (match the DB enum). */
export const BROADCAST_SCOPES = ["CENTER", "CLASS", "PERSON"] as const;
export type BroadcastScopeId = (typeof BROADCAST_SCOPES)[number];

/** [VI] Giới hạn của việc gửi. / [EN] Broadcast limits. */
export const BROADCAST_LIMITS = {
  title: NOTIFICATION_LIMITS.title,
  body: NOTIFICATION_LIMITS.body,
  /** [VI] Số lần gửi mỗi trang lịch sử. / [EN] Broadcasts per history page. */
  page: 20,
  /** [VI] Số người tối đa khi tìm người nhận. / [EN] Most people in a recipient search. */
  people: 8,
} as const;

/** [VI] Dữ liệu thô từ form. / [EN] Raw form data. */
export interface BroadcastInput {
  id: string;
  scope: string;
  classId?: string | undefined;
  userId?: string | undefined;
  title: string;
  body: string;
}

/** [VI] Yêu cầu gửi đã kiểm. / [EN] A validated broadcast. */
export interface BroadcastDraft {
  id: string;
  scope: BroadcastScopeId;
  classId: string | null;
  targetUserId: string | null;
  title: string;
  body: string;
}

/** [VI] Lỗi theo từng ô. / [EN] Per-field errors. */
export interface BroadcastErrors {
  scope?: "invalid";
  classId?: "missing";
  userId?: "missing";
  title?: "missing" | "too_long";
  body?: "missing" | "too_long";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** [VI] Gọn khoảng trắng như lúc lưu thông báo. / [EN] Collapses whitespace the way notifications are stored. */
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** [VI] Kiểm một đoạn chữ. / [EN] Checks one text field. */
function textIssue(text: string, max: number): "missing" | "too_long" | undefined {
  if (text.length === 0) return "missing";
  return text.length > max ? "too_long" : undefined;
}

/**
 * [VI] Kiểm form gửi thông báo. Đích thừa (ví dụ còn mã lớp khi đã đổi sang toàn trung tâm) thì bỏ, để không bao giờ gửi
 *      nhầm phạm vi. Mã lần gửi sai dạng cũng là lỗi vì mã này chống gửi trùng.
 * [EN] Validates the broadcast form. A leftover target (e.g. a class id after switching to the whole centre) is
 *      dropped so the scope is never wrong. A malformed broadcast id is an error too, since it stops double sends.
 * @req 3K
 */
export function parseBroadcast(
  input: BroadcastInput,
): { ok: true; draft: BroadcastDraft } | { ok: false; errors: BroadcastErrors } {
  const errors: BroadcastErrors = {};
  const scope = BROADCAST_SCOPES.find((item) => item === input.scope);
  if (!scope || !UUID_RE.test(input.id)) errors.scope = "invalid";
  const classId = scope === "CLASS" ? (input.classId ?? "") : null;
  if (classId !== null && !UUID_RE.test(classId)) errors.classId = "missing";
  const targetUserId = scope === "PERSON" ? (input.userId ?? "") : null;
  if (targetUserId !== null && !UUID_RE.test(targetUserId)) errors.userId = "missing";
  const title = tidy(input.title);
  const body = tidy(input.body);
  const titleIssue = textIssue(title, BROADCAST_LIMITS.title);
  if (titleIssue) errors.title = titleIssue;
  const bodyIssue = textIssue(body, BROADCAST_LIMITS.body);
  if (bodyIssue) errors.body = bodyIssue;
  if (!scope || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, draft: { id: input.id, scope, classId, targetUserId, title, body } };
}
