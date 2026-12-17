/**
 * [VI] Hàm kiểm quyền `can(actor, action, context)` và bản ném lỗi `authorize`. Duyệt từng vai trò của actor,
 *      cho phép nếu một vai trò bất kỳ đạt. Khi mọi vai trò đều trượt, trả lý do có ích nhất cho giao diện:
 *      cần 2FA > điều kiện chưa đạt > khác cơ sở > không có quyền.
 * [EN] The authorization check `can(actor, action, context)` and its throwing form `authorize`. Walks each of the
 *      actor's roles and allows when any one passes. When all fail, returns the most useful reason for the UI:
 *      2FA needed > condition failed > other branch > not permitted.
 * @req 7, 9
 */
import { RULES, type Action, type ActionRule, type RoleRule } from "./rules";
import type { Actor, Decision, DenyReason, PolicyContext } from "./types";

const REASON_PRIORITY: Record<DenyReason, number> = {
  notPermitted: 0,
  branch: 1,
  condition: 2,
  twoFactorRequired: 3,
};

/**
 * [VI] Kiểm một thao tác. Không bao giờ ném lỗi; hành động lạ (từ dữ liệu ngoài) trả về "notPermitted".
 * [EN] Checks one operation. Never throws; an unknown action (from untrusted input) yields "notPermitted".
 */
export function can(actor: Actor, action: Action, context: PolicyContext = {}): Decision {
  const rule = (RULES as Record<string, ActionRule | undefined>)[action];
  let best: DenyReason = "notPermitted";
  if (rule === undefined) return { allowed: false, reason: best };

  for (const grant of actor.grants) {
    const roleRule: RoleRule | undefined = rule.roles[grant.role];
    let reason: DenyReason | undefined;
    if (roleRule === undefined) {
      reason = "notPermitted";
    } else if (
      grant.branchId !== null &&
      context.branchId !== undefined &&
      grant.branchId !== context.branchId
    ) {
      reason = "branch";
    } else if (roleRule.when !== undefined && !roleRule.when(context, actor)) {
      reason = "condition";
    } else if (roleRule.twoFactor === true && !actor.recentTwoFactor) {
      reason = "twoFactorRequired";
    } else {
      return {
        allowed: true,
        audit: roleRule.audit === true,
        requireReason: roleRule.requireReason === true,
        via: grant.role,
      };
    }
    if (REASON_PRIORITY[reason] > REASON_PRIORITY[best]) best = reason;
  }
  return { allowed: false, reason: best };
}

/** [VI] Lỗi khi bị từ chối. / [EN] Error raised on denial. */
export class ForbiddenError extends Error {
  override name = "ForbiddenError";
  constructor(
    readonly action: Action,
    readonly reason: DenyReason,
  ) {
    super(`[policy] Không có quyền ${action} (${reason}) / Forbidden: ${action} (${reason})`);
  }
}

/**
 * [VI] Như `can` nhưng ném ForbiddenError khi bị từ chối. Trả về quyết định để service biết có phải ghi audit không.
 * [EN] Like `can` but throws ForbiddenError on denial. Returns the decision so the service knows whether to audit.
 */
export function authorize(
  actor: Actor,
  action: Action,
  context: PolicyContext = {},
): Extract<Decision, { allowed: true }> {
  const decision = can(actor, action, context);
  if (!decision.allowed) throw new ForbiddenError(action, decision.reason);
  return decision;
}
