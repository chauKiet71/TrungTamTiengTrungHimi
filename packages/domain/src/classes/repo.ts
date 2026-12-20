/**
 * [VI] Truy cập DB của module classes qua `ModuleDb<"classes">`: Class, ClassSlot, ClassTeacher, Enrollment. Chỉ file
 *      service gọi file này. Sĩ số đổi bằng UPDATE có điều kiện (`enrolledCount < maxStudents`) nên hai người thêm HV
 *      cùng lúc không vượt sĩ số; đổi trạng thái cũng có điều kiện trạng thái cũ để hai thao tác không chồng nhau.
 * [EN] DB access for the classes module via `ModuleDb<"classes">`: Class, ClassSlot, ClassTeacher, Enrollment. Only
 *      service files call it. The head count moves with a conditional UPDATE (`enrolledCount < maxStudents`), so two
 *      admins adding at once never exceed capacity; status changes are guarded by the old status the same way.
 * @req 3D, Q
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type { ChineseLevel as CourseLevel } from "@ttt/db";
import type { ClassData, ClassStatusId, LeftReasonId, SlotData } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type ClassesDb = ModuleDb<"classes">;

const SLOT_SELECT = { weekday: true, startMinute: true, durationMinutes: true } as const;
const SLOT_ORDER = [{ weekday: "asc" as const }, { startMinute: "asc" as const }];

const CLASS_SELECT = {
  id: true,
  branchId: true,
  courseId: true,
  name: true,
  mode: true,
  room: true,
  startsOn: true,
  endsOn: true,
  minStudents: true,
  maxStudents: true,
  enrolledCount: true,
  tuitionVnd: true,
  note: true,
  status: true,
  openedOn: true,
  endedOn: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  slots: { select: SLOT_SELECT, orderBy: SLOT_ORDER },
  teachers: {
    where: { unassignedAt: null },
    select: { id: true, teacherId: true, assignedAt: true },
  },
} as const;

/** [VI] Bộ lọc danh sách lớp. / [EN] Class list filter. */
export interface ClassListFilter {
  status?: ClassStatusId;
  courseId?: string;
  search?: string;
  skip: number;
  take: number;
}

const STATUS_ORDER: Record<ClassStatusId, number> = {
  ACTIVE: 0,
  RECRUITING: 1,
  ENDED: 2,
  CANCELLED: 3,
};

/**
 * [VI] Danh sách lớp theo bộ lọc, kèm tổng. Lớp đang học và đang tuyển lên trước, rồi theo ngày bắt đầu.
 * [EN] Filtered class list with the total. Active and recruiting classes first, then by start date.
 * @req 3D
 */
export async function listClasses(db: ClassesDb, filter: ClassListFilter) {
  const where = {
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.courseId ? { courseId: filter.courseId } : {}),
    ...(filter.search ? { searchName: { contains: filter.search } } : {}),
  };
  const [rows, total] = await Promise.all([
    db.class.findMany({
      where,
      select: CLASS_SELECT,
      orderBy: [{ startsOn: "desc" }, { name: "asc" }],
      skip: filter.skip,
      take: filter.take,
    }),
    db.class.count({ where }),
  ]);
  rows.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  return [rows, total] as const;
}

/** [VI] Đếm lớp theo trạng thái. / [EN] Counts classes per status. */
export function countClassesByStatus(db: ClassesDb) {
  return db.class.groupBy({ by: ["status"], _count: { _all: true } });
}

/** [VI] Đếm lớp theo khóa (trang Khóa học). / [EN] Counts classes per course (the Courses page). */
export function countClassesByCourse(db: ClassesDb) {
  return db.class.groupBy({ by: ["courseId", "status"], _count: { _all: true } });
}

/** [VI] Tìm lớp theo tên không dấu (Ctrl+K). / [EN] Finds classes by accent-free name (Ctrl+K). */
export function searchClasses(db: ClassesDb, search: string, take: number) {
  return db.class.findMany({
    where: { searchName: { contains: search } },
    select: { id: true, name: true, status: true, courseId: true },
    orderBy: [{ startsOn: "desc" }],
    take,
  });
}

