/**
 * [VI] Use case lớp học (3D, Q, G2-03). Chỉ admin (Chủ TT, Giáo vụ) tạo lớp, sửa lớp, gán GV, thêm và rút HV; GV và HV
 *      gọi vào đều nhận "forbidden" (ma trận mục 7). Vòng đời lớp: Đang tuyển → Đang học (đủ sĩ số tối thiểu và có GV)
 *      → Đã kết thúc; lớp chưa mở và không còn HV thì hủy được. Mọi thay đổi ghi audit và phát sự kiện outbox trong cùng
 *      transaction (ADR-0003): chat đồng bộ nhóm lớp, tuition sinh học phí khi lớp mở (G2-07).
 *      Chuyển lớp và bảo lưu (cần số buổi đã học và phần tiền) làm ở G2-21, vẫn đi qua module này.
 * [EN] Class use cases (3D, Q, G2-03). Only admins (owners, staff) create and edit classes, assign teachers, add and
 *      remove students; teachers and students get "forbidden" (section 7 matrix). Lifecycle: recruiting → active
 *      (minimum size and a teacher) → ended; a class never opened and with no students can be cancelled. Every change
 *      is audited and emits outbox events in the same transaction (ADR-0003): chat syncs the class group, tuition bills
 *      when the class opens (G2-07). Transfers and reservations (needing sessions attended and money) come in G2-21,
 *      still through this module.
 * @req 3D, Q, 5, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { can, type Action, type PolicyContext } from "@ttt/policy";
import { toSearchText, type Role } from "@ttt/shared";
import { z } from "zod";
import { branchOptions, toActor, type BranchOption, type SessionView } from "../accounts";
import { activeCourseBriefs, courseBriefs, type CourseBrief } from "../courses";
import { isUniqueViolation, type DbClient, type Transact } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import {
  dropClassSessions,
  previewClassClashes,
  previewTeacherClashes,
  setClassTeacher,
  syncClassSessions,
  type ClassPlan,
} from "../schedule";
import {
  searchStudentBriefs,
  studentBriefs,
  studentIdOfUser,
  type StudentBrief,
} from "../students";
import {
  activeTeacherBriefs,
  teacherBriefs,
  teacherIdOfUser,
  type TeacherBrief,
} from "../teachers";
import { emitClassEvent, isoDay } from "./events";
import * as repo from "./repo";
import { describeClashes, type ClashView } from "./schedule-service";
import {
  CLASS_STATUSES,
  CLASSES_PAGE_SIZE,
  lockedFields,
  openBlockers,
  parseClass,
  type ClassData,
  type ClassInput,
  type ClassModeId,
  type ClassStatusId,
  type FieldIssue,
  type LeaveReasonId,
  type LeftReasonId,
  type OpenBlocker,
  type SlotData,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface ClassesDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/** [VI] Khóa học gắn với lớp. / [EN] The course of a class. */
export type ClassCourseView = Pick<
  CourseBrief,
  "id" | "code" | "name" | "sessionCount" | "sessionMinutes" | "archived"
>;

/** [VI] GV gắn với lớp. / [EN] The teacher of a class. */
export type ClassTeacherView = Pick<TeacherBrief, "id" | "fullName" | "status">;

/** [VI] Một dòng danh sách lớp. / [EN] One class list row. */
export interface ClassRow {
  id: string;
  name: string;
  status: ClassStatusId;
  mode: ClassModeId;
  room: string | null;
  course: ClassCourseView | null;
  startsOn: Date;
  endsOn: Date;
  minStudents: number;
  maxStudents: number;
  enrolledCount: number;
  slots: SlotData[];
  teacher: ClassTeacherView | null;
}

const Uuid = z.uuid();

/** [VI] Tên ô trên form khác tên trường dữ liệu. / [EN] Form field names that differ from data keys. */
const INPUT_KEY: Partial<Record<keyof ClassData, string>> = { tuitionVnd: "tuition" };
const OPEN_STATUSES: readonly ClassStatusId[] = ["RECRUITING", "ACTIVE"];

// [VI] G2-05: đổi một trong các ô này thì phải sinh lại buổi học. / [EN] G2-05: changing these re-plans sessions.
const SCHEDULE_FIELDS: readonly (keyof ClassData)[] = [
  "courseId",
  "mode",
  "room",
  "startsOn",
  "endsOn",
  "slots",
];

/** [VI] Lịch lớp đưa cho schedule (G2-05). / [EN] The class schedule handed to schedule (G2-05). */
function planOf<Id extends string | null>(
  classId: Id,
  data: Pick<ClassData, "slots" | "startsOn" | "endsOn" | "mode" | "room">,
  sessionCount: number,
  teacherId: string | null,
): ClassPlan & { classId: Id } {
  return {
    classId,
    slots: data.slots,
    startsOn: data.startsOn,
    endsOn: data.endsOn,
    sessionCount,
    teacherId,
    online: data.mode === "ONLINE",
    room: data.room,
  };
}

function primaryRole(session: SessionView): Role {
  const role = session.user.roles[0];
  if (!role) throw new Error("[classes] phiên không có vai trò / session without a role");
  return role;
}

const auditActor = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: primaryRole(session),
});

function allows(
  deps: Pick<ClassesDeps, "now">,
  session: SessionView,
  action: Action,
  context: PolicyContext = {},
): boolean {
  return can(toActor(session, deps.now()), action, context).allowed;
}

const mayManage = (deps: ClassesDeps, session: SessionView) =>
  allows(deps, session, "class.manage");

const toCourseView = (course: CourseBrief | undefined): ClassCourseView | null =>
  course
    ? {
        id: course.id,
        code: course.code,
        name: course.name,
        sessionCount: course.sessionCount,
        sessionMinutes: course.sessionMinutes,
        archived: course.archived,
      }
    : null;

const toTeacherView = (teacher: TeacherBrief | undefined): ClassTeacherView | null =>
  teacher ? { id: teacher.id, fullName: teacher.fullName, status: teacher.status } : null;

