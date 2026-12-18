/**
 * [VI] Zod schema, kiểu dữ liệu, hằng số và mã lỗi dùng chung cho mọi app và gói.
 *      Gói này không phụ thuộc gói nội bộ nào khác.
 * [EN] Zod schemas, types, constants and error codes shared by every app and package.
 *      This package depends on no other internal package.
 * @req 2, 11
 */
export { ROLES, ROLE_LABEL_VI, isAdminRole, isRole, type Role } from "./roles";
export { formatCalendarDate, formatVnTimestamp } from "./date";
export { stripAccents, toSearchText } from "./text";
