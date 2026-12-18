/**
 * [VI] Cổng lấy dữ liệu lớp cho module students (G2-01). students ở tầng 1, classes ở tầng 2 nên students không được gọi
 *      classes; app (hoặc G2-03) truyền vào bản thật. Mặc định `NO_CLASS_DIRECTORY`: chưa có lớp nào, GV chưa dạy HV nào.
 * [EN] Port for class data in the students module (G2-01). students is tier 1 and classes tier 2, so students must not
 *      call classes; the app (or G2-03) injects the real one. Default `NO_CLASS_DIRECTORY`: no classes yet, no teacher
 *      teaches anyone.
 * @req 3B, 3D
 * @see ADR-0002, implementation-plan G2-03
 */

/** [VI] Một lớp HV đã/đang học. / [EN] One class the student attends or attended. */
export interface ClassHistoryEntry {
  classId: string;
  className: string;
  courseName: string | null;
  joinedAt: Date;
  leftAt: Date | null;
  state: "studying" | "reserved" | "left" | "completed";
}

/** [VI] Những gì students cần biết về lớp. / [EN] What students needs to know about classes. */
export interface StudentClassDirectory {
  /** [VI] Lịch sử lớp, mới nhất trước. / [EN] Class history, newest first. */
  historyOf(studentId: string): Promise<ClassHistoryEntry[]>;
  /** [VI] GV này có đang dạy một lớp của HV không. / [EN] Whether this teacher teaches one of the student's classes. */
  teacherTeaches(teacherUserId: string, studentId: string): Promise<boolean>;
}

/**
 * [VI] Bản mặc định khi chưa có module lớp. / [EN] Default used until the classes module exists.
 * @req 3B
 */
export const NO_CLASS_DIRECTORY: StudentClassDirectory = {
  historyOf: () => Promise.resolve([]),
  teacherTeaches: () => Promise.resolve(false),
};