/** [VI] Dựng các dòng lớp kèm tên khóa và GV. / [EN] Builds class rows with course and teacher names. */
async function toRows(db: DbClient, rows: readonly repo.ClassRow[]): Promise<ClassRow[]> {
  const [courses, teachers] = await Promise.all([
    courseBriefs(
      db,
      rows.map((row) => row.courseId),
    ),
    teacherBriefs(
      db,
      rows.flatMap((row) => row.teachers.map((teacher) => teacher.teacherId)),
    ),
  ]);
  return rows.map((row) => {
    const current = row.teachers[0];
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      mode: row.mode,
      room: row.room,
      course: toCourseView(courses.get(row.courseId)),
      startsOn: row.startsOn,
      endsOn: row.endsOn,
      minStudents: row.minStudents,
      maxStudents: row.maxStudents,
      enrolledCount: row.enrolledCount,
      slots: row.slots,
      teacher: current ? toTeacherView(teachers.get(current.teacherId)) : null,
    };
  });
}

/** [VI] Kết quả danh sách lớp. / [EN] Class list outcome. */
export type ClassListResult =
  | {
      ok: true;
      rows: ClassRow[];
      total: number;
      page: number;
      pageCount: number;
      countByStatus: Record<ClassStatusId, number>;
      courses: CourseBrief[];
    }
  | { ok: false; reason: "forbidden" };

/**
 * [VI] Danh sách lớp cho admin: lọc trạng thái, khóa học, tìm tên không dấu, 25 lớp/trang.
 * [EN] The class list for admins: status and course filters, accent-free name search, 25 per page.
 * @req 3D
 */
export async function listClasses(
  deps: ClassesDeps,
  session: SessionView,
  filter: { status?: string; courseId?: string; search?: string; page?: number },
): Promise<ClassListResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  const status = CLASS_STATUSES.find((item) => item === filter.status);
  const courseId =
    filter.courseId && Uuid.safeParse(filter.courseId).success ? filter.courseId : undefined;
  const search = toSearchText(filter.search ?? "").slice(0, 80) || undefined;
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const [[rows, total], counts, courses] = await Promise.all([
    repo.listClasses(deps.db, {
      status,
      courseId,
      search,
      skip: (page - 1) * CLASSES_PAGE_SIZE,
      take: CLASSES_PAGE_SIZE,
    }),
    repo.countClassesByStatus(deps.db),
    activeCourseBriefs(deps.db),
  ]);
  const countByStatus: Record<ClassStatusId, number> = {
    RECRUITING: 0,
    ACTIVE: 0,
    ENDED: 0,
    CANCELLED: 0,
  };
  for (const row of counts) countByStatus[row.status] = row._count._all;
  return {
    ok: true,
    rows: await toRows(deps.db, rows),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / CLASSES_PAGE_SIZE)),
    countByStatus,
    courses,
  };
}

/** [VI] Dữ liệu cho form lớp. / [EN] Data for the class form. */
export interface ClassFormData {
  courses: CourseBrief[];
  teachers: TeacherBrief[];
  branches: BranchOption[];
  today: Date;
}

/** [VI] Kết quả lấy dữ liệu form. / [EN] Form data outcome. */
export type ClassFormOptions = ({ ok: true } & ClassFormData) | { ok: false; reason: "forbidden" };

/**
 * [VI] Khóa còn dùng, GV đang dạy, các cơ sở: để điền form tạo/sửa lớp.
 * [EN] Active courses, active teachers and branches: to fill the create/edit class form.
 * @req 3D
 */
export async function classFormOptions(
  deps: ClassesDeps,
  session: SessionView,
): Promise<ClassFormOptions> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  const [courses, teachers, branches] = await Promise.all([
    activeCourseBriefs(deps.db),
    activeTeacherBriefs(deps.db),
    branchOptions(deps.db),
  ]);
  return { ok: true, courses, teachers, branches, today: vnToday(deps.now()) };
}

/** [VI] Một HV trong lớp. / [EN] One student in a class. */
export interface RosterEntry {
  enrollmentId: string;
  studentId: string;
  code: string;
  fullName: string;
  level: StudentBrief["level"];
  studentStatus: StudentBrief["status"];
  joinedOn: Date;
}

/** [VI] Một HV đã rời lớp. / [EN] One student who left the class. */
export interface FormerEntry extends RosterEntry {
  leftOn: Date | null;
  leftReason: LeftReasonId | null;
}

/** [VI] Một lần phụ trách lớp. / [EN] One teaching assignment. */
export interface TeacherHistoryEntry {
  teacher: ClassTeacherView | null;
  assignedAt: Date;
  unassignedAt: Date | null;
}

/** [VI] Chi tiết lớp cho admin. / [EN] Class detail for admins. */
export interface ClassDetailView extends ClassRow {
  tuitionVnd: number;
  note: string | null;
  openedOn: Date | null;
  endedOn: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  teacherAssignedAt: Date | null;
  teacherHistory: TeacherHistoryEntry[];
  students: RosterEntry[];
  formerStudents: FormerEntry[];
  openBlockers: OpenBlocker[];
  lockedFields: readonly (keyof ClassData)[];
}

/** [VI] Kết quả xem lớp. / [EN] Class detail outcome. */
export type ClassDetailResult =
  { ok: true; detail: ClassDetailView } | { ok: false; reason: "forbidden" | "not_found" };

/**
 * [VI] Chi tiết một lớp cho admin: thông tin, GV hiện tại và lịch sử GV, HV đang học và đã rời, điều còn thiếu để mở.
 * [EN] One class for admins: details, the current teacher and history, current and former students, and what is
 *      missing to open it.
 * @req 3D, Q
 */
