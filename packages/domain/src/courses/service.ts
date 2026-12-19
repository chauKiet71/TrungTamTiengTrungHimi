/**
 * [VI] Use case khóa học (3D, G2-03): Chủ TT và Giáo vụ tạo, sửa, ẩn khóa (quyền `class.manage`, cùng quyền tạo lớp).
 *      Bảng giá (giá + đơn vị) chỉ Chủ TT sửa (I.1, G2-12): Giáo vụ tạo khóa chưa có giá, sửa khóa thì giá giữ nguyên.
 *      courses ở tầng 0 cùng accounts nên không gọi accounts: người thao tác truyền vào theo kiểu cấu trúc
 *      `CourseSession` (phiên đăng nhập của accounts khớp kiểu này). Module classes đọc khóa qua `courseBriefs`.
 * [EN] Course use cases (3D, G2-03): owners and staff create, edit and archive courses (permission `class.manage`, the
 *      same as creating classes). Only owners edit the price table (price + unit, I.1, G2-12): staff create unpriced
 *      courses and their edits keep the price. courses sits in tier 0 with accounts, so it never calls accounts: the acting user is
 *      passed as the structural `CourseSession` (the accounts session matches it). The classes module reads courses
 *      through `courseBriefs`.
 * @req 3D, I.1, 7
 * @see ADR-0002
 */
