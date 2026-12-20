/**
 * [VI] API công khai của module teachers (ADR-0002). G2-02: hồ sơ GV theo vai trò (Chủ TT thấy hết, Giáo vụ không thấy
 *      lương, GV thấy của mình), tạo tài khoản GV kèm hồ sơ, bằng cấp, hợp đồng (file S3), mức lương theo giờ/buổi.
 *      `teachersRuntime()` nối sẵn DB và kho file cho app.
 * [EN] Public API of the teachers module (ADR-0002). G2-02: role-based teacher profiles (owners see everything, staff
 *      never see pay, teachers see their own), teacher account creation with a profile, qualifications, contracts (S3
 *      files) and pay rates per hour/session. `teachersRuntime()` wires the DB and file store for apps.
 * @req 3C, 7
 * @see ADR-0002
 */
import { getDb, getFileStore, transactionRunner } from "../kernel/runtime";
import type { TeachersDeps } from "./service";

export {
  CONTRACT_EXPIRING_DAYS,
  CONTRACT_KINDS,
  PAY_LIMITS,
  PAY_UNITS,
  QUALIFICATION_KINDS,
  TEACHER_LIMITS,
  TEACHER_STATUSES,
  TEACHERS_PAGE_SIZE,
  type ContractInput,
  type ContractKindId,
  type ContractState,
  type FieldIssue,
  type PayRateInput,
  type PayUnitId,
  type QualificationInput,
  type QualificationKindId,
  type TeacherProfileInput,
  type TeacherStatusId,
} from "./rules";
export {
  attachTeacherProfile,
  changeTeacherStatus,
  createTeacherAccount,
  listTeachers,
  myTeacherProfile,
  searchTeachers,
  teacherForEdit,
  teacherProfile,
  updateTeacherProfile,
  type AttachTeacherResult,
  type ChangeTeacherStatusResult,
  type ContractView,
  type CreateTeacherAccountResult,
  type PayRateView,
  type PayView,
  type QualificationView,
  type TeacherEditResult,
  type TeacherListResult,
  type TeacherPermissions,
  type TeacherProfileResult,
  type TeacherProfileView,
  type TeacherRow,
  type TeacherSearchHit,
  type TeachersDeps,
  type UpdateTeacherResult,
} from "./service";
export {
  addContract,
  addQualification,
  contractFileLink,
  qualificationFileLink,
  removeQualification,
  type AddDocumentResult,
  type FileLinkResult,
  type RemoveQualificationResult,
} from "./documents-service";
export {
  payRateHistory,
  setPayRate,
  type PayRateEntry,
  type SetPayRateResult,
} from "./pay-service";
export {
  activeTeacherBriefs,
  teacherBriefs,
  teacherIdOfUser,
  type TeacherBrief,
} from "./brief-service";
export {
  NO_TEACHER_CLASSES,
  type TeacherClassDirectory,
  type TeacherClassEntry,
} from "./class-directory";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3C
 */
export function teachersRuntime(): TeachersDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), files: getFileStore(), now: () => new Date() };
}

// [VI] Nhập dữ liệu giáo viên từ file Excel (G2-22). / [EN] Teacher import helpers (G2-22).
export {
  deleteImportedTeacher,
  findTeacherByContact,
  insertImportedTeacher,
  parseTeacherImport,
  restoreImportedTeacher,
  updateImportedTeacher,
  type TeacherFieldsSnapshot,
  type TeacherImportInput,
} from "./import-service";
