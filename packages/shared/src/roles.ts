/**
 * [VI] Bốn vai trò của hệ thống và nhãn tiếng Việt. Lớp policy kiểm theo quyền chứ không
 *      theo tên vai trò (kế hoạch mục 1.4), nên thêm vai trò sau này không phải sửa module cũ.
 * [EN] The four system roles and their Vietnamese labels. The policy layer checks permissions,
 *      not role names (plan section 1.4), so adding a role later does not touch existing modules.
 * @req 2
 */

// [VI] Thứ tự theo phạm vi dữ liệu, rộng nhất trước. / [EN] Ordered by data scope, widest first.
export const ROLES = ["OWNER", "STAFF", "TEACHER", "STUDENT"] as const;

export type Role = (typeof ROLES)[number];

// [VI] Nhãn hiển thị đúng như tài liệu yêu cầu mục 2. / [EN] Display labels exactly as requirements section 2.
export const ROLE_LABEL_VI: Readonly<Record<Role, string>> = {
  OWNER: "Chủ trung tâm",
  STAFF: "Giáo vụ",
  TEACHER: "Giáo viên",
  STUDENT: "Học viên",
};

// [VI] "Admin" = Chủ trung tâm hoặc Giáo vụ (mục 2). / [EN] "Admin" = owner or academic staff (section 2).
const ADMIN_ROLES: ReadonlySet<Role> = new Set<Role>(["OWNER", "STAFF"]);

/**
 * [VI] Kiểm một giá trị bất kỳ (ví dụ đọc từ phiên đăng nhập hay URL) có phải vai trò hợp lệ.
 * [EN] Check whether an arbitrary value (e.g. from a session or URL) is a valid role.
 * @req 2
 */
export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/**
 * [VI] Vai trò có thuộc nhóm "Admin" không. Chỉ dùng cho giao diện (chọn khung thanh bên);
 *      quyết định cho phép hay cấm luôn đi qua packages/policy.
 * [EN] Whether a role belongs to the "Admin" group. UI use only (picking the sidebar shell);
 *      allow/deny decisions always go through packages/policy.
 * @req 2
 */
export function isAdminRole(role: Role): boolean {
  return ADMIN_ROLES.has(role);
}