export async function classDetail(
  deps: ClassesDeps,
  session: SessionView,
  classId: string,
): Promise<ClassDetailResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(classId).success) return { ok: false, reason: "not_found" };
  const row = await repo.findClass(deps.db, classId);
  if (!row) return { ok: false, reason: "not_found" };
  const [[base], history, enrollments] = await Promise.all([
    toRows(deps.db, [row]),
    repo.listClassTeachers(deps.db, classId),
    repo.listEnrollments(deps.db, classId),
  ]);
  if (!base) return { ok: false, reason: "not_found" };
  const [teachers, students] = await Promise.all([
    teacherBriefs(
      deps.db,
      history.map((item) => item.teacherId),
    ),
    studentBriefs(
      deps.db,
      enrollments.map((item) => item.studentId),
    ),
  ]);
  const toEntry = (item: (typeof enrollments)[number]): RosterEntry | null => {
    const student = students.get(item.studentId);
    if (!student) return null;
    return {
      enrollmentId: item.id,
      studentId: item.studentId,
      code: student.code,
      fullName: student.fullName,
      level: student.level,
      studentStatus: student.status,
      joinedOn: item.joinedOn,
    };
  };
  const current = row.teachers[0];
  const currentTeacher = current ? teachers.get(current.teacherId) : undefined;
  return {
    ok: true,
    detail: {
      ...base,
      tuitionVnd: row.tuitionVnd,
      note: row.note,
      openedOn: row.openedOn,
      endedOn: row.endedOn,
      cancelledAt: row.cancelledAt,
      createdAt: row.createdAt,
      teacherAssignedAt: current?.assignedAt ?? null,
      teacherHistory: history.map((item) => ({
        teacher: toTeacherView(teachers.get(item.teacherId)),
        assignedAt: item.assignedAt,
        unassignedAt: item.unassignedAt,
      })),
      students: enrollments
        .filter((item) => item.status === "ACTIVE")
        .flatMap((item) => toEntry(item) ?? []),
      formerStudents: enrollments
        .filter((item) => item.status === "REMOVED")
        .flatMap((item) => {
          const entry = toEntry(item);
          return entry ? [{ ...entry, leftOn: item.leftOn, leftReason: item.leftReason }] : [];
        }),
      openBlockers: openBlockers({
        status: row.status,
        hasActiveTeacher: currentTeacher?.status === "ACTIVE",
        enrolledCount: row.enrolledCount,
        minStudents: row.minStudents,
      }),
      lockedFields: lockedFields(row.status),
    },
  };
}

/** [VI] Kết quả lưu lớp. / [EN] Save outcome. */
export type SaveClassResult =
  | { ok: true; classId: string }
  | { ok: false; reason: "forbidden" | "not_found" | "conflict" }
  | { ok: false; reason: "clashes"; clashes: ClashView[] }
  | { ok: false; reason: "invalid"; errors: Record<string, FieldIssue> };

/** [VI] Chọn cơ sở cho lớp. / [EN] Picks the branch of a class. */
async function pickBranch(
  deps: ClassesDeps,
  session: SessionView,
  requested: string | undefined,
): Promise<string | null> {
  const branches = await branchOptions(deps.db);
  if (requested) return branches.find((branch) => branch.id === requested)?.id ?? null;
  const own = session.user.grants.find((grant) => grant.branchId !== null)?.branchId;
  if (own) return branches.find((branch) => branch.id === own)?.id ?? null;
  return branches.length === 1 ? (branches[0]?.id ?? null) : null;
}

/**
 * [VI] Tạo lớp (chỉ admin). Lớp bắt đầu ở "Đang tuyển"; có chọn GV thì gán luôn. Phát `class.created` (và
 *      `class.teacherAssigned`), ghi audit `class.created`.
 * [EN] Creates a class (admins only). It starts as recruiting; a chosen teacher is assigned at once. Emits
 *      `class.created` (and `class.teacherAssigned`) and audits `class.created`.
 * @req 3D, Q
 */
export async function createClass(
  deps: ClassesDeps,
  session: SessionView,
  input: ClassInput & { teacherId?: string; branchId?: string; acceptClashes?: boolean },
): Promise<SaveClassResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  const now = deps.now();
  const parsed = parseClass(input, vnToday(now));
  const errors: Record<string, FieldIssue> = parsed.ok ? {} : { ...parsed.errors };

  const branchId = await pickBranch(deps, session, input.branchId?.trim() || undefined);
  if (!branchId) errors.branchId = "required";
  let course: CourseBrief | undefined;
  if (parsed.ok) {
    course = (await courseBriefs(deps.db, [parsed.value.courseId])).get(parsed.value.courseId);
    if (!course || course.archived) errors.courseId = "unavailable";
  }
  const teacherId = input.teacherId?.trim() || undefined;
  let teacher: TeacherBrief | undefined;
  if (teacherId) {
    teacher = Uuid.safeParse(teacherId).success
      ? (await teacherBriefs(deps.db, [teacherId])).get(teacherId)
      : undefined;
    if (teacher?.status !== "ACTIVE") errors.teacherId = "unavailable";
  }
  if (!parsed.ok || !branchId || !course || Object.keys(errors).length > 0) {
    return { ok: false, reason: "invalid", errors };
  }

  const data = parsed.value;
  // [VI] G2-05: trùng GV/phòng với lớp khác thì cảnh báo trước, người dùng bấm "Vẫn lưu" mới lưu.
  // [EN] G2-05: warn about teacher/room clashes with other classes first; saving needs "Save anyway".
  const plan = planOf(null, data, course.sessionCount, teacher?.id ?? null);
  if (!input.acceptClashes) {
    const clashes = await previewClassClashes(deps.db, plan, now);
    if (clashes.length > 0) {
      return { ok: false, reason: "clashes", clashes: await describeClashes(deps.db, clashes) };
    }
  }
  return deps.transact(async (tx) => {
    const { id } = await repo.insertClass(tx, { ...data, branchId, createdById: session.user.id });
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "class.created",
      resource: { type: "Class", id },
      branchId,
      metadata: { courseId: data.courseId, teacherId: teacher?.id ?? null },
    });
    await emitClassEvent(tx, {
      type: "class.created",
      aggregateId: id,
      payload: { classId: id, courseId: data.courseId, branchId },
      actorUserId: session.user.id,
      at: now,
    });
    if (teacher) {
      await repo.insertClassTeacher(tx, {
        classId: id,
        teacherId: teacher.id,
        assignedAt: now,
        assignedById: session.user.id,
      });
      await emitClassEvent(tx, {
        type: "class.teacherAssigned",
        aggregateId: id,
        payload: { classId: id, teacherId: teacher.id, userId: teacher.userId },
        actorUserId: session.user.id,
        at: now,
      });
    }
    await syncClassSessions(
      tx,
      { ...plan, classId: id },
      { now, actorUserId: session.user.id, fresh: true },
    );
    return { ok: true as const, classId: id };
  });
}

