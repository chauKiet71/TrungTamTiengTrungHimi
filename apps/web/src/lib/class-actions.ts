/**
 * [VI] Server action cho màn hình lớp học và khóa học (3D, Q, G2-03): tạo/sửa lớp, mở/kết thúc/hủy lớp, gán/bỏ GV,
 *      tìm và thêm HV, rút HV, thêm/sửa/ngừng dùng khóa học. Mọi kiểm tra thật (quyền, dữ liệu, sĩ số, trạng thái) nằm
 *      trong module classes/courses; ở đây chỉ đọc form, gọi service rồi về trang kèm `xong=...` để hiện lời báo.
 * [EN] Server actions for the class and course screens (3D, Q, G2-03): create/edit classes, open/end/cancel them,
 *      assign/remove the teacher, find and add students, remove students, create/edit/archive courses. Every real check
 *      (permission, data, capacity, status) lives in the classes/courses modules; this file reads the form, calls the
 *      service, then returns to the page with `xong=...` for the success notice.
 * @req 3D, Q
 */
"use server";
import {
  addStudent,
  assignTeacher,
  cancelClass,
  classesRuntime,
  createClass,
  endClass,
  enrollmentCandidates,
  openClass,
  removeStudent,
  unassignTeacher,
  updateClass,
  type ClashView,
  type ClassInput,
} from "@ttt/domain/classes";
import {
  coursesRuntime,
  createCourse,
  setCourseArchived,
  updateCourse,
  type CourseInput,
} from "@ttt/domain/courses";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CLASSES_PAGE, COURSES_PAGE, type ClassFailure } from "./class-messages";
import { TIMETABLE_PAGE, toClashLines } from "./schedule-messages";
import { requireSession } from "./session";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Nút "Vẫn lưu" gửi `acceptClashes=1`. / [EN] The "Save anyway" button sends `acceptClashes=1`. */
const accepts = (form: FormData) => field(form, "acceptClashes") === "1";

const fields = (form: FormData, name: string) =>
  form.getAll(name).map((value) => (typeof value === "string" ? value : ""));

/** [VI] Trạng thái chung của form lớp/khóa học. / [EN] Shared class/course form state. */
export interface ClassFormState {
  attempt: number;
  failure?: ClassFailure;
}

type Outcome =
  | { ok: true; [key: string]: unknown }
  | { ok: false; reason: "invalid"; errors: Record<string, string> }
  | {
      ok: false;
      reason: "blocked";
      blockers: ("not_recruiting" | "need_teacher" | "need_students")[];
    }
  | { ok: false; reason: "clashes"; clashes: ClashView[] }
  | { ok: false; reason: Exclude<ClassFailure["reason"], "invalid" | "blocked" | "clashes"> };

/** [VI] Đổi kết quả lỗi của service thành lỗi cho giao diện. / [EN] Maps a service failure to a UI failure. */
function toFailure(result: Exclude<Outcome, { ok: true }>): ClassFailure {
  if (result.reason === "invalid") return { reason: "invalid", errors: result.errors };
  if (result.reason === "blocked") return { reason: "blocked", blockers: result.blockers };
  if (result.reason === "clashes")
    return { reason: "clashes", clashes: toClashLines(result.clashes) };
  return { reason: result.reason };
}

/**
 * [VI] Chạy một thao tác: lỗi hệ thống thành "unavailable" (không ghi dữ liệu người dùng vào log), xong thì về trang
 *      kèm lời báo.
 * [EN] Runs one action: system errors become "unavailable" (no user data in the log); on success, redirects with a
 *      notice.
 */
