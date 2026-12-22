/**
 * [VI] API công khai của module students (ADR-0002). G1-10: đồng ý của phụ huynh cho HV dưới 18 tuổi (hàng chờ, phiếu
 *      giấy, mã SMS, xem scan). G1-11: tạo tài khoản HV kèm hồ sơ tối thiểu và `studentsRuntime()` nối sẵn DB, Redis,
 *      kho file, SMS cho app. G2-01: hồ sơ HV đầy đủ theo vai trò (admin, GV, chính HV), xem liên lạc có ghi audit,
 *      đổi trạng thái kèm vô hiệu/mở lại tài khoản.
 * [EN] Public API of the students module (ADR-0002). G1-10: parental consent for under-18 students (queue, paper form,
 *      SMS code, scan viewing). G1-11: student account creation with a minimal profile and `studentsRuntime()` wiring
 *      the DB, Redis, file store and SMS for apps. G2-01: full role-based student profiles (admin, teacher, the student
 *      themself), audited contact views, status changes that deactivate/reopen the account.
 * @req 3A, 3B, 3M
 * @see ADR-0002
 */
import { getDb, getFileStore, getRedis, getSmsSender, transactionRunner } from "../kernel/runtime";
import { readFakeSmsInbox, type FakeSms } from "../kernel/sms";
import { createRedisConsentOtpStore } from "./otp-store";
import type { StudentsDeps } from "./service";

export {
  ADULT_AGE,
  CONSENT_CODE_SECONDS,
  CONSENT_RESEND_SECONDS,
  GUARDIAN_RELATIONSHIPS,
  MAX_SCAN_BYTES,
  maskPhone,
} from "./rules";
export type { FakeSms } from "../kernel/sms";
export {
  NO_CLASS_DIRECTORY,
  type ClassHistoryEntry,
  type StudentClassDirectory,
} from "./class-directory";
export {
  CHINESE_LEVELS,
  MAX_GUARDIANS,
  MAX_STATUS_REASON,
  PROFILE_LIMITS,
  STATUS_TRANSITIONS,
  STUDENT_STATUSES,
  STUDENTS_PAGE_SIZE,
  statusNeedsReason,
  type ChineseLevelId,
  type FieldIssue,
  type GuardianEditInput,
  type StudentProfileInput,
  type StudentStatusId,
} from "./profile-rules";
export {
  changeStudentStatus,
  switchReservedStatus,
  listStudents,
  myStudentProfile,
  revealStudentContact,
  searchStudents,
  studentForEdit,
  studentForTeacher,
  studentProfile,
  updateStudentProfile,
  type ChangeStatusResult,
  type MyStudentProfileView,
  type StatusChangeView,
  type StudentContactView,
  type StudentEditView,
  type StudentListResult,
  type StudentMinimalView,
  type StudentProfileView,
  type StudentRow,
  type StudentSearchHit,
  type UpdateStudentResult,
} from "./profile-service";
export {
  birthDatesOfUsers,
  firstGuardianName,
  searchStudentBriefs,
  studentBriefs,
  studentHeadcount,
  studentIdOfUser,
  type StudentBrief,
} from "./brief-service";
export { createRedisConsentOtpStore, type ConsentOtpStore } from "./otp-store";
export {
  confirmConsentCode,
  consentQueue,
  consentScanLink,
  createStudentAccount,
  recordPaperConsent,
  sendConsentCode,
  type AwaitingConsentView,
  type ConfirmCodeResult,
  type ConsentQueueResult,
  type CreateStudentAccountResult,
  type GuardianInput,
  type GuardianView,
  type PaperConsentResult,
  type RecentConsentView,
  type ScanLinkResult,
  type SendCodeResult,
  type StudentsDeps,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 3A
 */
export async function studentsRuntime(): Promise<StudentsDeps> {
  const db = getDb();
  const redis = await getRedis();
  return {
    db,
    transact: transactionRunner(db),
    files: getFileStore(),
    sms: await getSmsSender(),
    otp: createRedisConsentOtpStore(redis),
    appUrl: process.env.PUBLIC_APP_URL ?? "http://localhost:3000",
    now: () => new Date(),
  };
}

/**
 * [VI] Hộp thư SMS giả lập cho trang /dev/sms (chỉ ngoài production). / [EN] The fake SMS inbox for /dev/sms (outside
 *      production only).
 * @req 3A
 */
export async function devSmsInbox(): Promise<FakeSms[]> {
  if (process.env.NODE_ENV === "production") return [];
  return readFakeSmsInbox(await getRedis());
}

// [VI] Nhập dữ liệu học viên từ file Excel (G2-22). / [EN] Student import helpers (G2-22).
export {
  deleteImportedStudent,
  findStudentByContact,
  insertImportedStudent,
  parseStudentImport,
  restoreImportedStudent,
  updateImportedStudent,
  type StudentFieldsSnapshot,
  type StudentImportData,
  type StudentImportInput,
  type StudentImportIssue,
} from "./import-service";