const sameSlots = (a: readonly SlotData[], b: readonly SlotData[]) =>
  JSON.stringify(a) === JSON.stringify(b);

const sameValue = (a: unknown, b: unknown) =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;

/** [VI] Lớp để sửa. / [EN] A class for the edit form. */
export type ClassEditResult =
  | { ok: true; detail: ClassDetailView; options: ClassFormData }
  | { ok: false; reason: "forbidden" | "not_found" };

/**
 * [VI] Lớp kèm dữ liệu form để sửa. / [EN] A class with the form data, for editing.
 * @req 3D
 */
export async function classForEdit(
  deps: ClassesDeps,
  session: SessionView,
  classId: string,
): Promise<ClassEditResult> {
  const [detail, options] = await Promise.all([
    classDetail(deps, session, classId),
    classFormOptions(deps, session),
  ]);
  if (!detail.ok) return detail;
  if (!options.ok) return options;
  const { ok: _ok, ...data } = options;
  return { ok: true, detail: detail.detail, options: data };
}

/**
 * [VI] Sửa lớp. Ô đã khóa theo trạng thái (lockedFields) mà bị đổi thì báo "locked"; sĩ số tối đa không được thấp hơn số
 *      HV đang học. Audit `class.updated` chỉ ghi tên ô.
 * [EN] Edits a class. Changing a field locked by the status (lockedFields) reports "locked"; the maximum size never
 *      drops below the current head count. The `class.updated` audit lists field names only.
 * @req 3D
 */
export async function updateClass(
  deps: ClassesDeps,
  session: SessionView,
  classId: string,
  input: ClassInput,
  options: { acceptClashes?: boolean } = {},
): Promise<SaveClassResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(classId).success) return { ok: false, reason: "not_found" };
  const now = deps.now();
  const before = await repo.findClass(deps.db, classId);
  if (!before) return { ok: false, reason: "not_found" };
  const locked = lockedFields(before.status);
  // [VI] Lớp đang học có thể đã bắt đầu hơn một năm: ngày bắt đầu đã khóa mà giữ nguyên thì lấy chính ngày đó làm mốc
  //      kiểm, để không báo "quá xa trong quá khứ".
  // [EN] An active class may have started over a year ago: when the locked start date is unchanged, check against that
  //      date so it is not reported as "too far in the past".
  const keepsStart = input.startsOn.trim() === isoDay(before.startsOn);
  const reference = keepsStart ? before.startsOn : vnToday(now);
  const parsed = parseClass(input, reference);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const data = parsed.value;
  const errors: Record<string, FieldIssue> = {};

  const changed = (Object.keys(data) as (keyof ClassData)[]).filter((key) =>
    key === "slots" ? !sameSlots(data.slots, before.slots) : !sameValue(data[key], before[key]),
  );
  for (const key of changed) if (locked.includes(key)) errors[INPUT_KEY[key] ?? key] = "locked";
  if (data.maxStudents < before.enrolledCount) errors.maxStudents = "below_enrolled";
  if (changed.includes("courseId")) {
    const course = (await courseBriefs(deps.db, [data.courseId])).get(data.courseId);
    if (!course || course.archived) errors.courseId = "unavailable";
  }
  if (Object.keys(errors).length > 0) return { ok: false, reason: "invalid", errors };
  if (changed.length === 0) return { ok: true, classId };

  // [VI] G2-05: đổi lịch, ngày, phòng, hình thức hay khóa thì sinh lại các buổi từ lúc này (buổi đã qua giữ nguyên).
  // [EN] G2-05: schedule, date, room, mode or course changes re-plan sessions from now on (past ones stay).
  let plan: (ClassPlan & { classId: string }) | null = null;
  if (changed.some((key) => SCHEDULE_FIELDS.includes(key))) {
    const course = (await courseBriefs(deps.db, [data.courseId])).get(data.courseId);
    if (course) {
      plan = planOf(classId, data, course.sessionCount, before.teachers[0]?.teacherId ?? null);
      if (!options.acceptClashes) {
        const clashes = await previewClassClashes(deps.db, plan, now);
        if (clashes.length > 0) {
          return { ok: false, reason: "clashes", clashes: await describeClashes(deps.db, clashes) };
        }
      }
    }
  }

  const { slots, ...fields } = data;
  const patch: Partial<Omit<ClassData, "slots">> = Object.fromEntries(
    changed.filter((key) => key !== "slots").map((key) => [key, fields[key]]),
  );
  return deps.transact(async (tx) => {
    const saved = await repo.updateClass(
      tx,
      classId,
      before.status,
      patch,
      changed.includes("slots") ? slots : undefined,
    );
    if (!saved) return { ok: false as const, reason: "conflict" as const };
    if (plan) await syncClassSessions(tx, plan, { now, actorUserId: session.user.id });
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "class.updated",
      resource: { type: "Class", id: classId },
      branchId: before.branchId,
      metadata: { fields: changed },
    });
    return { ok: true as const, classId };
  });
}

