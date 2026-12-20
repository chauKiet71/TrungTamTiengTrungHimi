/**
 * [VI] Phần HV của nhập dữ liệu Excel (mục T, G2-22), chạy trong transaction của module `imports`:
 *      - Kiểm một dòng như form hồ sơ (họ tên, ngày sinh, SĐT, email, địa chỉ, trình độ, ghi chú, phụ huynh). Dưới 18
 *        tuổi phải có phụ huynh.
 *      - Tìm người đã có theo SĐT hoặc email để không tạo trùng; người nhập chọn cập nhật hay bỏ qua.
 *      - Tạo HV kèm tài khoản dùng mã băm chung của lô (chưa đăng nhập được: admin cấp mật khẩu lần đầu theo 3A).
 *      - Hủy lô: trả lại các ô đã cập nhật, xóa HV và tài khoản chưa từng đăng nhập.
 * [EN] The student part of the Excel import (section T, G2-22), run inside the `imports` transaction:
 *      - Checks one row like the profile form (name, birth date, phone, email, address, level, note, guardian). Under
 *        18 a guardian is required.
 *      - Finds an existing person by phone or email so no duplicate is created; the importer picks update or skip.
 *      - Creates the student with an account using the batch's shared hash (cannot sign in yet: admins issue the
 *        first password per 3A).
 *      - Undo: restores updated fields, deletes the student and their never-used account.
 * @req T, 3A, 3B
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
import { parseStudentProfile, type FieldIssue, type StudentProfileData } from "./profile-rules";
import * as repo from "./repo";
import { ADULT_AGE, ageOn, nextStudentCode } from "./rules";

/** [VI] Một dòng HV trong file (chuỗi thô, ngày dạng ISO). / [EN] One student row (raw strings, ISO dates). */
export interface StudentImportInput {
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  address: string;
  level: string;
  note: string;
  guardianName: string;
  guardianRelationship: string;
  guardianPhone: string;
}

/** [VI] Dòng HV đã kiểm. / [EN] A validated student row. */
export interface StudentImportData {
  profile: StudentProfileData;
  guardian: { fullName: string; relationship: string; phone: string } | null;
  minor: boolean;
}

/** [VI] Lỗi một ô của dòng HV. / [EN] One field issue of a student row. */
export type StudentImportIssue = FieldIssue | "guardian_required";

const GUARDIAN_FIELD: Readonly<Record<string, keyof StudentImportInput>> = {
  "guardians.0.fullName": "guardianName",
  "guardians.0.relationship": "guardianRelationship",
  "guardians.0.phone": "guardianPhone",
};

/**
 * [VI] Kiểm một dòng HV, lỗi theo tên ô của file. / [EN] Validates a student row; issues keyed by file field.
 * @req T, 3B
 */
export function parseStudentImport(
  input: StudentImportInput,
  today: Date,
):
  | { ok: true; data: StudentImportData }
  | { ok: false; errors: Partial<Record<keyof StudentImportInput, StudentImportIssue>> } {
  const guardianRow = {
    fullName: input.guardianName,
    relationship: input.guardianRelationship,
    phone: input.guardianPhone,
  };
  const parsed = parseStudentProfile(input, [guardianRow], today);
  if (!parsed.ok) {
    const errors: Partial<Record<keyof StudentImportInput, StudentImportIssue>> = {};
    for (const [key, issue] of Object.entries(parsed.errors)) {
      const field = GUARDIAN_FIELD[key] ?? (key as keyof StudentImportInput);
      errors[field] = issue;
    }
    return { ok: false, errors };
  }
  const edit = parsed.guardians[0];
  const guardian = edit
    ? { fullName: edit.fullName, relationship: edit.relationship, phone: edit.phone }
    : null;
  const minor = ageOn(parsed.profile.dateOfBirth, today) < ADULT_AGE;
  if (minor && !guardian) return { ok: false, errors: { guardianName: "guardian_required" } };
  return { ok: true, data: { profile: parsed.profile, guardian, minor } };
}

/**
 * [VI] HV đã có cùng SĐT hoặc email (bỏ qua HV đã ẩn danh). / [EN] An existing student with the same phone or email.
 * @req T
 */
export async function findStudentByContact(
  db: TxClient,
  contact: { phone: string | null; email: string | null },
): Promise<{ id: string; userId: string | null } | null> {
  return repo.findStudentByContact(db, contact);
}

/**
 * [VI] Tạo HV từ file, kèm tài khoản dùng mã băm chung của lô. Dưới 18 tuổi thì tài khoản "chờ đồng ý" (3A).
 * [EN] Creates an imported student with an account using the batch's shared hash. Minors start "awaiting consent".
 * @req T, 3A
 */
