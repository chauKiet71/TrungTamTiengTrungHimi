/**
 * [VI] Tìm nhanh cho ô `Ctrl+K` (mục 2A.2). Hiện tìm tài khoản theo tên hoặc tên đăng nhập, chỉ cho Chủ TT và Giáo vụ
 *      (người có quyền xem danh sách tài khoản; Giáo vụ vẫn chỉ thấy đúng phạm vi của mình như trang Tài khoản). Task
 *      sau thêm nhóm "Lớp", "Lead" vào đây. Trả tối đa 6 dòng, không trả số điện thoại hay dữ liệu nhạy cảm.
 * [EN] Quick search for the `Ctrl+K` box (section 2A.2). It currently finds accounts by name or username, for owners and
 *      staff only (those allowed to list accounts; staff see exactly their Accounts-page scope). Later tasks add
 *      "Classes" and "Leads" groups here. Returns at most 6 rows, never phone numbers or sensitive data.
 * @req 3A, 7, 10
 * @see implementation-plan 2A.2
 */
"use server";
import { accountsRuntime, listAccountsForAdmin } from "@ttt/domain/accounts";
import { isAdminRole, ROLE_LABEL_VI, stripAccents } from "@ttt/shared";
import { requireSession } from "./session";

/** [VI] Một kết quả tìm nhanh (dữ liệu thuần, biểu tượng gắn ở trình duyệt). / [EN] One quick result (plain data). */
export interface QuickResult {
  id: string;
  label: string;
  hint: string;
  href: string;
  group: string;
  kind: "account";
}

const MAX_RESULTS = 6;

/**
 * [VI] Tìm nhanh. Truy vấn dưới 2 ký tự hoặc người không phải admin thì trả rỗng.
 * [EN] Quick search. Queries under 2 characters, or non-admin users, get an empty list.
 * @req 3A, 7
 */
export async function quickSearchAction(query: unknown): Promise<QuickResult[]> {
  if (typeof query !== "string") return [];
  const text = query.trim().slice(0, 64);
  if (stripAccents(text).length < 2) return [];
  const session = await requireSession();
  if (!session.user.roles.some(isAdminRole)) return [];
  try {
    const result = await listAccountsForAdmin(await accountsRuntime(), session, {
      search: text,
      page: 1,
    });
    if (!result.ok) return [];
    return result.rows.slice(0, MAX_RESULTS).map((row) => ({
      id: `account:${row.id}`,
      label: row.displayName,
      hint: `${row.username} · ${row.roles.map((role) => ROLE_LABEL_VI[role]).join(", ")}`,
      href: `/quan-tri/tai-khoan?q=${encodeURIComponent(row.username)}`,
      group: "Tài khoản",
      kind: "account",
    }));
  } catch (error) {
    console.error("[web] quick search failed", error instanceof Error ? error.message : "unknown");
    throw new Error("search_unavailable");
  }
}