/** [VI] Kết quả đổi trạng thái lớp. / [EN] Class status change outcome. */
export type ClassStatusResult =
  | { ok: true }
  | { ok: false; reason: "forbidden" | "not_found" | "conflict" | "has_students" }
  | { ok: false; reason: "blocked"; blockers: OpenBlocker[] };

/**
 * [VI] Mở lớp (Đang tuyển → Đang học) khi có GV đang dạy và đủ sĩ số tối thiểu (Q). Phát `class.opened`: tuition sinh
 *      học phí cho các HV (G2-07).
 * [EN] Opens a class (recruiting → active) once it has an active teacher and the minimum size (Q). Emits
 *      `class.opened`: tuition bills its students (G2-07).
 * @req Q, 3D, I.2
 */
export async function openClass(
  deps: ClassesDeps,
  session: SessionView,
  classId: string,
): Promise<ClassStatusResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(classId).success) return { ok: false, reason: "not_found" };
  const now = deps.now();
  const today = vnToday(now);
  const row = await repo.findClass(deps.db, classId);
  if (!row) return { ok: false, reason: "not_found" };
  const current = row.teachers[0];
  const teacher = current
    ? (await teacherBriefs(deps.db, [current.teacherId])).get(current.teacherId)
    : undefined;
  const blockers = openBlockers({
    status: row.status,
    hasActiveTeacher: teacher?.status === "ACTIVE",
    enrolledCount: row.enrolledCount,
    minStudents: row.minStudents,
  });
  if (blockers.length > 0) return { ok: false, reason: "blocked", blockers };
  const course = (await courseBriefs(deps.db, [row.courseId])).get(row.courseId);
  return deps.transact(async (tx) => {
    const moved = await repo.changeStatus(tx, classId, "RECRUITING", "ACTIVE", {
      openedOn: today,
      minEnrolled: row.minStudents,
    });
    if (!moved) return { ok: false as const, reason: "conflict" as const };
    // [VI] G2-05: bảo đảm lớp mở có đủ buổi sắp tới (lớp tạo trước G2-05 chưa có buổi nào).
    // [EN] G2-05: make sure an opened class has its upcoming sessions (classes created before G2-05 have none).
    if (course) {
      await syncClassSessions(
        tx,
        planOf(classId, row, course.sessionCount, current?.teacherId ?? null),
        { now, actorUserId: session.user.id },
      );
    }
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "class.opened",
      resource: { type: "Class", id: classId },
      branchId: row.branchId,
      metadata: { enrolledCount: row.enrolledCount },
    });
    await emitClassEvent(tx, {
      type: "class.opened",
      aggregateId: classId,
      payload: { classId, openedOn: isoDay(today) },
      actorUserId: session.user.id,
      at: now,
    });
    return { ok: true as const };
  });
}

/**
 * [VI] Kết thúc lớp (Đang học → Đã kết thúc). Phát `class.ended`: nhóm chat lớp thành chỉ đọc (mục 5).
 * [EN] Ends a class (active → ended). Emits `class.ended`: the class chat becomes read-only (section 5).
 * @req 3D, 5
 */
export async function endClass(
  deps: ClassesDeps,
  session: SessionView,
  classId: string,
): Promise<ClassStatusResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(classId).success) return { ok: false, reason: "not_found" };
  const now = deps.now();
  const today = vnToday(now);
  const row = await repo.findClass(deps.db, classId);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status !== "ACTIVE") return { ok: false, reason: "conflict" };
  return deps.transact(async (tx) => {
    const moved = await repo.changeStatus(tx, classId, "ACTIVE", "ENDED", { endedOn: today });
    if (!moved) return { ok: false as const, reason: "conflict" as const };
    // [VI] G2-05: lớp kết thúc thì bỏ các buổi chưa học. / [EN] G2-05: an ended class drops its unheld sessions.
    await dropClassSessions(tx, { classId, from: now });
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "class.ended",
      resource: { type: "Class", id: classId },
      branchId: row.branchId,
    });
    await emitClassEvent(tx, {
      type: "class.ended",
      aggregateId: classId,
      payload: { classId, endedOn: isoDay(today) },
      actorUserId: session.user.id,
      at: now,
    });
    return { ok: true as const };
  });
}

/**
 * [VI] Hủy lớp chưa mở. Lớp phải không còn HV (rút HV trước, để chat và học phí nhận đủ sự kiện). GV đang gán được bỏ
 *      gán. Phát `class.cancelled`.
 * [EN] Cancels a class that never opened. It must have no students (remove them first so chat and tuition receive
 *      every event). The current teacher is unassigned. Emits `class.cancelled`.
 * @req 3D, Q
 */
export async function cancelClass(
  deps: ClassesDeps,
  session: SessionView,
  classId: string,
): Promise<ClassStatusResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(classId).success) return { ok: false, reason: "not_found" };
  const now = deps.now();
  const row = await repo.findClass(deps.db, classId);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status !== "RECRUITING") return { ok: false, reason: "conflict" };
  if (row.enrolledCount > 0) return { ok: false, reason: "has_students" };
  const current = row.teachers[0];
  const teacher = current
    ? (await teacherBriefs(deps.db, [current.teacherId])).get(current.teacherId)
    : undefined;
  return deps.transact(async (tx) => {
    const moved = await repo.changeStatus(tx, classId, "RECRUITING", "CANCELLED", {
      cancelledAt: now,
    });
    if (!moved) return { ok: false as const, reason: "conflict" as const };
    // [VI] G2-05: lớp hủy (chưa từng mở) thì bỏ mọi buổi. / [EN] G2-05: a cancelled class drops all sessions.
    await dropClassSessions(tx, { classId });
    if (current && teacher) {
      await repo.closeClassTeacher(tx, current.id, now);
      await emitClassEvent(tx, {
        type: "class.teacherUnassigned",
        aggregateId: classId,
        payload: { classId, teacherId: teacher.id, userId: teacher.userId },
        actorUserId: session.user.id,
        at: now,
      });
    }
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "class.cancelled",
      resource: { type: "Class", id: classId },
      branchId: row.branchId,
    });
    await emitClassEvent(tx, {
      type: "class.cancelled",
      aggregateId: classId,
      payload: { classId, cancelledOn: isoDay(vnToday(now)) },
      actorUserId: session.user.id,
      at: now,
    });
    return { ok: true as const };
  });
}