/** [VI] Đọc một lớp theo id. / [EN] Reads one class by id. */
export function findClass(db: ClassesDb, id: string) {
  return db.class.findUnique({ where: { id }, select: CLASS_SELECT });
}

/** [VI] Nhiều lớp theo id. / [EN] Several classes by id. */
export function findClasses(db: ClassesDb, ids: readonly string[]) {
  return db.class.findMany({ where: { id: { in: [...ids] } }, select: CLASS_SELECT });
}

/** [VI] Lịch sử GV của lớp, mới nhất trước. / [EN] The class teacher history, newest first. */
export function listClassTeachers(db: ClassesDb, classId: string) {
  return db.classTeacher.findMany({
    where: { classId },
    select: { id: true, teacherId: true, assignedAt: true, unassignedAt: true },
    orderBy: { assignedAt: "desc" },
  });
}

/** [VI] HV của lớp (đang học trước). / [EN] The class enrollments (active first). */
export function listEnrollments(db: ClassesDb, classId: string) {
  return db.enrollment.findMany({
    where: { classId },
    select: {
      id: true,
      studentId: true,
      status: true,
      origin: true,
      joinedOn: true,
      leftOn: true,
      leftReason: true,
    },
    orderBy: [{ status: "asc" }, { joinedOn: "asc" }, { createdAt: "asc" }],
  });
}

/** [VI] Tạo lớp kèm các buổi trong tuần. / [EN] Creates a class with its weekly slots. */
export function insertClass(
  db: ClassesDb,
  data: Omit<ClassData, "slots"> & { branchId: string; createdById: string; slots: SlotData[] },
) {
  const { slots, ...rest } = data;
  return db.class.create({ data: { ...rest, slots: { create: slots } }, select: { id: true } });
}

/**
 * [VI] Sửa lớp; có `slots` thì thay toàn bộ buổi trong tuần. Chỉ sửa khi trạng thái vẫn như lúc đọc.
 * [EN] Updates a class; with `slots`, replaces every weekly slot. Only while the status is still as read.
 */
export async function updateClass(
  db: ClassesDb,
  id: string,
  status: ClassStatusId,
  data: Partial<Omit<ClassData, "slots">>,
  slots?: SlotData[],
): Promise<boolean> {
  const { count } = await db.class.updateMany({ where: { id, status }, data });
  if (count === 0) return false;
  if (slots) {
    await db.classSlot.deleteMany({ where: { classId: id } });
    await db.classSlot.createMany({ data: slots.map((slot) => ({ ...slot, classId: id })) });
  }
  return true;
}

/** [VI] Đổi trạng thái nếu vẫn ở trạng thái cũ. / [EN] Changes status if still in the old one. */
export async function changeStatus(
  db: ClassesDb,
  id: string,
  from: ClassStatusId,
  to: ClassStatusId,
  extra: { openedOn?: Date; endedOn?: Date; cancelledAt?: Date; minEnrolled?: number } = {},
): Promise<boolean> {
  const { minEnrolled, ...dates } = extra;
  const { count } = await db.class.updateMany({
    where: {
      id,
      status: from,
      ...(minEnrolled !== undefined ? { enrolledCount: { gte: minEnrolled } } : {}),
    },
    data: { status: to, ...dates },
  });
  return count === 1;
}

/**
 * [VI] Giữ một chỗ: tăng sĩ số nếu lớp còn mở và còn chỗ. false = hết chỗ hoặc lớp không nhận HV.
 * [EN] Takes a seat: bumps the head count if the class is open and has room. false = full or not accepting students.
 */
export async function takeSeat(db: ClassesDb, classId: string): Promise<boolean> {
  const { count } = await db.class.updateMany({
    where: {
      id: classId,
      status: { in: ["RECRUITING", "ACTIVE"] },
      enrolledCount: { lt: db.class.fields.maxStudents },
    },
    data: { enrolledCount: { increment: 1 } },
  });
  return count === 1;
}

