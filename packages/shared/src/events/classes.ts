/**
 * [VI] Hợp đồng sự kiện của module classes (ADR-0003 danh mục v1, G2-03). Payload chỉ có ID, enum, ngày; không có tên,
 *      lý do gõ tay hay dữ liệu cá nhân (ADR-0003 mục 6), và mọi schema đều `.strict()`.
 * [EN] Event contracts of the classes module (ADR-0003 catalog v1, G2-03). Payloads carry only IDs, enums and dates; no
 *      names, typed reasons or personal data (ADR-0003 section 6), and every schema is `.strict()`.
 * @req 3D, Q, 5
 * @see ADR-0003
 */
import { z } from "zod";

const Id = z.uuid();
const Day = z.iso.date();

/** [VI] Admin tạo lớp xong. / [EN] An admin created a class. */
export const ClassCreatedV1 = z.strictObject({ classId: Id, courseId: Id, branchId: Id });

/** [VI] Lớp chuyển từ "Đang tuyển" sang "Đang học". / [EN] A class moved from recruiting to active. */
export const ClassOpenedV1 = z.strictObject({ classId: Id, openedOn: Day });

/** [VI] Lớp chuyển sang "Đã kết thúc". / [EN] A class ended. */
export const ClassEndedV1 = z.strictObject({ classId: Id, endedOn: Day });

/**
 * [VI] Lớp chưa mở bị hủy (thêm ở G2-03; lớp phải không còn HV). Nhóm chat lớp lưu trữ như lớp kết thúc.
 * [EN] A class that never opened was cancelled (added in G2-03; it must have no students). The class chat is archived
 *      like an ended class.
 */
export const ClassCancelledV1 = z.strictObject({ classId: Id, cancelledOn: Day });

/** [VI] Gán GV cho lớp. / [EN] A teacher was assigned to a class. */
export const ClassTeacherAssignedV1 = z.strictObject({ classId: Id, teacherId: Id, userId: Id });

/** [VI] Bỏ gán GV khỏi lớp. / [EN] A teacher was unassigned from a class. */
export const ClassTeacherUnassignedV1 = z.strictObject({ classId: Id, teacherId: Id, userId: Id });

/** [VI] HV vào lớp từ đâu. / [EN] Where an enrollment came from. */
export const ENROLLMENT_ORIGINS = ["manual", "lead", "import"] as const;
/** [VI] Có tự sinh học phí không. / [EN] Whether tuition is billed automatically. */
export const ENROLLMENT_BILLINGS = ["auto", "none"] as const;
/** [VI] Lý do rời lớp. / [EN] Why a student left a class. */
export const ENROLLMENT_REMOVAL_REASONS = [
  "withdrawn",
  "removedByAdmin",
  "reservationExpired",
] as const;

/**
 * [VI] Thêm HV vào lớp (tay, từ lead, từ file nhập). Không phát khi chuyển lớp hay quay lại sau bảo lưu.
 * [EN] A student joined a class (by hand, from a lead, from an import). Not emitted for transfers or resumes.
 */
export const EnrollmentAddedV1 = z.strictObject({
  enrollmentId: Id,
  classId: Id,
  studentId: Id,
  userId: Id,
  origin: z.enum(ENROLLMENT_ORIGINS),
  billing: z.enum(ENROLLMENT_BILLINGS),
  importBatchId: Id.optional(),
});

/** [VI] Rút HV khỏi lớp. / [EN] A student was removed from a class. */
export const EnrollmentRemovedV1 = z.strictObject({
  enrollmentId: Id,
  classId: Id,
  studentId: Id,
  userId: Id,
  reason: z.enum(ENROLLMENT_REMOVAL_REASONS),
});

const Count = z.number().int().nonnegative();

/**
 * [VI] Chuyển lớp giữa khóa xong (G2-21, academic gọi classes). Tiền đã tính đồng bộ trong cùng transaction; sự kiện để
 *      chat (G3) cho HV rời nhóm cũ, vào nhóm mới.
 * [EN] A mid-course transfer finished (G2-21, academic calls classes). Money was settled synchronously in the same
 *      transaction; the event lets chat (G3) move the student between class groups.
 */
export const EnrollmentTransferredV1 = z.strictObject({
  transferId: Id,
  studentId: Id,
  userId: Id,
  fromEnrollmentId: Id,
  fromClassId: Id,
  toEnrollmentId: Id,
  toClassId: Id,
  sessionsRemaining: Count,
  toSessionsPlanned: Count,
  effectiveOn: Day,
});

/** [VI] Bắt đầu bảo lưu (G2-21). / [EN] A reservation started (G2-21). */
export const EnrollmentReservedV1 = z.strictObject({
  reservationId: Id,
  enrollmentId: Id,
  studentId: Id,
  userId: Id,
  classId: Id,
  sessionsRemaining: Count,
  startsOn: Day,
  expiresOn: Day,
});

/** [VI] HV quay lại học sau bảo lưu (G2-21). / [EN] A student came back after a reservation (G2-21). */
export const EnrollmentResumedV1 = z.strictObject({
  reservationId: Id,
  studentId: Id,
  userId: Id,
  previousEnrollmentId: Id,
  enrollmentId: Id,
  classId: Id,
  sessionsPlanned: Count,
});
