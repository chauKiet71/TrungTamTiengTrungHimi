/**
 * [VI] Cổng của classes cho nhập dữ liệu Excel (mục T, G2-22), chạy trong transaction của module `imports`:
 *      - Tìm lớp theo tên (lớp chưa hủy) để dòng xếp lớp trỏ đúng lớp và dòng lớp không tạo trùng.
 *      - Xếp HV vào lớp từ file: giữ chỗ có điều kiện như khi thêm HV, phát `enrollment.added` với `origin=import` và
 *        `importBatchId`; có công nợ đầu kỳ thì `billing=none` để tuition không tự thu lần nữa.
 *      - Cho hủy lô biết lớp/khóa/GV/HV đã được dùng chưa, và xóa lớp hoặc lượt học tạo từ file.
 * [EN] The classes port for the Excel import (section T, G2-22), run inside the `imports` transaction:
 *      - Finds a class by name (not cancelled) so enrollment rows hit the right class and class rows are not duplicated.
 *      - Enrolls a student from a file: conditional seat take as when adding a student, emits `enrollment.added` with
 *        `origin=import` and `importBatchId`; an opening debt means `billing=none` so tuition does not bill again.
 *      - Tells the undo whether a class/course/teacher/student is in use, and deletes imported classes or enrollments.
 * @req T, 3D
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import type { SessionView } from "../accounts";
import type { DbClient, TxClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { dropClassSessions } from "../schedule";
import { studentBriefs } from "../students";
import { emitClassEvent } from "./events";
import * as repo from "./repo";
import type { ClassStatusId } from "./rules";

const OPEN: readonly ClassStatusId[] = ["RECRUITING", "ACTIVE"];

/**
 * [VI] Lớp chưa hủy có đúng tên này (không phân biệt hoa thường). / [EN] A non-cancelled class with this name.
 * @req T
 */
export async function classByName(
  db: DbClient | TxClient,
  name: string,
): Promise<{ id: string; status: ClassStatusId; branchId: string } | null> {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  return repo.classByName(db, trimmed);
}

/** [VI] Kết quả xếp lớp từ file. / [EN] Import enrollment outcome. */
export type ImportEnrollResult =
  | { ok: true; enrollmentId: string }
  | {
      ok: false;
      reason:
        | "class_closed"
        | "class_full"
        | "already_enrolled"
        | "student_not_studying"
        | "no_account"
        | "not_found";
    };

/**
 * [VI] Xếp HV vào lớp từ file nhập. Ngày vào lớp lấy từ file (trống = hôm nay). Có công nợ đầu kỳ thì không tự thu.
 * [EN] Enrolls a student from an import file. The join day comes from the file (blank = today). An opening debt turns
 *      off automatic billing.
 * @req T, 3D
 */
export async function importEnrollment(
  tx: TxClient,
  session: SessionView,
  input: {
    classId: string;
    studentId: string;
    joinedOn: Date | null;
    billing: "auto" | "none";
    batchId: string;
    now: Date;
  },
): Promise<ImportEnrollResult> {
  const [row, students] = await Promise.all([
    repo.findClass(tx, input.classId),
    studentBriefs(tx, [input.studentId]),
  ]);
  const student = students.get(input.studentId);
  if (!row || !student) return { ok: false, reason: "not_found" };
  if (!OPEN.includes(row.status)) return { ok: false, reason: "class_closed" };
  if (student.status !== "STUDYING") return { ok: false, reason: "student_not_studying" };
  if (!student.userId) return { ok: false, reason: "no_account" };
  if (await repo.activeEnrollmentIn(tx, input.classId, input.studentId)) {
    return { ok: false, reason: "already_enrolled" };
  }
  if (!(await repo.takeSeat(tx, input.classId))) return { ok: false, reason: "class_full" };
  const { id } = await repo.insertEnrollment(tx, {
    classId: input.classId,
    studentId: input.studentId,
    joinedOn: input.joinedOn ?? vnToday(input.now),
    createdById: session.user.id,
    billing: input.billing === "none" ? "NONE" : "AUTO",
  });
  await recordAudit(tx, {
    actor: { kind: "user", userId: session.user.id, role: session.user.roles[0] ?? "STAFF" },
    action: "enrollment.added",
    resource: { type: "Enrollment", id },
    branchId: row.branchId,
    metadata: { classId: input.classId, studentId: input.studentId, importBatchId: input.batchId },
  });
  await emitClassEvent(tx, {
    type: "enrollment.added",
    aggregateId: id,
    payload: {
      enrollmentId: id,
      classId: input.classId,
      studentId: input.studentId,
      userId: student.userId,
      origin: "import",
      billing: input.billing,
      importBatchId: input.batchId,
    },
    actorUserId: session.user.id,
    at: input.now,
  });
  return { ok: true, enrollmentId: id };
}