/** [VI] Trả một chỗ. / [EN] Frees a seat. */
export function freeSeat(db: ClassesDb, classId: string) {
  return db.class.updateMany({
    where: { id: classId, enrolledCount: { gt: 0 } },
    data: { enrolledCount: { decrement: 1 } },
  });
}

/** [VI] Thêm HV vào lớp. / [EN] Adds a student to a class. */
export function insertEnrollment(
  db: ClassesDb,
  data: {
    classId: string;
    studentId: string;
    joinedOn: Date;
    createdById: string;
    /** [VI] G2-21: chuyển lớp/quay lại thì academic tự tính tiền. / [EN] G2-21: academic bills moves itself. */
    billing?: "AUTO" | "NONE";
  },
) {
  return db.enrollment.create({ data, select: { id: true } });
}

/** [VI] Một dòng HV trong lớp. / [EN] One enrollment. */
export function findEnrollment(db: ClassesDb, id: string) {
  return db.enrollment.findUnique({
    where: { id },
    select: { id: true, classId: true, studentId: true, status: true },
  });
}

/** [VI] Cho HV rời lớp nếu vẫn đang học. / [EN] Removes a student if still active. */
export async function removeEnrollment(
  db: ClassesDb,
  id: string,
  leftOn: Date,
  leftReason: LeftReasonId,
): Promise<boolean> {
  const { count } = await db.enrollment.updateMany({
    where: { id, status: "ACTIVE" },
    data: { status: "REMOVED", leftOn, leftReason },
  });
  return count === 1;
}

/** [VI] Ghi phân công GV mới. / [EN] Records a new teacher assignment. */
export function insertClassTeacher(
  db: ClassesDb,
  data: { classId: string; teacherId: string; assignedAt: Date; assignedById: string },
) {
  return db.classTeacher.create({ data, select: { id: true } });
}

/** [VI] Đóng phân công GV. / [EN] Ends a teacher assignment. */
export function closeClassTeacher(db: ClassesDb, id: string, at: Date) {
  return db.classTeacher.updateMany({
    where: { id, unassignedAt: null },
    data: { unassignedAt: at },
  });
}

/** [VI] Các lớp của một HV (lịch sử lớp). / [EN] A student's enrollments (class history). */
export function enrollmentsOfStudent(db: ClassesDb, studentId: string) {
  return db.enrollment.findMany({
    where: { studentId },
    select: {
      id: true,
      classId: true,
      status: true,
      joinedOn: true,
      leftOn: true,
      class: { select: { name: true, courseId: true, status: true, endedOn: true } },
    },
    orderBy: { joinedOn: "desc" },
  });
}

/** [VI] Các phân công của một GV (đang phụ trách trước). / [EN] A teacher's assignments (current first). */
export function assignmentsOfTeacher(db: ClassesDb, teacherId: string) {
  return db.classTeacher.findMany({
    where: { teacherId },
    select: {
      classId: true,
      assignedAt: true,
      unassignedAt: true,
      class: { select: { name: true, courseId: true, status: true, enrolledCount: true } },
    },
    orderBy: [{ unassignedAt: { sort: "desc", nulls: "first" } }, { assignedAt: "desc" }],
    take: 200,
  });
}

/**
 * [VI] GV có đang phụ trách một lớp còn hoạt động mà HV đang học không. / [EN] Whether the teacher currently teaches
 *      an open class the student is active in.
 */
export async function teacherTeachesStudent(db: ClassesDb, teacherId: string, studentId: string) {
  const found = await db.enrollment.findFirst({
    where: {
      studentId,
      status: "ACTIVE",
      class: {
        status: { in: ["RECRUITING", "ACTIVE"] },
        teachers: { some: { teacherId, unassignedAt: null } },
      },
    },
    select: { id: true },
  });
  return found !== null;
}

/** [VI] Lớp còn hoạt động mà GV đang phụ trách. / [EN] Open classes the teacher currently teaches. */
export function currentClassIdsOfTeacher(db: ClassesDb, teacherId: string) {
  return db.classTeacher.findMany({
    where: { teacherId, unassignedAt: null },
    select: { classId: true },
  });
}