import { recordAudit } from "@ttt/audit";
import { can, type Grant } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { isUniqueViolation, type DbClient, type Transact, type TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import {
  normalizeCourseCode,
  parseCourse,
  parseCoursePrice,
  suggestedClassFee,
  type CourseData,
  type CourseInput,
  type CourseLevelId,
  type FieldIssue,
  type PriceUnitId,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface CoursesDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/**
 * [VI] Người thao tác (khớp `SessionView` của accounts mà không phải import accounts).
 * [EN] The acting user (matches the accounts `SessionView` without importing accounts).
 */
export interface CourseSession {
  user: { id: string; roles: readonly Role[]; grants: readonly Grant[] };
}

/** [VI] Một khóa học. / [EN] One course. */
export interface CourseView {
  id: string;
  code: string;
  name: string;
  level: CourseLevelId | null;
  sessionCount: number;
  sessionMinutes: number;
  tuitionVnd: number | null;
  priceUnit: PriceUnitId;
  description: string | null;
  archived: boolean;
  updatedAt: Date;
}

const CourseId = z.uuid();

const mayManage = (session: CourseSession) =>
  can(
    { userId: session.user.id, grants: session.user.grants, recentTwoFactor: false },
    "class.manage",
  ).allowed;

/**
 * [VI] Bảng giá chỉ Chủ TT sửa (I.1, G2-12): cùng quyền với cài đặt học phí.
 * [EN] Only owners edit the price table (I.1, G2-12): the same permission as tuition settings.
 */
const mayPrice = (session: CourseSession) =>
  can(
    { userId: session.user.id, grants: session.user.grants, recentTwoFactor: false },
    "tuitionSettings.update",
  ).allowed;

const auditActor = (session: CourseSession) => {
  const role = session.user.roles[0];
  if (!role) throw new Error("[courses] phiên không có vai trò / session without a role");
  return { kind: "user" as const, userId: session.user.id, role };
};

const toView = (row: NonNullable<Awaited<ReturnType<typeof repo.findCourse>>>): CourseView => ({
  id: row.id,
  code: row.code,
  name: row.name,
  level: row.level,
  sessionCount: row.sessionCount,
  sessionMinutes: row.sessionMinutes,
  tuitionVnd: row.tuitionVnd,
  priceUnit: row.priceUnit,
  description: row.description,
  archived: row.archivedAt !== null,
  updatedAt: row.updatedAt,
});

/**
 * [VI] Danh sách khóa cho admin. / [EN] The course list for admins.
 * @req 3D
 */
export async function listCourses(
  deps: CoursesDeps,
  session: CourseSession,
  filter: { includeArchived?: boolean } = {},
): Promise<{ ok: true; courses: CourseView[] } | { ok: false; reason: "forbidden" }> {
  if (!mayManage(session)) return { ok: false, reason: "forbidden" };
  const rows = await repo.listCourses(deps.db, { includeArchived: filter.includeArchived ?? true });
  return { ok: true, courses: rows.map(toView) };
}

/** [VI] Kết quả lưu khóa. / [EN] Save outcome. */
export type SaveCourseResult =
  | { ok: true; courseId: string }
  | { ok: false; reason: "forbidden" | "not_found" | "code_taken" }
  | { ok: false; reason: "invalid"; errors: Record<string, FieldIssue> };

/**
 * [VI] Tạo khóa học, ghi audit `course.created`. Mã trùng thì báo `code_taken`.
 * [EN] Creates a course and audits `course.created`. A duplicate code gives `code_taken`.
 * @req 3D
 */
export async function createCourse(
  deps: CoursesDeps,
  session: CourseSession,
  input: CourseInput,
): Promise<SaveCourseResult> {
  if (!mayManage(session)) return { ok: false, reason: "forbidden" };
  const parsed = parseCourse(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  // [VI] Giáo vụ tạo khóa chưa có giá; Chủ TT đặt ở bảng giá. / [EN] Staff create unpriced courses; owners price them.
  const data: CourseData = mayPrice(session)
    ? parsed.value
    : { ...parsed.value, tuitionVnd: null, priceUnit: "COURSE" };
  try {
    return await deps.transact(async (tx) => {
      const { id } = await repo.insertCourse(tx, { ...data, createdById: session.user.id });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "course.created",
        resource: { type: "Course", id },
      });
      return { ok: true as const, courseId: id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "code_taken" };
    throw error;
  }
}

/**
 * [VI] Sửa khóa học, audit chỉ ghi tên các ô đã đổi. Lớp đã mở giữ số buổi đã chốt lúc tạo (G2-05 đọc từ lớp).
 * [EN] Edits a course; the audit lists changed field names only. Existing classes keep their own schedule (G2-05
 *      reads it from the class).
 * @req 3D
 */
export async function updateCourse(
  deps: CoursesDeps,
  session: CourseSession,
  courseId: string,
  input: CourseInput,
): Promise<SaveCourseResult> {
  if (!mayManage(session)) return { ok: false, reason: "forbidden" };
  if (!CourseId.safeParse(courseId).success) return { ok: false, reason: "not_found" };
  const parsed = parseCourse(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  try {
    return await deps.transact(async (tx) => {
      const before = await repo.findCourse(tx, courseId);
      if (!before) return { ok: false as const, reason: "not_found" as const };
      // [VI] Giáo vụ sửa khóa thì giá giữ nguyên. / [EN] Staff edits keep the price as it was.
      const data: CourseData = mayPrice(session)
        ? parsed.value
        : { ...parsed.value, tuitionVnd: before.tuitionVnd, priceUnit: before.priceUnit };
      const fields = (Object.keys(data) as (keyof CourseData)[]).filter(
        (key) => before[key] !== data[key],
      );
      if (fields.length === 0) return { ok: true as const, courseId };
      await repo.updateCourse(tx, courseId, data);
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "course.updated",
        resource: { type: "Course", id: courseId },
        metadata: { fields },
      });
      return { ok: true as const, courseId };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "code_taken" };
    throw error;
  }
}

/**
 * [VI] Chủ TT đặt giá và đơn vị giá của một khóa ở bảng giá. Chỉ áp cho lớp và khoản thu tạo sau; audit
 *      `course.priceUpdated` kèm giá cũ, giá mới.
 * [EN] An owner sets a course price and unit in the price table. Only affects classes and charges created later;
 *      audits `course.priceUpdated` with the old and new price.
 * @req I.1
 */
export async function setCoursePrice(
  deps: CoursesDeps,
  session: CourseSession,
  courseId: string,
  input: { tuition: string; priceUnit: string },
): Promise<SaveCourseResult> {
  if (!mayPrice(session)) return { ok: false, reason: "forbidden" };
  if (!CourseId.safeParse(courseId).success) return { ok: false, reason: "not_found" };
  const parsed = parseCoursePrice(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  return deps.transact(async (tx) => {
    const before = await repo.findCourse(tx, courseId);
    if (!before) return { ok: false as const, reason: "not_found" as const };
    if (
      before.tuitionVnd === parsed.value.tuitionVnd &&
      before.priceUnit === parsed.value.priceUnit
    ) {
      return { ok: true as const, courseId };
    }
    await repo.setPrice(tx, courseId, parsed.value);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "course.priceUpdated",
      resource: { type: "Course", id: courseId },
      metadata: {
        priceVnd: parsed.value.tuitionVnd,
        priceUnit: parsed.value.priceUnit,
        previousPriceVnd: before.tuitionVnd,
        previousPriceUnit: before.priceUnit,
      },
    });
    return { ok: true as const, courseId };
  });
}

/**
 * [VI] Ẩn khóa (không cho tạo lớp mới) hoặc dùng lại. Lớp đang có vẫn chạy bình thường.
 * [EN] Archives a course (no new classes) or restores it. Existing classes carry on.
 * @req 3D
 */
export async function setCourseArchived(
  deps: CoursesDeps,
  session: CourseSession,
  courseId: string,
  archived: boolean,
): Promise<{ ok: true } | { ok: false; reason: "forbidden" | "not_found" }> {
  if (!mayManage(session)) return { ok: false, reason: "forbidden" };
  if (!CourseId.safeParse(courseId).success) return { ok: false, reason: "not_found" };
  return deps.transact(async (tx) => {
    const before = await repo.findCourse(tx, courseId);
    if (!before) return { ok: false as const, reason: "not_found" as const };
    if ((before.archivedAt !== null) === archived) return { ok: true as const };
    await repo.setArchived(tx, courseId, archived ? deps.now() : null);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: archived ? "course.archived" : "course.restored",
      resource: { type: "Course", id: courseId },
    });
    return { ok: true as const };
  });
}