async function runClassAction<T extends Outcome>(
  previous: ClassFormState,
  label: string,
  work: () => Promise<T>,
  done: (result: Extract<T, { ok: true }>) => string,
): Promise<ClassFormState> {
  const attempt = previous.attempt + 1;
  let result: T;
  try {
    result = await work();
  } catch (error) {
    console.error(
      `[web] class ${label} failed`,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) return { attempt, failure: toFailure(result as Exclude<Outcome, { ok: true }>) };
  revalidatePath(CLASSES_PAGE);
  revalidatePath(COURSES_PAGE);
  revalidatePath(TIMETABLE_PAGE, "layout");
  redirect(done(result as Extract<T, { ok: true }>));
}

/** [VI] Đọc form lớp. / [EN] Reads the class form. */
function classInput(form: FormData): ClassInput {
  const weekdays = fields(form, "slotWeekday");
  const starts = fields(form, "slotStart");
  const durations = fields(form, "slotDuration");
  return {
    courseId: field(form, "courseId"),
    name: field(form, "name"),
    mode: field(form, "mode"),
    room: field(form, "room"),
    startsOn: field(form, "startsOn"),
    endsOn: field(form, "endsOn"),
    minStudents: field(form, "minStudents"),
    maxStudents: field(form, "maxStudents"),
    tuition: field(form, "tuition"),
    note: field(form, "note"),
    slots: weekdays.map((weekday, index) => ({
      weekday,
      start: starts[index] ?? "",
      duration: durations[index] ?? "",
    })),
  };
}

const classHref = (classId: string, done: string) => `${CLASSES_PAGE}/${classId}?xong=${done}`;

/**
 * [VI] Tạo lớp mới (kèm GV nếu chọn), rồi mở trang lớp. / [EN] Creates a class (with a teacher if chosen), then opens it.
 * @req 3D, Q
 */
export async function createClassAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const teacherId = field(form, "teacherId");
  const branchId = field(form, "branchId");
  return runClassAction(
    previous,
    "create",
    () =>
      createClass(classesRuntime(), session, {
        ...classInput(form),
        ...(teacherId ? { teacherId } : {}),
        ...(branchId ? { branchId } : {}),
        acceptClashes: accepts(form),
      }),
    (result) => classHref(result.classId, "tao-lop"),
  );
}

/**
 * [VI] Lưu thông tin lớp. / [EN] Saves the class details.
 * @req 3D
 */
export async function updateClassAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const classId = field(form, "classId");
  return runClassAction(
    previous,
    "update",
    () =>
      updateClass(classesRuntime(), session, classId, classInput(form), {
        acceptClashes: accepts(form),
      }),
    () => classHref(classId, "luu"),
  );
}

/**
 * [VI] Mở lớp, kết thúc lớp hoặc hủy lớp (ô `to`: open | end | cancel).
 * [EN] Opens, ends or cancels a class (field `to`: open | end | cancel).
 * @req 3D, Q
 */
export async function changeClassStatusAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const classId = field(form, "classId");
  const to = field(form, "to");
  const deps = classesRuntime();
  const [work, done] =
    to === "open"
      ? [() => openClass(deps, session, classId), "mo-lop"]
      : to === "end"
        ? [() => endClass(deps, session, classId), "ket-thuc"]
        : [() => cancelClass(deps, session, classId), "huy"];
  return runClassAction(previous, `status ${to}`, work, () => classHref(classId, done));
}

/**
 * [VI] Gán hoặc đổi GV phụ trách. / [EN] Assigns or changes the class teacher.
 * @req 3D, 5
 */
export async function assignTeacherAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const classId = field(form, "classId");
  return runClassAction(
    previous,
    "assign teacher",
    () =>
      assignTeacher(classesRuntime(), session, {
        classId,
        teacherId: field(form, "teacherId"),
        acceptClashes: accepts(form),
      }),
    () => classHref(classId, "gan-gv"),
  );
}

/**
 * [VI] Bỏ GV khỏi lớp đang tuyển. / [EN] Removes the teacher from a recruiting class.
 * @req 3D
 */
export async function unassignTeacherAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const classId = field(form, "classId");
  return runClassAction(
    previous,
    "unassign teacher",
    () => unassignTeacher(classesRuntime(), session, classId),
    () => classHref(classId, "bo-gv"),
  );
}

/**
 * [VI] Rút HV khỏi lớp, kèm lý do. / [EN] Removes a student from a class, with a reason.
 * @req 3D
 */
export async function removeStudentAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const classId = field(form, "classId");
  return runClassAction(
    previous,
    "remove student",
    () =>
      removeStudent(classesRuntime(), session, {
        classId,
        enrollmentId: field(form, "enrollmentId"),
        reason: field(form, "reason"),
      }),
    () => classHref(classId, "rut-hv"),
  );
}