/** [VI] Lớp HV đang học. / [EN] Classes the student is active in. */
export function activeClassIdsOfStudent(db: ClassesDb, studentId: string) {
  return db.enrollment.findMany({
    where: { studentId, status: "ACTIVE" },
    select: { classId: true },
  });
}

/** [VI] Trạng thái, ngày kết thúc của nhiều lớp (G2-08 tài liệu). / [EN] Status and end day of classes (G2-08). */
export function classAccessRows(db: ClassesDb, ids: readonly string[]) {
  if (ids.length === 0) return Promise.resolve([]);
  return db.class.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      name: true,
      status: true,
      endedOn: true,
      courseId: true,
      maxStudents: true,
      enrolledCount: true,
      course: { select: { name: true } },
    },
  });
}

/** [VI] Tên của nhiều lớp (G2-05: ghép tên vào thời khóa biểu). / [EN] Names of several classes (G2-05 timetable). */
export function classNames(db: ClassesDb, ids: readonly string[]) {
  if (ids.length === 0) return Promise.resolve([]);
  return db.class.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } });
}

/** [VI] Lớp đang tuyển/đang học để làm bộ lọc lịch (G2-05). / [EN] Open classes for timetable filters (G2-05). */
export function openClassOptions(db: ClassesDb) {
  return db.class.findMany({
    where: { status: { in: ["RECRUITING", "ACTIVE"] } },
    select: { id: true, name: true, room: true },
    orderBy: { name: "asc" },
  });
}

/**
 * [VI] HV thuộc lớp vào một ngày: đã vào lớp từ ngày đó trở về trước và chưa rời (G2-06: danh sách điểm danh).
 * [EN] A class's students on a day: joined on or before it and not yet left (G2-06: attendance rosters).
 * @req 3F
 */
export function enrollmentsOn(db: ClassesDb, classId: string, day: Date) {
  return db.enrollment.findMany({
    where: { classId, joinedOn: { lte: day }, OR: [{ leftOn: null }, { leftOn: { gt: day } }] },
    select: { id: true, studentId: true },
    orderBy: [{ joinedOn: "asc" }, { createdAt: "asc" }],
  });
}

const BILLING_SELECT = {
  id: true,
  studentId: true,
  classId: true,
  status: true,
  billing: true,
  joinedOn: true,
  class: { select: { status: true, tuitionVnd: true, openedOn: true, endsOn: true } },
} as const;

/**
 * [VI] Dữ kiện tính học phí của một lượt xếp lớp (G2-07). / [EN] Billing facts of one enrollment (G2-07).
 * @req I.2
 */
export function enrollmentBilling(db: ClassesDb, id: string) {
  return db.enrollment.findUnique({ where: { id }, select: BILLING_SELECT });
}

/**
 * [VI] Các lượt xếp lớp đang học, tự tính học phí của một lớp (G2-07: lớp vừa mở).
 * [EN] A class's active auto-billed enrollments (G2-07: a class just opened).
 * @req I.2, Q
 */
export function billableEnrollments(db: ClassesDb, classId: string) {
  return db.enrollment.findMany({
    where: { classId, status: "ACTIVE", billing: "AUTO" },
    select: BILLING_SELECT,
    orderBy: [{ joinedOn: "asc" }, { createdAt: "asc" }],
  });
}

/** [VI] Kiểu lớp đọc từ DB. / [EN] The class row type. */
export type ClassRow = NonNullable<Awaited<ReturnType<typeof findClass>>>;

// ───────────── Chuyển lớp, bảo lưu (G2-21) / Moves ─────────────

const MOVE_ENROLLMENT_SELECT = {
  id: true,
  classId: true,
  studentId: true,
  status: true,
  joinedOn: true,
  class: {
    select: {
      name: true,
      status: true,
      tuitionVnd: true,
      branchId: true,
      course: { select: { name: true } },
    },
  },
} as const;