/** [VI] Khóa học tối thiểu cho module classes. / [EN] A minimal course for the classes module. */
export interface CourseBrief {
  id: string;
  code: string;
  name: string;
  level: CourseLevelId | null;
  sessionCount: number;
  sessionMinutes: number;
  tuitionVnd: number | null;
  priceUnit: PriceUnitId;
  /** [VI] Học phí gợi ý cho một lớp theo bảng giá (G2-12). / [EN] Suggested class fee from the price table (G2-12). */
  suggestedFeeVnd: number | null;
  archived: boolean;
}

const toBrief = (row: CourseView): CourseBrief => ({
  id: row.id,
  code: row.code,
  name: row.name,
  level: row.level,
  sessionCount: row.sessionCount,
  sessionMinutes: row.sessionMinutes,
  tuitionVnd: row.tuitionVnd,
  priceUnit: row.priceUnit,
  suggestedFeeVnd: suggestedClassFee(row),
  archived: row.archived,
});

/**
 * [VI] Nhiều khóa theo id (classes hiện tên khóa). Hàm nhận DB: module gọi tự kiểm quyền.
 * [EN] Several courses by id (classes shows course names). Takes the DB: the caller checks permissions.
 * @req 3D
 */
export async function courseBriefs(
  db: repo.CoursesDb,
  ids: readonly string[],
): Promise<Map<string, CourseBrief>> {
  if (ids.length === 0) return new Map();
  const rows = await repo.findCourses(db, [...new Set(ids)]);
  return new Map(rows.map((row) => [row.id, toBrief(toView(row))]));
}

/**
 * [VI] Các khóa còn dùng, để chọn khi tạo lớp. / [EN] Active courses, to pick when creating a class.
 * @req 3D
 */
export async function activeCourseBriefs(db: repo.CoursesDb): Promise<CourseBrief[]> {
  const rows = await repo.listCourses(db, { includeArchived: false });
  return rows.map((row) => toBrief(toView(row)));
}

/**
 * [VI] Mã khóa đã có chưa (G2-22: dòng khóa trùng mã thì bỏ qua). Mã so theo dạng chuẩn hóa.
 * [EN] Whether a course code exists (G2-22: rows with an existing code are skipped). Codes compare normalised.
 * @req T
 */
export async function courseIdByCode(
  db: DbClient | TxClient,
  code: string,
): Promise<{ id: string; archived: boolean } | null> {
  const row = await repo.findCourseByCode(db, normalizeCourseCode(code));
  return row ? { id: row.id, archived: row.archivedAt !== null } : null;
}

/**
 * [VI] Hủy lô nhập: xóa khóa đã tạo từ file. Người gọi kiểm trước là chưa có lớp nào dùng khóa.
 * [EN] Import undo: deletes a course created from a file. Callers first check no class uses it.
 * @req T
 */
export async function deleteImportedCourse(tx: TxClient, courseId: string): Promise<void> {
  await repo.deleteCourse(tx, courseId);
}