/** [VI] Kết quả gán/bỏ gán GV. / [EN] Teacher assignment outcome. */
export type AssignTeacherResult =
  | { ok: true; changed: boolean }
  | {
      ok: false;
      reason:
        | "forbidden"
        | "not_found"
        | "class_closed"
        | "teacher_unavailable"
        | "teacher_required"
        | "conflict";
    }
  | { ok: false; reason: "clashes"; clashes: ClashView[] };

/**
 * [VI] Gán hoặc đổi GV cho lớp đang tuyển/đang học. Đổi GV thì đóng phân công cũ (phát `class.teacherUnassigned`) rồi
 *      mở phân công mới (phát `class.teacherAssigned`), giữ lịch sử để tính lương đúng người (G6-02).
 * [EN] Assigns or changes the teacher of a recruiting/active class. A change closes the old assignment (emits
 *      `class.teacherUnassigned`) then opens the new one (emits `class.teacherAssigned`), keeping history so payroll
 *      pays the right person (G6-02).
 * @req 3D, 5
 */
export async function assignTeacher(
  deps: ClassesDeps,
  session: SessionView,
  input: { classId: string; teacherId: string; acceptClashes?: boolean },
): Promise<AssignTeacherResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(input.classId).success) return { ok: false, reason: "not_found" };
  if (!Uuid.safeParse(input.teacherId).success) {
    return { ok: false, reason: "teacher_unavailable" };
  }
  const now = deps.now();
  const row = await repo.findClass(deps.db, input.classId);
  if (!row) return { ok: false, reason: "not_found" };
  if (!OPEN_STATUSES.includes(row.status)) return { ok: false, reason: "class_closed" };
  const current = row.teachers[0];
  if (current?.teacherId === input.teacherId) return { ok: true, changed: false };
  const teachers = await teacherBriefs(deps.db, [
    input.teacherId,
    ...(current ? [current.teacherId] : []),
  ]);
  const next = teachers.get(input.teacherId);
  if (next?.status !== "ACTIVE") return { ok: false, reason: "teacher_unavailable" };
  const previous = current ? teachers.get(current.teacherId) : undefined;
  // [VI] G2-05: GV mới đã có buổi khác trùng giờ thì cảnh báo trước. / [EN] G2-05: warn if the new teacher is busy.
  if (!input.acceptClashes) {
    const clashes = await previewTeacherClashes(deps.db, {
      classId: input.classId,
      teacherId: next.id,
      now,
    });
    if (clashes.length > 0) {
      return { ok: false, reason: "clashes", clashes: await describeClashes(deps.db, clashes) };
    }
  }
  try {
    return await deps.transact(async (tx) => {
      if (current) {
        const { count } = await repo.closeClassTeacher(tx, current.id, now);
        if (count === 0) return { ok: false as const, reason: "conflict" as const };
        if (previous) {
          await emitClassEvent(tx, {
            type: "class.teacherUnassigned",
            aggregateId: input.classId,
            payload: { classId: input.classId, teacherId: previous.id, userId: previous.userId },
            actorUserId: session.user.id,
            at: now,
          });
        }
      }
      await repo.insertClassTeacher(tx, {
        classId: input.classId,
        teacherId: next.id,
        assignedAt: now,
        assignedById: session.user.id,
      });
      await setClassTeacher(tx, { classId: input.classId, teacherId: next.id, from: now });
      await emitClassEvent(tx, {
        type: "class.teacherAssigned",
        aggregateId: input.classId,
        payload: { classId: input.classId, teacherId: next.id, userId: next.userId },
        actorUserId: session.user.id,
        at: now,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "class.teacherAssigned",
        resource: { type: "Class", id: input.classId },
        branchId: row.branchId,
        metadata: { teacherId: next.id, previousTeacherId: previous?.id ?? null },
      });
      return { ok: true as const, changed: true };
    });
  } catch (error) {
    // [VI] Hai admin cùng gán một lúc: chỉ mục "một GV mỗi lớp" chặn người sau. / [EN] Two admins at once: the
    //      one-teacher-per-class index stops the second.
    if (isUniqueViolation(error)) return { ok: false, reason: "conflict" };
    throw error;
  }
}

/**
 * [VI] Bỏ gán GV. Chỉ với lớp đang tuyển: lớp đang học phải luôn có GV (đổi GV thay vì bỏ).
 * [EN] Unassigns the teacher. Recruiting classes only: an active class always keeps a teacher (change it instead).
 * @req 3D, 5
 */
export async function unassignTeacher(
  deps: ClassesDeps,
  session: SessionView,
  classId: string,
): Promise<AssignTeacherResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(classId).success) return { ok: false, reason: "not_found" };
  const now = deps.now();
  const row = await repo.findClass(deps.db, classId);
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status === "ACTIVE") return { ok: false, reason: "teacher_required" };
  if (row.status !== "RECRUITING") return { ok: false, reason: "class_closed" };
  const current = row.teachers[0];
  if (!current) return { ok: true, changed: false };
  const teacher = (await teacherBriefs(deps.db, [current.teacherId])).get(current.teacherId);
  return deps.transact(async (tx) => {
    const { count } = await repo.closeClassTeacher(tx, current.id, now);
    if (count === 0) return { ok: false as const, reason: "conflict" as const };
    await setClassTeacher(tx, { classId, teacherId: null, from: now });
    if (teacher) {
      await emitClassEvent(tx, {
        type: "class.teacherUnassigned",
        aggregateId: classId,
        payload: { classId, teacherId: teacher.id, userId: teacher.userId },
        actorUserId: session.user.id,
        at: now,
      });
    }
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "class.teacherUnassigned",
      resource: { type: "Class", id: classId },
      branchId: row.branchId,
      metadata: { teacherId: current.teacherId },
    });
    return { ok: true as const, changed: true };
  });
}

