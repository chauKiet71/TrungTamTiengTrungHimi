/**
 * [VI] Tìm nhanh cho ô `Ctrl+K` (mục 2A.2), chỉ cho Chủ TT và Giáo vụ. Ba nhóm: "Học viên" (họ tên không dấu hoặc mã
 *      HV, mở hồ sơ; G2-01), "Giáo viên" (họ tên không dấu, mở hồ sơ GV; G2-02) và "Tài khoản" (họ tên không dấu hoặc tên đăng nhập; Giáo vụ vẫn chỉ thấy đúng phạm vi của
 *      mình như trang Tài khoản). Gõ "chu" ra "Chủ". Task sau thêm nhóm "Lớp", "Lead". Mỗi nhóm tối đa 6 dòng, không
 *      trả số điện thoại hay dữ liệu nhạy cảm.
 * [EN] Quick search for the `Ctrl+K` box (section 2A.2), owners and staff only. Three groups: "Students" (accent-free
 *      name or code, opens the profile; G2-01), "Teachers" (accent-free name, opens the teacher profile; G2-02) and
 *      "Accounts" (accent-free name or username; staff see exactly their
 *      Accounts-page scope). Typing "chu" finds "Chủ". Later tasks add "Classes" and "Leads". At most 6 rows per group,
 *      never phone numbers or sensitive data.
 * @req 3A, 3B, 3C, 7, 10
 * @see implementation-plan 2A.2
 */
"use server";
import { accountsRuntime, listAccountsForAdmin } from "@ttt/domain/accounts";
import { searchStudents, studentsRuntime } from "@ttt/domain/students";
import { searchTeachers, teachersRuntime } from "@ttt/domain/teachers";
import { isAdminRole, ROLE_LABEL_VI, stripAccents } from "@ttt/shared";
import { requireSession } from "./session";
import { STUDENT_STATUS, STUDENTS_PAGE } from "./student-messages";
import { TEACHER_STATUS, TEACHERS_PAGE } from "./teacher-messages";

/** [VI] Một kết quả tìm nhanh (dữ liệu thuần, biểu tượng gắn ở trình duyệt). / [EN] One quick result (plain data). */
export interface QuickResult {
  id: string;
  label: string;
  hint: string;
  href: string;
  group: string;
  kind: "account" | "student" | "teacher";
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
    const [students, teachers, accounts] = await Promise.all([
      studentsRuntime().then((deps) => searchStudents(deps, session, text)),
      searchTeachers(teachersRuntime(), session, text),
      accountsRuntime().then((deps) =>
        listAccountsForAdmin(deps, session, { search: text, page: 1 }),
      ),
    ]);
    const studentRows = students.slice(0, MAX_RESULTS).map<QuickResult>((row) => ({
      id: `student:${row.id}`,
      label: row.fullName,
      hint: `${row.code} · ${STUDENT_STATUS[row.status].label}`,
      href: `${STUDENTS_PAGE}/${row.id}`,
      group: "Học viên",
      kind: "student",
    }));
    const teacherRows = teachers.slice(0, MAX_RESULTS).map<QuickResult>((row) => ({
      id: `teacher:${row.id}`,
      label: row.fullName,
      hint: `${row.specialization ?? "Giáo viên"} · ${TEACHER_STATUS[row.status].label}`,
      href: `${TEACHERS_PAGE}/${row.id}`,
      group: "Giáo viên",
      kind: "teacher",
    }));
    const accountRows = accounts.ok
      ? accounts.rows.slice(0, MAX_RESULTS).map<QuickResult>((row) => ({
          id: `account:${row.id}`,
          label: row.displayName,
          hint: `${row.username} · ${row.roles.map((role) => ROLE_LABEL_VI[role]).join(", ")}`,
          href: `/quan-tri/tai-khoan?q=${encodeURIComponent(row.username)}`,
          group: "Tài khoản",
          kind: "account",
        }))
      : [];
    return [...studentRows, ...teacherRows, ...accountRows];
  } catch (error) {
    console.error("[web] quick search failed", error instanceof Error ? error.message : "unknown");
    throw new Error("search_unavailable");
  }
}
