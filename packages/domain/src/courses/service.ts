/**
 * [VI] Use case khóa học (3D, G2-03): Chủ TT và Giáo vụ tạo, sửa, ẩn khóa (quyền `class.manage`, cùng quyền tạo lớp).
 *      courses ở tầng 0 cùng accounts nên không gọi accounts: người thao tác truyền vào theo kiểu cấu trúc
 *      `CourseSession` (phiên đăng nhập của accounts khớp kiểu này). Module classes đọc khóa qua `courseBriefs`.
 * [EN] Course use cases (3D, G2-03): owners and staff create, edit and archive courses (permission `class.manage`, the
 *      same as creating classes). courses sits in tier 0 with accounts, so it never calls accounts: the acting user is
 *      passed as the structural `CourseSession` (the accounts session matches it). The classes module reads courses
 *      through `courseBriefs`.
 * @req 3D, 7
 * @see ADR-0002
 */
import { recordAudit } from "@ttt/audit";
import { can, type Grant } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { isUniqueViolation, type DbClient, type Transact } from "../kernel/runtime";
import * as repo from "./repo";
import {
  parseCourse,
  type CourseData,
  type CourseInput,
  type CourseLevelId,
  type FieldIssue,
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
  try {
    return await deps.transact(async (tx) => {
      const { id } = await repo.insertCourse(tx, { ...parsed.value, createdById: session.user.id });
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
      const fields = (Object.keys(parsed.value) as (keyof CourseData)[]).filter(
        (key) => before[key] !== parsed.value[key],
      );
      if (fields.length === 0) return { ok: true as const, courseId };
      await repo.updateCourse(tx, courseId, parsed.value);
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
