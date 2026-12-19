/**
 * [VI] Cổng lấy lớp của GV cho hồ sơ GV (G2-03). teachers ở tầng 1, classes ở tầng 2 nên teachers không gọi classes;
 *      app truyền bản thật từ module classes. Mặc định `NO_TEACHER_CLASSES`: chưa dạy lớp nào.
 * [EN] Port for a teacher's classes on the teacher profile (G2-03). teachers is tier 1 and classes tier 2, so teachers
 *      never calls classes; the app injects the real one from the classes module. Default `NO_TEACHER_CLASSES`: no
 *      classes yet.
 * @req 3C, 3D
 * @see ADR-0002
 */

/** [VI] Một lớp GV đã/đang phụ trách. / [EN] One class the teacher teaches or taught. */
export interface TeacherClassEntry {
  classId: string;
  className: string;
  courseName: string | null;
  classStatus: "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED";
  studentCount: number;
  assignedAt: Date;
  /** [VI] null = đang phụ trách. / [EN] null = still in charge. */
  unassignedAt: Date | null;
}

/** [VI] Những gì teachers cần biết về lớp. / [EN] What teachers needs to know about classes. */
export interface TeacherClassDirectory {
  /** [VI] Các lớp của GV, đang phụ trách trước. / [EN] The teacher's classes, current ones first. */
  classesOf(teacherId: string): Promise<TeacherClassEntry[]>;
}

/**
 * [VI] Bản mặc định khi chưa nối module lớp. / [EN] Default used until the classes module is wired in.
 * @req 3C
 */
export const NO_TEACHER_CLASSES: TeacherClassDirectory = {
  classesOf: () => Promise.resolve([]),
};
