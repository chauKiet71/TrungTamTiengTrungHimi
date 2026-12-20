/**
 * [VI] Phần GV của nhập dữ liệu Excel (mục T, G2-22), chạy trong transaction của module `imports`: kiểm một dòng như
 *      form hồ sơ GV, tìm GV đã có theo SĐT hoặc email (cập nhật hay bỏ qua theo lựa chọn), tạo GV kèm tài khoản dùng
 *      mã băm chung của lô (chưa đăng nhập được cho tới khi admin cấp mật khẩu, 3A), hủy lô thì trả lại ô cũ hoặc xóa
 *      GV và tài khoản chưa từng đăng nhập.
 * [EN] The teacher part of the Excel import (section T, G2-22), run inside the `imports` transaction: checks a row
 *      like the teacher profile form, finds an existing teacher by phone or email (update or skip as chosen), creates
 *      the teacher with an account using the batch's shared hash (no sign-in until an admin issues a password, 3A),
 *      and on undo restores old fields or deletes the teacher and the never-used account.
 * @req T, 3A, 3C
 */
import { recordAudit } from "@ttt/audit";
import {
  deleteNeverUsedAccount,
  freeUsernameFor,
  hasSignedIn,
  insertPreparedAccount,
  prepareAccount,
  type PrepareAccountFailure,
  type SessionView,
} from "../accounts";
import type { TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import { parseTeacherProfile, type TeacherProfileData, type TeacherProfileInput } from "./rules";

/** [VI] Một dòng GV trong file (ngày dạng ISO). / [EN] One teacher row (ISO dates). */
export type TeacherImportInput = TeacherProfileInput;

/**
 * [VI] Kiểm một dòng GV. / [EN] Validates a teacher row.
 * @req T, 3C
 */
export function parseTeacherImport(input: TeacherImportInput, today: Date) {
  return parseTeacherProfile(input, today);
}

/**
 * [VI] GV đã có cùng SĐT hoặc email (bỏ qua GV đã ẩn danh). / [EN] An existing teacher with the same phone or email.
 * @req T
 */
export async function findTeacherByContact(
  db: TxClient,
  contact: { phone: string | null; email: string | null },
): Promise<{ id: string; userId: string } | null> {
  return repo.findTeacherByContact(db, contact);
}

/**
 * [VI] Tạo GV từ file kèm tài khoản (mã băm chung của lô). / [EN] Creates an imported teacher with an account.
 * @req T, 3A
 */
export async function insertImportedTeacher(
  tx: TxClient,
  session: SessionView,
  input: { data: TeacherProfileData; passwordHash: string; batchId: string; now: Date },
): Promise<{ ok: true; teacherId: string; userId: string } | PrepareAccountFailure> {
  const prepared = await prepareAccount({ db: tx, now: () => input.now }, session, {
    role: "TEACHER",
    displayName: input.data.fullName,
    username: await freeUsernameFor(tx, input.data.fullName, "TEACHER"),
    passwordHash: input.passwordHash,
  });
  if (!prepared.ok) return prepared;
  const branchId = prepared.draft.branchId;
  if (!branchId) return { ok: false, reason: "invalid_branch" };
  const account = await insertPreparedAccount(tx, prepared.draft, {
    status: "ACTIVE",
    now: input.now,
  });
  const teacher = await repo.insertTeacher(tx, {
    userId: account.userId,
    branchId,
    fullName: prepared.draft.displayName,
  });
  await repo.updateTeacher(tx, teacher.id, input.data);
  await recordAudit(tx, {
    actor: { kind: "user", userId: session.user.id, role: session.user.roles[0] ?? "STAFF" },
    action: "teacher.created",
    resource: { type: "Teacher", id: teacher.id },
    metadata: { withAccount: true, importBatchId: input.batchId },
  });
  return { ok: true, teacherId: teacher.id, userId: account.userId };
}

/** [VI] Các ô GV mà nhập file có thể sửa. / [EN] Teacher fields an import may change. */
export interface TeacherFieldsSnapshot {
  phone: string | null;
  email: string | null;
  specialization: string | null;
  startedOn: string | null;
}

/**
 * [VI] Cập nhật GV đã có bằng các ô có giá trị trong file; trả lại giá trị cũ để hủy lô.
 * [EN] Updates an existing teacher with the row's non-blank fields; returns the old values for undo.
 * @req T
 */
export async function updateImportedTeacher(
  tx: TxClient,
  session: SessionView,
  input: { teacherId: string; data: TeacherProfileData; batchId: string },
): Promise<TeacherFieldsSnapshot | null> {
  const row = await repo.teacherImportFields(tx, input.teacherId);
  if (!row) return null;
  await repo.setTeacherImportFields(tx, input.teacherId, {
    phone: input.data.phone ?? row.phone,
    email: input.data.email ?? row.email,
    specialization: input.data.specialization ?? row.specialization,
    startedOn: input.data.startedOn ?? row.startedOn,
  });
  await recordAudit(tx, {
    actor: { kind: "user", userId: session.user.id, role: session.user.roles[0] ?? "STAFF" },
    action: "teacher.updated",
    resource: { type: "Teacher", id: input.teacherId },
    metadata: { importBatchId: input.batchId },
  });
  return {
    phone: row.phone,
    email: row.email,
    specialization: row.specialization,
    startedOn: row.startedOn ? row.startedOn.toISOString().slice(0, 10) : null,
  };
}

/**
 * [VI] Hủy lô: trả lại ô cũ của GV đã cập nhật. / [EN] Undo: restores an updated teacher's old fields.
 * @req T
 */
export async function restoreImportedTeacher(
  tx: TxClient,
  teacherId: string,
  before: TeacherFieldsSnapshot,
): Promise<void> {
  await repo.setTeacherImportFields(tx, teacherId, {
    phone: before.phone,
    email: before.email,
    specialization: before.specialization,
    startedOn: before.startedOn ? new Date(`${before.startedOn}T00:00:00Z`) : null,
  });
}

/**
 * [VI] Hủy lô: xóa GV tạo từ file và tài khoản chưa từng đăng nhập. Người gọi kiểm trước GV chưa được giao lớp/buổi.
 * [EN] Undo: deletes an imported teacher and the never-used account. Callers first check no class/session uses them.
 * @req T
 */
export async function deleteImportedTeacher(
  tx: TxClient,
  teacherId: string,
): Promise<"deleted" | "in_use" | "missing"> {
  const row = await repo.teacherImportFields(tx, teacherId);
  if (!row) return "missing";
  if (await hasSignedIn(tx, row.userId)) return "in_use";
  await repo.deleteTeacher(tx, teacherId);
  if (!(await deleteNeverUsedAccount(tx, row.userId))) return "in_use";
  return "deleted";
}
