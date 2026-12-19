/**
 * [VI] Nơi nối các module cho app web (composition root). students và teachers (tầng 1) không được gọi classes
 *      (tầng 2), nên app tự gắn cổng lớp thật vào: hồ sơ HV có lịch sử lớp, GV chỉ xem HV mình dạy, hồ sơ GV có
 *      "Lớp đang dạy". Trang và server action dùng `studentsDeps()`/`teachersDeps()` thay cho runtime trần.
 * [EN] Composition root for the web app. students and teachers (tier 1) may not call classes (tier 2), so the app
 *      plugs the real class ports in: student profiles get their class history, teachers only see students they teach,
 *      teacher profiles list their classes. Pages and server actions use `studentsDeps()`/`teachersDeps()` instead of
 *      the bare runtimes.
 * @req 3B, 3C, 3D
 * @see ADR-0002
 */
import "server-only";
import { studentClassDirectory, teacherClassDirectory } from "@ttt/domain/classes";
import { studentsRuntime, type StudentsDeps } from "@ttt/domain/students";
import { teachersRuntime, type TeachersDeps } from "@ttt/domain/teachers";

/**
 * [VI] Phụ thuộc của module students kèm cổng lớp thật.
 * [EN] students dependencies with the real class port.
 * @req 3B, 3D
 */
export async function studentsDeps(): Promise<StudentsDeps> {
  const deps = await studentsRuntime();
  return { ...deps, classes: studentClassDirectory(deps.db) };
}

/**
 * [VI] Phụ thuộc của module teachers kèm danh sách lớp thật của GV.
 * [EN] teachers dependencies with the real teacher class list.
 * @req 3C, 3D
 */
export function teachersDeps(): TeachersDeps {
  const deps = teachersRuntime();
  return { ...deps, classes: teacherClassDirectory(deps.db) };
}