/** [VI] Một lượt học kèm lớp, để chuyển/bảo lưu/nghỉ. / [EN] One enrollment with its class, for moves. */
export function enrollmentForMove(db: ClassesDb, id: string) {
  return db.enrollment.findUnique({ where: { id }, select: MOVE_ENROLLMENT_SELECT });
}

const MOVE_TARGET_SELECT = {
  id: true,
  name: true,
  status: true,
  tuitionVnd: true,
  maxStudents: true,
  enrolledCount: true,
  startsOn: true,
  endsOn: true,
  course: { select: { name: true } },
} as const;

/** [VI] Lớp đang tuyển/đang học còn chỗ (trừ một lớp). / [EN] Open classes with seats (except one). */
export function openClassesWithSeats(db: ClassesDb, exceptClassId: string | null) {
  return db.class.findMany({
    where: {
      status: { in: ["RECRUITING", "ACTIVE"] },
      enrolledCount: { lt: db.class.fields.maxStudents },
      ...(exceptClassId ? { id: { not: exceptClassId } } : {}),
    },
    select: MOVE_TARGET_SELECT,
    orderBy: [{ startsOn: "asc" }, { name: "asc" }],
    take: 200,
  });
}

/**
 * [VI] G2B-03: lớp đang tuyển/đang học còn chỗ, chưa kết thúc, có khóa đúng trình độ, kèm lịch tuần (tối đa 20).
 * [EN] G2B-03: open classes with seats, not yet over, whose course has the level, with weekly slots (at most 20).
 */
export function openClassesForLevel(db: ClassesDb, level: CourseLevel, today: Date) {
  return db.class.findMany({
    where: {
      status: { in: ["RECRUITING", "ACTIVE"] },
      enrolledCount: { lt: db.class.fields.maxStudents },
      endsOn: { gte: today },
      course: { level },
    },
    select: { ...MOVE_TARGET_SELECT, slots: { select: SLOT_SELECT, orderBy: SLOT_ORDER } },
    orderBy: [{ status: "asc" }, { startsOn: "asc" }, { name: "asc" }],
    take: 20,
  });
}

/**
 * [VI] Lớp nhận đăng ký (G2B-05): đang tuyển/đang học, chưa kết thúc, kể cả lớp đã đầy (để vào danh sách chờ).
 * [EN] Classes taking enrolments (G2B-05): recruiting/active, not over, full ones included (for the waiting list).
 * @req Q
 */
export function enrolmentClasses(db: ClassesDb, today: Date) {
  return db.class.findMany({
    where: { status: { in: ["RECRUITING", "ACTIVE"] }, endsOn: { gte: today } },
    select: {
      ...MOVE_TARGET_SELECT,
      minStudents: true,
      course: { select: { name: true, level: true } },
      slots: { select: SLOT_SELECT, orderBy: SLOT_ORDER },
    },
    orderBy: [{ status: "asc" }, { startsOn: "asc" }, { name: "asc" }],
    take: 80,
  });
}

/**
 * [VI] Sĩ số của nhiều lớp (G2B-05: báo danh sách chờ khi có chỗ). / [EN] Seats of several classes (G2B-05).
 * @req Q
 */
export function classSeats(db: ClassesDb, ids: readonly string[]) {
  return db.class.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, name: true, status: true, maxStudents: true, enrolledCount: true },
  });
}

/** [VI] Một lớp để kiểm trước khi chuyển vào. / [EN] One class to check before moving in. */
export function classForMove(db: ClassesDb, id: string) {
  return db.class.findUnique({ where: { id }, select: MOVE_TARGET_SELECT });
}

/** [VI] HV đang học lớp này chưa. / [EN] Whether the student is already active in the class. */
export function activeEnrollmentIn(db: ClassesDb, classId: string, studentId: string) {
  return db.enrollment.findFirst({
    where: { classId, studentId, status: "ACTIVE" },
    select: { id: true },
  });
}

/** [VI] Số lớp HV đang học. / [EN] How many classes the student is active in. */
export function activeEnrollmentCount(db: ClassesDb, studentId: string) {
  return db.enrollment.count({ where: { studentId, status: "ACTIVE" } });
}