/**
 * [VI] Số lượt học (mọi trạng thái) của một HV: > 0 thì không xóa HV khi hủy lô. / [EN] A student's enrollment count.
 * @req T
 */
export async function studentEnrollmentCount(
  db: DbClient | TxClient,
  studentId: string,
): Promise<number> {
  return repo.countEnrollmentsOfStudent(db, studentId);
}

/**
 * [VI] Số lớp từng giao cho GV: > 0 thì không xóa GV khi hủy lô. / [EN] Classes ever assigned to a teacher.
 * @req T
 */
export async function teacherClassCount(
  db: DbClient | TxClient,
  teacherId: string,
): Promise<number> {
  return repo.countClassesOfTeacher(db, teacherId);
}

/**
 * [VI] Số lớp dùng khóa: > 0 thì không xóa khóa khi hủy lô. / [EN] Classes using a course.
 * @req T
 */
export async function courseClassCount(db: DbClient | TxClient, courseId: string): Promise<number> {
  return repo.countClassesOfCourse(db, courseId);
}

/**
 * [VI] Hủy lô: xóa lớp tạo từ file nếu vẫn đang tuyển và chưa có HV nào (cả HV đã rời). Xóa buổi, phân công GV, lịch
 *      tuần theo.
 * [EN] Undo: deletes an imported class if it is still recruiting and never had a student. Sessions, teacher
 *      assignments and weekly slots go with it.
 * @req T
 */
export async function deleteImportedClass(
  tx: TxClient,
  classId: string,
): Promise<"deleted" | "in_use" | "missing"> {
  const row = await repo.findClass(tx, classId);
  if (!row) return "missing";
  if (row.status !== "RECRUITING" || (await repo.countEnrollmentsOfClass(tx, classId)) > 0) {
    return "in_use";
  }
  await dropClassSessions(tx, { classId });
  await repo.deleteClass(tx, classId);
  return "deleted";
}

/**
 * [VI] Hủy lô: xóa lượt học tạo từ file và trả chỗ, nếu HV vẫn đang học lớp đó. Người gọi xóa khoản thu chưa đóng và
 *      kiểm điểm danh trước.
 * [EN] Undo: deletes an imported enrollment and frees the seat while it is still active. Callers delete unpaid
 *      charges and check attendance first.
 * @req T
 */
export async function deleteImportedEnrollment(
  tx: TxClient,
  enrollmentId: string,
): Promise<"deleted" | "in_use" | "missing"> {
  const row = await repo.findEnrollment(tx, enrollmentId);
  if (!row) return "missing";
  if (row.status !== "ACTIVE") return "in_use";
  await repo.deleteEnrollment(tx, enrollmentId);
  await repo.freeSeat(tx, row.classId);
  return "deleted";
}

/**
 * [VI] Lớp và HV của một lượt học (hủy lô kiểm điểm danh). / [EN] The class and student of an enrollment.
 * @req T
 */
export async function enrollmentRef(
  db: DbClient | TxClient,
  enrollmentId: string,
): Promise<{ classId: string; studentId: string } | null> {
  const row = await repo.findEnrollment(db, enrollmentId);
  return row ? { classId: row.classId, studentId: row.studentId } : null;
}