/** [VI] Một HV tìm được để thêm vào lớp (dữ liệu thuần). / [EN] A student found for adding (plain data). */
export interface CandidateResult {
  id: string;
  code: string;
  fullName: string;
  level: string | null;
  status: string;
  hasAccount: boolean;
  inClass: boolean;
}

/**
 * [VI] Tìm HV (tên không dấu hoặc mã) để thêm vào lớp; tối thiểu 2 ký tự.
 * [EN] Finds students (accent-free name or code) to add to a class; at least 2 characters.
 * @req 3D
 */
export async function searchCandidatesAction(input: unknown): Promise<CandidateResult[]> {
  if (typeof input !== "object" || input === null) return [];
  const { classId, text } = input as Record<string, unknown>;
  if (typeof classId !== "string" || typeof text !== "string") return [];
  const query = text.trim().slice(0, 64);
  if (query.length < 2) return [];
  const session = await requireSession();
  try {
    return await enrollmentCandidates(classesRuntime(), session, { classId, text: query });
  } catch (error) {
    console.error("[web] class search failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

/** [VI] Kết quả thêm HV từ hộp tìm. / [EN] Add-student outcome for the search dialog. */
export type AddStudentActionResult = { ok: true } | { ok: false; failure: ClassFailure };

/**
 * [VI] Thêm một HV vào lớp mà không rời hộp tìm, để thêm liền nhiều HV. Trang lớp được làm mới.
 * [EN] Adds one student without leaving the search dialog, so several can be added in a row. The class page refreshes.
 * @req 3D, Q
 */
export async function addStudentAction(input: unknown): Promise<AddStudentActionResult> {
  if (typeof input !== "object" || input === null) {
    return { ok: false, failure: { reason: "not_found" } };
  }
  const { classId, studentId } = input as Record<string, unknown>;
  if (typeof classId !== "string" || typeof studentId !== "string") {
    return { ok: false, failure: { reason: "not_found" } };
  }
  const session = await requireSession();
  try {
    const result = await addStudent(classesRuntime(), session, { classId, studentId });
    if (!result.ok) return { ok: false, failure: { reason: result.reason } };
    revalidatePath(`${CLASSES_PAGE}/${classId}`);
    revalidatePath(CLASSES_PAGE);
    return { ok: true };
  } catch (error) {
    console.error("[web] class add failed", error instanceof Error ? error.message : "unknown");
    return { ok: false, failure: { reason: "unavailable" } };
  }
}

/** [VI] Đọc form khóa học. / [EN] Reads the course form. */
function courseInput(form: FormData): CourseInput {
  return {
    code: field(form, "code"),
    name: field(form, "name"),
    level: field(form, "level"),
    sessionCount: field(form, "sessionCount"),
    sessionMinutes: field(form, "sessionMinutes"),
    tuition: field(form, "tuition"),
    priceUnit: field(form, "priceUnit"),
    description: field(form, "description"),
  };
}

/**
 * [VI] Thêm khóa học mới hoặc lưu khóa có sẵn (có `courseId`). / [EN] Creates a course or saves one (with `courseId`).
 * @req 3D
 */
export async function saveCourseAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const courseId = field(form, "courseId");
  const deps = coursesRuntime();
  return runClassAction(
    previous,
    "course",
    () =>
      courseId
        ? updateCourse(deps, session, courseId, courseInput(form))
        : createCourse(deps, session, courseInput(form)),
    () => `${COURSES_PAGE}?xong=${courseId ? "luu" : "tao"}`,
  );
}

/**
 * [VI] Ngừng dùng hoặc dùng lại một khóa học. / [EN] Archives or restores a course.
 * @req 3D
 */
export async function archiveCourseAction(
  previous: ClassFormState,
  form: FormData,
): Promise<ClassFormState> {
  const session = await requireSession();
  const archived = field(form, "archived") === "1";
  return runClassAction(
    previous,
    "course archive",
    () => setCourseArchived(coursesRuntime(), session, field(form, "courseId"), archived),
    () => `${COURSES_PAGE}?xong=${archived ? "ngung" : "dung-lai"}`,
  );
}
