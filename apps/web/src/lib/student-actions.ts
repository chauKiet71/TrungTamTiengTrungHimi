/**
 * [VI] Server action cho màn hình hồ sơ HV (3B, 3M, G2-01): xem liên lạc (ghi audit trong module students), đổi trạng
 *      thái, lưu hồ sơ và phụ huynh. Mọi kiểm tra thật (quyền, dữ liệu, chuyển trạng thái) nằm trong module students; ở
 *      đây chỉ đọc form, gọi service và chuyển trang. Lưu hoặc đổi xong thì về trang hồ sơ kèm tham số để hiện lời báo.
 * [EN] Server actions for the student profile screens (3B, 3M, G2-01): show contacts (audited in the students module),
 *      change status, save the profile and guardians. All real checks (permission, data, status moves) live in the
 *      students module; this file reads the form, calls the service and redirects. After saving or changing, it goes
 *      back to the profile page with a parameter for the success notice.
 * @req 3B, 3M
 */
"use server";
import {
  changeStudentStatus,
  revealStudentContact,
  updateStudentProfile,
  type GuardianEditInput,
  type StudentContactView,
} from "@ttt/domain/students";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp } from "./request-info";
import { requireSession } from "./session";
import {
  STUDENT_STATUS_PARAM,
  STUDENTS_PAGE,
  type StatusFailure,
  type StudentStatusKey,
  type UpdateFailure,
} from "./student-messages";
import { studentsDeps } from "./runtime";

/** [VI] Số dòng phụ huynh tối đa đọc từ form. / [EN] Maximum guardian rows read from the form. */
const MAX_GUARDIAN_ROWS = 8;

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Kết quả xem liên lạc. / [EN] Contact reveal outcome. */
export type RevealResult =
  | { ok: true; contact: StudentContactView }
  | { ok: false; reason: "forbidden" | "not_found" | "unavailable" };

/**
 * [VI] Xem liên lạc của HV. Module students ghi audit `student.contactViewed` trước khi trả dữ liệu.
 * [EN] Shows a student's contacts. The students module writes `student.contactViewed` before returning them.
 * @req 3B, 3M
 */
export async function revealContactAction(studentId: unknown): Promise<RevealResult> {
  if (typeof studentId !== "string") return { ok: false, reason: "not_found" };
  const session = await requireSession();
  try {
    return await revealStudentContact(
      await studentsDeps(),
      session,
      studentId,
      clientIp(await headers()),
    );
  } catch (error) {
    console.error(
      "[web] contact reveal failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { ok: false, reason: "unavailable" };
  }
}

/** [VI] Trạng thái form đổi trạng thái. / [EN] Status change form state. */
export interface StatusState {
  failure?: StatusFailure;
  attempt: number;
}

/**
 * [VI] Đổi trạng thái HV rồi về trang hồ sơ với `doi=<trạng thái>&tk=<đổi tài khoản>`.
 * [EN] Changes the student's status, then returns to the profile with `doi=<status>&tk=<account change>`.
 * @req 3B, 5
 */
export async function changeStatusAction(
  previous: StatusState,
  form: FormData,
): Promise<StatusState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const studentId = field(form, "studentId");
  const to = field(form, "to");
  let result: Awaited<ReturnType<typeof changeStudentStatus>>;
  try {
    result = await changeStudentStatus(await studentsDeps(), session, {
      studentId,
      to,
      reason: field(form, "reason"),
      ipAddress: clientIp(await headers()),
    });
  } catch (error) {
    console.error("[web] status change failed", error instanceof Error ? error.message : "unknown");
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) return { attempt, failure: result };
  revalidatePath(STUDENTS_PAGE);
  const param = STUDENT_STATUS_PARAM[to as StudentStatusKey];
  redirect(`${STUDENTS_PAGE}/${studentId}?doi=${param}&tk=${result.accountChange}`);
}

/** [VI] Trạng thái form sửa hồ sơ. / [EN] Profile edit form state. */
export interface UpdateState {
  failure?: UpdateFailure;
  attempt: number;
}

/**
 * [VI] Đọc các dòng phụ huynh `guardians.N.*` từ form. / [EN] Reads the `guardians.N.*` rows from the form.
 */
function guardianRows(form: FormData): GuardianEditInput[] {
  const rows: GuardianEditInput[] = [];
  for (let index = 0; index < MAX_GUARDIAN_ROWS; index += 1) {
    const prefix = `guardians.${String(index)}.`;
    if (!form.has(`${prefix}fullName`)) continue;
    rows.push({
      id: field(form, `${prefix}id`) || undefined,
      fullName: field(form, `${prefix}fullName`),
      relationship: field(form, `${prefix}relationship`),
      phone: field(form, `${prefix}phone`),
      remove: field(form, `${prefix}remove`) === "1",
    });
  }
  return rows;
}

/**
 * [VI] Lưu hồ sơ và phụ huynh rồi về trang hồ sơ với `da-luu=1`. / [EN] Saves the profile and guardians, then returns to
 *      the profile with `da-luu=1`.
 * @req 3B, 3M
 */
export async function updateStudentAction(
  previous: UpdateState,
  form: FormData,
): Promise<UpdateState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const studentId = field(form, "studentId");
  let result: Awaited<ReturnType<typeof updateStudentProfile>>;
  try {
    result = await updateStudentProfile(await studentsDeps(), session, {
      studentId,
      profile: {
        fullName: field(form, "fullName"),
        dateOfBirth: field(form, "dateOfBirth"),
        phone: field(form, "phone"),
        email: field(form, "email"),
        address: field(form, "address"),
        level: field(form, "level"),
        note: field(form, "note"),
      },
      guardians: guardianRows(form),
      ipAddress: clientIp(await headers()),
    });
  } catch (error) {
    console.error(
      "[web] student update failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) return { attempt, failure: result };
  revalidatePath(STUDENTS_PAGE);
  redirect(`${STUDENTS_PAGE}/${studentId}?da-luu=${result.changedFields.length > 0 ? "1" : "0"}`);
}