// ───────────── G2-22: nhập Excel / Excel import ─────────────

/**
 * [VI] Lớp chưa hủy theo tên (không phân biệt hoa thường), lớp mới nhất trước. / [EN] A non-cancelled class by name.
 * @req T
 */
export function classByName(db: ClassesDb, name: string) {
  return db.class.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, status: { not: "CANCELLED" } },
    select: { id: true, status: true, branchId: true },
    orderBy: { createdAt: "desc" },
  });
}

/** [VI] Số lượt học (mọi trạng thái) của HV. / [EN] A student's enrollments, any status. */
export function countEnrollmentsOfStudent(db: ClassesDb, studentId: string) {
  return db.enrollment.count({ where: { studentId } });
}

/** [VI] Số lượt học (mọi trạng thái) của lớp. / [EN] A class's enrollments, any status. */
export function countEnrollmentsOfClass(db: ClassesDb, classId: string) {
  return db.enrollment.count({ where: { classId } });
}

/** [VI] Số lớp từng giao cho GV. / [EN] Classes ever assigned to a teacher. */
export function countClassesOfTeacher(db: ClassesDb, teacherId: string) {
  return db.classTeacher.count({ where: { teacherId } });
}

/** [VI] Số lớp dùng khóa. / [EN] Classes using a course. */
export function countClassesOfCourse(db: ClassesDb, courseId: string) {
  return db.class.count({ where: { courseId } });
}

/**
 * [VI] Xóa lớp (phân công GV xóa trước; lịch tuần xóa theo). / [EN] Deletes a class (teacher rows first; slots cascade).
 * @req T
 */
export async function deleteClass(db: ClassesDb, classId: string): Promise<void> {
  await db.classTeacher.deleteMany({ where: { classId } });
  await db.class.delete({ where: { id: classId } });
}

/** [VI] Xóa một lượt học. / [EN] Deletes one enrollment. */
export async function deleteEnrollment(db: ClassesDb, id: string): Promise<void> {
  await db.enrollment.delete({ where: { id } });
}

/**
 * [VI] HV đang học (lượt ghi danh ACTIVE) của nhiều lớp (G3-05, G3-09). / [EN] Active enrollments of several classes.
 * @req 4N, 5
 */
export function activeEnrollmentsOfClasses(db: ClassesDb, classIds: readonly string[]) {
  if (classIds.length === 0) return Promise.resolve([]);
  return db.enrollment.findMany({
    where: { classId: { in: [...classIds] }, status: "ACTIVE" },
    select: { classId: true, studentId: true },
  });
}

/**
 * [VI] GV đang phụ trách nhiều lớp (G3-05, G3-09). / [EN] Current teachers of several classes.
 * @req 4N, 5
 */
export function currentTeachersOfClasses(db: ClassesDb, classIds: readonly string[]) {
  if (classIds.length === 0) return Promise.resolve([]);
  return db.classTeacher.findMany({
    where: { classId: { in: [...classIds] }, unassignedAt: null },
    select: { classId: true, teacherId: true },
  });
}

/**
 * [VI] Lớp còn đang chạy (đang tuyển hoặc đang học) trong các lớp cho trước. / [EN] The live (recruiting or active)
 *      classes among the given ones.
 * @req 4N, 5
 */
export function liveClassIds(db: ClassesDb, classIds: readonly string[]) {
  if (classIds.length === 0) return Promise.resolve([]);
  return db.class.findMany({
    where: { id: { in: [...classIds] }, status: { in: ["RECRUITING", "ACTIVE"] } },
    select: { id: true, name: true, status: true },
  });
}

/**
 * [VI] Mọi lớp còn chạy (đang tuyển, đang học) để đồng bộ nhóm chat (G3-09). / [EN] Every live (recruiting, active)
 *      class, for class-group sync (G3-09).
 * @req 5
 */
export function allLiveClasses(db: ClassesDb) {
  return db.class.findMany({
    where: { status: { in: ["RECRUITING", "ACTIVE"] } },
    select: { id: true, name: true },
  });
}
