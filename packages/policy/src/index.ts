/**
 * [VI] Lớp phân quyền dùng chung: can(actor, action, context). Luật theo ma trận mục 7, nằm ở rules.ts.
 * [EN] Shared authorization layer: can(actor, action, context). Rules follow the section 7 matrix, in rules.ts.
 * @req 7, 9
 */
export { ForbiddenError, authorize, can } from "./can";
export { ACTIONS, RULES, type Action, type ActionRule, type RoleRule } from "./rules";
export type { Actor, Decision, DenyReason, ExportDataset, Grant, PolicyContext } from "./types";