export async function insertImportedStudent(
  tx: TxClient,
  session: SessionView,
  input: { data: StudentImportData; passwordHash: string; batchId: string; now: Date },
): Promise<{ ok: true; studentId: string; userId: string } | PrepareAccountFailure> {
  const { profile, guardian, minor } = input.data;
  const prepared = await prepareAccount({ db: tx, now: () => input.now }, session, {
    role: "STUDENT",
    displayName: profile.fullName,
    username: await freeUsernameFor(tx, profile.fullName, "STUDENT"),
    passwordHash: input.passwordHash,
  });
  if (!prepared.ok) return prepared;
  const account = await insertPreparedAccount(tx, prepared.draft, {
    status: minor ? "PENDING_CONSENT" : "ACTIVE",
    now: input.now,
  });
  const student = await repo.insertStudent(tx, {
    userId: account.userId,
    code: nextStudentCode(await repo.latestStudentCode(tx)),
    fullName: profile.fullName,
    dateOfBirth: profile.dateOfBirth,
    createdById: session.user.id,
    now: input.now,
    guardian,
  });
  await repo.setImportedFields(tx, student.id, {
    phone: profile.phone,
    email: profile.email,
    address: profile.address,
    level: profile.level,
    note: profile.note,
  });
  await recordAudit(tx, {
    actor: { kind: "user", userId: session.user.id, role: session.user.roles[0] ?? "STAFF" },
    action: "student.created",
    resource: { type: "Student", id: student.id },
    metadata: {
      code: student.code,
      minor,
      guardianAdded: guardian !== null,
      importBatchId: input.batchId,
    },
  });
  return { ok: true, studentId: student.id, userId: account.userId };
}

/** [VI] Các ô HV mà nhập file có thể sửa (để hủy lô trả lại). / [EN] Fields an import may change (restored on undo). */
export interface StudentFieldsSnapshot {
  phone: string | null;
  email: string | null;
  address: string | null;
  level: string | null;
  note: string | null;
}

/**
 * [VI] Cập nhật HV đã có bằng các ô có giá trị trong file (ô trống giữ nguyên); trả lại giá trị cũ để hủy lô.
 * [EN] Updates an existing student with the non-blank fields of the row (blank keeps the old value); returns the old
 *      values for undo.
 * @req T
 */
export async function updateImportedStudent(
  tx: TxClient,
  session: SessionView,
  input: { studentId: string; data: StudentImportData; batchId: string },
): Promise<StudentFieldsSnapshot | null> {
  const row = await repo.importedFieldsOf(tx, input.studentId);
  if (!row) return null;
  const before: StudentFieldsSnapshot = {
    phone: row.phone,
    email: row.email,
    address: row.address,
    level: row.level,
    note: row.note,
  };
  const { profile } = input.data;
  await repo.setImportedFields(tx, input.studentId, {
    phone: profile.phone ?? before.phone,
    email: profile.email ?? before.email,
    address: profile.address ?? before.address,
    level: profile.level ?? before.level,
    note: profile.note ?? before.note,
  });
  await recordAudit(tx, {
    actor: { kind: "user", userId: session.user.id, role: session.user.roles[0] ?? "STAFF" },
    action: "student.updated",
    resource: { type: "Student", id: input.studentId },
    metadata: { importBatchId: input.batchId },
  });
  return before;
}

/**
 * [VI] Hủy lô: trả lại các ô cũ của HV đã được cập nhật. / [EN] Undo: restores an updated student's old fields.
 * @req T
 */
export async function restoreImportedStudent(
  tx: TxClient,
  studentId: string,
  before: StudentFieldsSnapshot,
): Promise<void> {
  await repo.setImportedFields(tx, studentId, before);
}

/**
 * [VI] Hủy lô: xóa HV tạo từ file và tài khoản của HV nếu chưa từng đăng nhập. Người gọi kiểm trước là HV chưa vào lớp
 *      nào (ghi danh chặn xóa). Trả "in_use" khi HV đã đăng nhập.
 * [EN] Undo: deletes an imported student and their account if it never signed in. Callers first check the student has
 *      no enrollment (enrollments block deletion). Returns "in_use" when the student signed in.
 * @req T
 */
export async function deleteImportedStudent(
  tx: TxClient,
  studentId: string,
): Promise<"deleted" | "in_use" | "missing"> {
  const row = await repo.importedFieldsOf(tx, studentId);
  if (!row) return "missing";
  if (row.userId && (await hasSignedIn(tx, row.userId))) return "in_use";
  await repo.deleteStudent(tx, studentId);
  if (row.userId && !(await deleteNeverUsedAccount(tx, row.userId))) return "in_use";
  return "deleted";
}
