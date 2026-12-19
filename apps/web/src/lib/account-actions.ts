/**
 * [VI] Server action cho quản lý tài khoản (3A, G1-11): tạo tài khoản (HV đi qua module students để có hồ sơ và phụ
 *      huynh), khóa, mở khóa, đặt lại mật khẩu, mở khóa sai mật khẩu sớm, đặt lại 2FA, và tự tạo lại mã dự phòng. Mọi
 *      kiểm tra thật (quyền, dữ liệu) nằm trong domain; ở đây chỉ đọc form và gọi service. Mật khẩu tạm và mã dự phòng
 *      trả về đúng một lần trong state của form, không bao giờ nằm trên URL hay trong log.
 * [EN] Server actions for account administration (3A, G1-11): create accounts (students go through the students module
 *      for their profile and guardian), lock, unlock, reset passwords, lift the wrong-password lock early, reset 2FA,
 *      and regenerate one's own recovery codes. Every real check (permission, input) lives in the domain; this file
 *      reads the form and calls the service. Temporary passwords and recovery codes come back once in the form state,
 *      never in a URL or a log.
 * @req 3A, 7, 9
 */
"use server";
import {
  accountsRuntime,
  clearSignInLock,
  createAccount,
  lockAccount,
  regenerateRecoveryCodes,
  resetPassword,
  resetTwoFactor,
  suggestUsername,
  unlockAccount,
} from "@ttt/domain/accounts";
import { createStudentAccount } from "@ttt/domain/students";
import { createTeacherAccount } from "@ttt/domain/teachers";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import {
  ACCOUNT_OPS,
  type AccountOp,
  type AccountOpDone,
  type AccountOpFailure,
  type CreateAccountFailure,
  type RegenerateFailure,
  type RoleKey,
} from "./account-messages";
import { clientIp } from "./request-info";
import { requireSession } from "./session";
import { SESSION_COOKIE } from "./session-cookie";
import { studentsDeps, teachersDeps } from "./runtime";

const LIST_PAGE = "/quan-tri/tai-khoan";
const SECURITY_PAGE = "/tai-khoan/bao-mat";
const ROLES: readonly RoleKey[] = ["OWNER", "STAFF", "TEACHER", "STUDENT"];

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Tài khoản vừa tạo, hiện cho admin một lần. / [EN] The account just created, shown to the admin once. */
export interface CreatedAccount {
  username: string;
  displayName: string;
  role: RoleKey;
  temporaryPassword: string;
  studentCode?: string;
  /** [VI] Hồ sơ GV vừa tạo kèm (G2-02). / [EN] The teacher profile created alongside (G2-02). */
  teacherId?: string;
  pendingConsent: boolean;
}

/** [VI] Trạng thái form tạo tài khoản. / [EN] Create form state. */
export interface CreateAccountState {
  attempt: number;
  failure?: CreateAccountFailure;
  created?: CreatedAccount;
}

/**
 * [VI] Tạo tài khoản. HV cần ngày sinh (và phụ huynh nếu dưới 18 tuổi) nên gọi module students; GV gọi module teachers
 *      để có hồ sơ GV kèm theo (G2-02).
 * [EN] Creates an account. Students need a birth date (and a guardian under 18), so they go through the students module;
 *      teachers go through the teachers module so a teacher profile comes with them (G2-02).
 * @req 3A, 3B, 3C, 7
 */