/** [VI] Kết quả thêm HV vào lớp. / [EN] Add-student outcome. */
export type AddStudentResult =
  | { ok: true; enrollmentId: string }
  | {
      ok: false;
      reason:
        | "forbidden"
        | "not_found"
        | "class_closed"
        | "class_full"
        | "already_enrolled"
        | "student_not_studying"
        | "no_account";
    };

/**
 * [VI] Thêm HV vào lớp đang tuyển/đang học. HV phải đang học (không bảo lưu, không nghỉ) và có tài khoản. Giữ chỗ bằng
 *      UPDATE có điều kiện nên không vượt sĩ số. Phát `enrollment.added` (origin `manual`, billing `auto`): chat cho
 *      HV vào nhóm lớp; tuition sinh học phí nếu lớp đã mở (G2-07).
 * [EN] Adds a student to a recruiting/active class. The student must be studying (not reserved or dropped) and have an
 *      account. The seat is taken with a conditional UPDATE, so capacity is never exceeded. Emits `enrollment.added`
 *      (origin `manual`, billing `auto`): chat adds the student to the class group; tuition bills if the class is
 *      open (G2-07).
 * @req 3D, Q, 5
 */
export async function addStudent(
  deps: ClassesDeps,
  session: SessionView,
  input: { classId: string; studentId: string },
): Promise<AddStudentResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(input.classId).success || !Uuid.safeParse(input.studentId).success) {
    return { ok: false, reason: "not_found" };
  }
  const now = deps.now();
  const today = vnToday(now);
  const [row, students] = await Promise.all([
    repo.findClass(deps.db, input.classId),
    studentBriefs(deps.db, [input.studentId]),
  ]);
  const student = students.get(input.studentId);
  if (!row || !student) return { ok: false, reason: "not_found" };
  if (!OPEN_STATUSES.includes(row.status)) return { ok: false, reason: "class_closed" };
  if (student.status !== "STUDYING") return { ok: false, reason: "student_not_studying" };
  const userId = student.userId;
  if (!userId) return { ok: false, reason: "no_account" };
  try {
    return await deps.transact(async (tx) => {
      if (!(await repo.takeSeat(tx, input.classId))) {
        return { ok: false as const, reason: "class_full" as const };
      }
      const { id } = await repo.insertEnrollment(tx, {
        classId: input.classId,
        studentId: student.id,
        joinedOn: today,
        createdById: session.user.id,
      });
      await recordAudit(tx, {
        actor: auditActor(session),
        action: "enrollment.added",
        resource: { type: "Enrollment", id },
        branchId: row.branchId,
        metadata: { classId: input.classId, studentId: student.id },
      });
      await emitClassEvent(tx, {
        type: "enrollment.added",
        aggregateId: id,
        payload: {
          enrollmentId: id,
          classId: input.classId,
          studentId: student.id,
          userId,
          origin: "manual",
          billing: "auto",
        },
        actorUserId: session.user.id,
        at: now,
      });
      return { ok: true as const, enrollmentId: id };
    });
  } catch (error) {
    // [VI] Chỉ mục "một dòng đang học mỗi lớp" chặn thêm trùng; cả transaction (kể cả chỗ vừa giữ) bị hủy.
    // [EN] The one-active-row index blocks duplicates; the whole transaction (seat included) rolls back.
    if (isUniqueViolation(error)) return { ok: false, reason: "already_enrolled" };
    throw error;
  }
}

/** [VI] Kết quả rút HV. / [EN] Remove-student outcome. */
export type RemoveStudentResult =
  | { ok: true }
  | { ok: false; reason: "forbidden" | "not_found" | "class_closed" | "invalid_reason" };

const REASON_EVENT = { WITHDRAWN: "withdrawn", REMOVED_BY_ADMIN: "removedByAdmin" } as const;

/**
 * [VI] Rút HV khỏi lớp đang tuyển/đang học, ghi lý do (HV xin nghỉ hoặc admin rút). Dòng HV giữ lại ở trạng thái
 *      REMOVED cho lịch sử. Phát `enrollment.removed`: HV rời nhóm chat lớp. Phần tiền (hoàn phí) làm ở G2-21.
 * [EN] Removes a student from a recruiting/active class with a reason (the student withdrew or an admin removed them).
 *      The row stays as REMOVED for history. Emits `enrollment.removed`: the student leaves the class chat. Money
 *      (refunds) is G2-21.
 * @req 3D, 5
 */
export async function removeStudent(
  deps: ClassesDeps,
  session: SessionView,
  input: { classId: string; enrollmentId: string; reason: string },
): Promise<RemoveStudentResult> {
  if (!mayManage(deps, session)) return { ok: false, reason: "forbidden" };
  if (!Uuid.safeParse(input.classId).success || !Uuid.safeParse(input.enrollmentId).success) {
    return { ok: false, reason: "not_found" };
  }
  const reason: LeaveReasonId | null =
    input.reason === "WITHDRAWN" || input.reason === "REMOVED_BY_ADMIN" ? input.reason : null;
  if (!reason) return { ok: false, reason: "invalid_reason" };
  const now = deps.now();
  const [row, enrollment] = await Promise.all([
    repo.findClass(deps.db, input.classId),
    repo.findEnrollment(deps.db, input.enrollmentId),
  ]);
  if (!row || enrollment?.classId !== input.classId || enrollment.status !== "ACTIVE") {
    return { ok: false, reason: "not_found" };
  }
  if (!OPEN_STATUSES.includes(row.status)) return { ok: false, reason: "class_closed" };
  const student = (await studentBriefs(deps.db, [enrollment.studentId])).get(enrollment.studentId);
  const userId = student?.userId;
  if (!userId) return { ok: false, reason: "not_found" };
  return deps.transact(async (tx) => {
    if (!(await repo.removeEnrollment(tx, enrollment.id, vnToday(now), reason))) {
      return { ok: false as const, reason: "not_found" as const };
    }
    await repo.freeSeat(tx, input.classId);
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "enrollment.removed",
      resource: { type: "Enrollment", id: enrollment.id },
      branchId: row.branchId,
      metadata: { classId: input.classId, studentId: enrollment.studentId, reason },
    });
    await emitClassEvent(tx, {
      type: "enrollment.removed",
      aggregateId: enrollment.id,
      payload: {
        enrollmentId: enrollment.id,
        classId: input.classId,
        studentId: enrollment.studentId,
        userId,
        reason: REASON_EVENT[reason],
      },
      actorUserId: session.user.id,
      at: now,
    });
    return { ok: true as const };
  });
}

/** [VI] Một HV có thể thêm vào lớp. / [EN] A student who may be added to the class. */
export interface EnrollmentCandidate {
  id: string;
  code: string;
  fullName: string;
  level: StudentBrief["level"];
  status: StudentBrief["status"];
  hasAccount: boolean;
  inClass: boolean;
}

/**
 * [VI] Tìm HV để thêm vào lớp (tên không dấu hoặc mã), đánh dấu ai đã trong lớp, ai không thêm được.
 * [EN] Finds students to add to a class (accent-free name or code), flagging who is already in and who cannot join.
 * @req 3D
 */
export async function enrollmentCandidates(
  deps: ClassesDeps,
  session: SessionView,
  input: { classId: string; text: string },
): Promise<EnrollmentCandidate[]> {
  if (!mayManage(deps, session) || !Uuid.safeParse(input.classId).success) return [];
  const [found, enrollments] = await Promise.all([
    searchStudentBriefs(deps.db, input.text, 8),
    repo.listEnrollments(deps.db, input.classId),
  ]);
  const active = new Set(
    enrollments.filter((item) => item.status === "ACTIVE").map((item) => item.studentId),
  );
  return found.map((student) => ({
    id: student.id,
    code: student.code,
    fullName: student.fullName,
    level: student.level,
    status: student.status,
    hasAccount: student.userId !== null,
    inClass: active.has(student.id),
  }));
}

/** [VI] Một kết quả tìm nhanh. / [EN] One quick search hit. */
export interface ClassSearchHit {
  id: string;
  name: string;
  status: ClassStatusId;
  courseName: string | null;
}

/**
 * [VI] Tìm lớp cho ô `Ctrl+K` (chỉ admin). / [EN] Class search for `Ctrl+K` (admins only).
 * @req 3D, 10
 */
export async function searchClasses(
  deps: ClassesDeps,
  session: SessionView,
  text: string,
): Promise<ClassSearchHit[]> {
  if (!mayManage(deps, session)) return [];
  const search = toSearchText(text.slice(0, 64));
  if (search.length < 2) return [];
  const rows = await repo.searchClasses(deps.db, search, 5);
  const courses = await courseBriefs(
    deps.db,
    rows.map((row) => row.courseId),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    courseName: courses.get(row.courseId)?.name ?? null,
  }));
}

/**
 * [VI] Lớp của người đang đăng nhập: GV thấy lớp mình đang phụ trách, HV thấy lớp mình đang học (mục 2). Lớp đã kết thúc
 *      hay đã hủy không hiện.
 * [EN] The signed-in user's classes: teachers see the classes they teach, students the classes they attend
 *      (section 2). Ended or cancelled classes are left out.
 * @req 3D, 2
 */
export async function myClasses(deps: ClassesDeps, session: SessionView): Promise<ClassRow[]> {
  const roles = session.user.roles;
  const ids: string[] = [];
  let context: PolicyContext = {};
  if (roles.includes("TEACHER")) {
    const teacherId = await teacherIdOfUser(deps.db, session.user.id);
    if (teacherId) {
      const rows = await repo.currentClassIdsOfTeacher(deps.db, teacherId);
      ids.push(...rows.map((row) => row.classId));
      context = { teachesClass: true };
    }
  } else if (roles.includes("STUDENT")) {
    const studentId = await studentIdOfUser(deps.db, session.user.id);
    if (studentId) {
      const rows = await repo.activeClassIdsOfStudent(deps.db, studentId);
      ids.push(...rows.map((row) => row.classId));
      context = { enrolledInClass: true };
    }
  }
  if (ids.length === 0 || !allows(deps, session, "class.view", context)) return [];
  const rows = (await repo.findClasses(deps.db, ids)).filter((row) =>
    OPEN_STATUSES.includes(row.status),
  );
  rows.sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime());
  const built = await toRows(deps.db, rows);
  // [VI] G2-11: tên GV là hồ sơ công khai; ma trận "teacher.viewPublicProfile" cần học/dạy chung lớp, ở đây luôn đúng.
  // [EN] G2-11: the teacher name is the public profile; "teacher.viewPublicProfile" needs a shared class, true here.
  if (allows(deps, session, "teacher.viewPublicProfile", { sharesClass: true })) return built;
  return built.map((row) => ({ ...row, teacher: null }));
}

/**
 * [VI] Số lớp theo khóa (tổng và còn hoạt động), cho trang Khóa học.
 * [EN] Classes per course (total and still open), for the Courses page.
 * @req 3D
 */
export async function classCountsByCourse(
  deps: ClassesDeps,
  session: SessionView,
): Promise<Map<string, { total: number; open: number }>> {
  const counts = new Map<string, { total: number; open: number }>();
  if (!mayManage(deps, session)) return counts;
  for (const row of await repo.countClassesByCourse(deps.db)) {
    const entry = counts.get(row.courseId) ?? { total: 0, open: 0 };
    entry.total += row._count._all;
    if (OPEN_STATUSES.includes(row.status)) entry.open += row._count._all;
    counts.set(row.courseId, entry);
  }
  return counts;
}