export async function createAccountAction(
  previous: CreateAccountState,
  form: FormData,
): Promise<CreateAccountState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const role = ROLES.find((item) => item === field(form, "role"));
  if (!role) return { attempt, failure: { reason: "invalid_role" } };
  const displayName = field(form, "displayName");
  const username = field(form, "username");
  const branchId = field(form, "branchId") || null;
  const ipAddress = clientIp(await headers());

  try {
    if (role === "STUDENT") {
      const result = await createStudentAccount(await studentsDeps(), session, {
        fullName: displayName,
        username,
        dateOfBirth: field(form, "dateOfBirth"),
        branchId,
        guardian: {
          fullName: field(form, "guardianName"),
          relationship: field(form, "guardianRelationship"),
          phone: field(form, "guardianPhone"),
        },
        ipAddress,
      });
      if (!result.ok) return { attempt, failure: result };
      revalidatePath(LIST_PAGE);
      return {
        attempt,
        created: {
          username: result.username,
          displayName: displayName.trim().replace(/\s+/g, " "),
          role,
          temporaryPassword: result.temporaryPassword,
          studentCode: result.studentCode,
          pendingConsent: result.pendingConsent,
        },
      };
    }
    if (role === "TEACHER") {
      // [VI] G2-02: tài khoản GV luôn tạo kèm hồ sơ GV. / [EN] G2-02: teacher accounts always come with a profile.
      const result = await createTeacherAccount(teachersDeps(), session, {
        fullName: displayName,
        username,
        branchId,
        ipAddress,
      });
      if (!result.ok) return { attempt, failure: result };
      revalidatePath(LIST_PAGE);
      revalidatePath("/quan-tri/giao-vien");
      return {
        attempt,
        created: {
          username: result.username,
          displayName: displayName.trim().replace(/\s+/g, " "),
          role,
          temporaryPassword: result.temporaryPassword,
          teacherId: result.teacherId,
          pendingConsent: false,
        },
      };
    }
    const result = await createAccount(await accountsRuntime(), session, {
      role,
      displayName,
      username,
      branchId,
      ipAddress,
    });
    if (!result.ok) return { attempt, failure: result };
    revalidatePath(LIST_PAGE);
    return {
      attempt,
      created: {
        username: result.username,
        displayName: displayName.trim().replace(/\s+/g, " "),
        role,
        temporaryPassword: result.temporaryPassword,
        pendingConsent: false,
      },
    };
  } catch (error) {
    console.error(
      "[web] account create failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
}

/**
 * [VI] Gợi ý tên đăng nhập còn trống từ họ tên (form gọi khi rời ô họ tên). Lỗi thì trả null, form giữ gợi ý tại chỗ.
 * [EN] Suggests a free username from a full name (the form calls it when leaving the name field). Errors give null and
 *      the form keeps its local suggestion.
 * @req 3A
 */
export async function suggestUsernameAction(
  fullName: string,
  role: string,
): Promise<string | null> {
  const known = ROLES.find((item) => item === role);
  if (!known || typeof fullName !== "string" || fullName.length > 80) return null;
  try {
    return await suggestUsername(await accountsRuntime(), await requireSession(), {
      fullName,
      role: known,
    });
  } catch {
    return null;
  }
}

/** [VI] Trạng thái hộp thoại thao tác trên một tài khoản. / [EN] State of the per-account action dialog. */
export interface AccountOpState {
  attempt: number;
  op?: AccountOp;
  failure?: AccountOpFailure;
  done?: AccountOpDone;
}

/**
 * [VI] Gọi service ứng với thao tác. / [EN] Calls the service for the action.
 */
async function runOp(
  op: AccountOp,
  input: { userId: string; reason: string; ipAddress?: string },
): Promise<{ ok: false; reason: AccountOpFailure["reason"] } | { ok: true; done: AccountOpDone }> {
  const session = await requireSession();
  const deps = await accountsRuntime();
  const target = { userId: input.userId, ipAddress: input.ipAddress };
  switch (op) {
    case "lock": {
      const result = await lockAccount(deps, session, { ...target, reason: input.reason });
      return result.ok ? { ok: true, done: { op, sessionsEnded: result.sessionsEnded } } : result;
    }
    case "unlock": {
      const result = await unlockAccount(deps, session, target);
      return result.ok ? { ok: true, done: { op, restoredStatus: result.restoredStatus } } : result;
    }
    case "reset-password": {
      const result = await resetPassword(deps, session, target);
      return result.ok
        ? {
            ok: true,
            done: {
              op,
              temporaryPassword: result.temporaryPassword,
              sessionsEnded: result.sessionsEnded,
            },
          }
        : result;
    }
    case "clear-sign-in-lock": {
      const result = await clearSignInLock(deps, session, target);
      return result.ok ? { ok: true, done: { op } } : result;
    }
    case "reset-2fa": {
      const result = await resetTwoFactor(deps, session, target);
      return result.ok ? { ok: true, done: { op, sessionsEnded: result.sessionsEnded } } : result;
    }
  }
}

/**
 * [VI] Một thao tác trên một tài khoản (khóa, mở, reset mật khẩu, mở khóa sớm, đặt lại 2FA). Xong thì làm mới danh sách.
 * [EN] One action on one account (lock, unlock, password reset, early unlock, 2FA reset). Refreshes the list after.
 * @req 3A, 7
 */
export async function accountOpAction(
  previous: AccountOpState,
  form: FormData,
): Promise<AccountOpState> {
  const attempt = previous.attempt + 1;
  const op = ACCOUNT_OPS.find((item) => item === field(form, "op"));
  if (!op) return { attempt, failure: { reason: "invalid_op" } };
  try {
    const result = await runOp(op, {
      userId: field(form, "userId"),
      reason: field(form, "reason"),
      ipAddress: clientIp(await headers()),
    });
    if (!result.ok) return { attempt, op, failure: { reason: result.reason } };
    revalidatePath(LIST_PAGE);
    return { attempt, op, done: result.done };
  } catch (error) {
    console.error(
      "[web] account action failed",
      op,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, op, failure: { reason: "unavailable" } };
  }
}

/** [VI] Trạng thái form tạo lại mã dự phòng. / [EN] Recovery code regeneration form state. */
export interface RegenerateState {
  attempt: number;
  failure?: RegenerateFailure;
  codes?: string[];
}

/**
 * [VI] Tự tạo lại 10 mã dự phòng, cần mã 6 số hiện tại trong ứng dụng. Mã cũ hết dùng.
 * [EN] Regenerates one's own 10 recovery codes; needs the current 6-digit app code. Old codes stop working.
 * @req 3A
 */
export async function regenerateRecoveryCodesAction(
  previous: RegenerateState,
  form: FormData,
): Promise<RegenerateState> {
  const attempt = previous.attempt + 1;
  try {
    const result = await regenerateRecoveryCodes(
      await accountsRuntime(),
      (await cookies()).get(SESSION_COOKIE)?.value,
      { code: field(form, "code"), ipAddress: clientIp(await headers()) },
    );
    if (!result.ok) return { attempt, failure: result };
    // [VI] Cập nhật số mã còn lại trên trang ngay khi mã mới đang hiện.
    // [EN] Refresh the codes-left count on the page while the new codes are still shown.
    revalidatePath(SECURITY_PAGE);
    return { attempt, codes: result.recoveryCodes };
  } catch (error) {
    console.error(
      "[web] recovery code regeneration failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
}
