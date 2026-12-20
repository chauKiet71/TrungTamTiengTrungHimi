/**
 * [VI] Truy cập DB của module students qua `ModuleDb<"students">`: Student, StudentStatusChange, Guardian,
 *      ParentalConsent. Chỉ service.ts gọi file này (ADR-0002 mục 4).
 * [EN] DB access for the students module via `ModuleDb<"students">`: Student, StudentStatusChange, Guardian,
 *      ParentalConsent. Only service.ts may call this file (ADR-0002 section 4).
 * @req 3A, 3B
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type { ChineseLevelId } from "./profile-rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type StudentsDb = ModuleDb<"students">;

const GUARDIAN_SELECT = { id: true, fullName: true, phone: true, relationship: true } as const;

/**
 * [VI] HV còn dưới 18 tuổi, chưa nghỉ, chưa có đồng ý còn hiệu lực. `cutoff`: sinh sau ngày này là dưới 18.
 * [EN] Students under 18, not ended, with no consent in force. `cutoff`: born after this date means under 18.
 * @req 3A
 */
export function listAwaitingConsent(db: StudentsDb, cutoff: Date) {
  return db.student.findMany({
    where: {
      dateOfBirth: { gt: cutoff },
      endedAt: null,
      anonymizedAt: null,
      consents: { none: { revokedAt: null } },
    },
    select: {
      id: true,
      code: true,
      fullName: true,
      dateOfBirth: true,
      userId: true,
      guardians: { select: GUARDIAN_SELECT, orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
}

/**
 * [VI] Các lần ghi nhận đồng ý gần nhất. / [EN] The most recent consent records.
 * @req 3A
 */
export function listRecentConsents(db: StudentsDb, take: number) {
  return db.parentalConsent.findMany({
    where: { revokedAt: null },
    select: {
      id: true,
      method: true,
      givenAt: true,
      createdAt: true,
      scanFileKey: true,
      student: { select: { code: true, fullName: true } },
      guardian: { select: { fullName: true, relationship: true } },
    },
    orderBy: { createdAt: "desc" },
    take,
  });
}

/**
 * [VI] HV và một phụ huynh của chính HV đó, kèm số đồng ý còn hiệu lực. Phụ huynh của HV khác thì không thấy.
 * [EN] A student with one of their own guardians, plus the count of consents in force. Another student's guardian is
 *      never matched.
 * @req 3A
 */
export function findConsentTarget(db: StudentsDb, studentId: string, guardianId: string) {
  return db.student.findFirst({
    where: { id: studentId, anonymizedAt: null },
    select: {
      id: true,
      code: true,
      fullName: true,
      dateOfBirth: true,
      userId: true,
      endedAt: true,
      guardians: { where: { id: guardianId }, select: GUARDIAN_SELECT },
      _count: { select: { consents: { where: { revokedAt: null } } } },
    },
  });
}

/**
 * [VI] Ghi một bản đồng ý. / [EN] Inserts one consent record.
 * @req 3A, 8.2
 */
export function insertConsent(
  db: StudentsDb,
  data: {
    studentId: string;
    guardianId: string;
    method: "PAPER_SCAN" | "GUARDIAN_OTP";
    scanFileKey?: string;
    otpVerifiedAt?: Date;
    givenAt: Date;
    recordedById: string;
  },
) {
  return db.parentalConsent.create({ data, select: { id: true } });
}

/**
 * [VI] Một bản đồng ý để mở file scan. / [EN] One consent record, for opening its scan.
 * @req 3A
 */
export function findConsentScan(db: StudentsDb, consentId: string) {
  return db.parentalConsent.findUnique({
    where: { id: consentId },
    select: { id: true, scanFileKey: true, studentId: true, student: { select: { code: true } } },
  });
}

/**
 * [VI] Mã HV có số lớn nhất. So chuỗi chỉ đúng khi cùng độ dài (sau HV9999 là HV10000 nhưng "HV9999" > "HV10000"),
 *      nên lấy cả mã lớn nhất theo chuỗi lẫn 20 HV mới tạo gần nhất rồi so theo số.
 * [EN] The student code with the largest number. String order only works at equal length ("HV9999" sorts after
 *      "HV10000"), so it takes the largest code by string plus the 20 newest students and compares the numbers.
 * @req 3B
 */
export async function latestStudentCode(db: StudentsDb): Promise<string | null> {
  const where = { code: { startsWith: "HV" } };
  // [VI] Chạy tuần tự vì thường nằm trong transaction. / [EN] Sequential, since it usually runs inside a transaction.
  const byText = await db.student.findFirst({
    where,
    orderBy: { code: "desc" },
    select: { code: true },
  });
  const newest = await db.student.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { code: true },
  });
  const numberOf = (code: string) => Number(/^HV(\d+)$/.exec(code)?.[1] ?? "-1");
  let best: string | null = null;
  for (const { code } of [...(byText ? [byText] : []), ...newest]) {
    if (numberOf(code) >= 0 && (best === null || numberOf(code) > numberOf(best))) best = code;
  }
  return best;
}

/**
 * [VI] Tạo hồ sơ HV tối thiểu (G1-11) gắn với tài khoản, kèm mốc trạng thái đầu và phụ huynh (nếu có). Hồ sơ đầy đủ ở
 *      G2-01.
 * [EN] Creates a minimal student profile (G1-11) linked to the account, with the first status entry and a guardian (if
 *      any). The full profile arrives in G2-01.
 * @req 3B
 */
export function insertStudent(
  db: StudentsDb,
  data: {
    userId: string;
    code: string;
    fullName: string;
    dateOfBirth: Date;
    createdById: string;
    now: Date;
    guardian: { fullName: string; relationship: string; phone: string } | null;
    /** [VI] G2B-05: liên lạc và trình độ lấy từ lead. / [EN] G2B-05: contacts and level taken from a lead. */
    profile?: {
      phone: string | null;
      email: string | null;
      level: "HSK1" | "HSK2" | "HSK3" | "HSK4" | "HSK5" | "HSK6" | "CONVERSATION" | null;
    };
  },
) {
  return db.student.create({
    data: {
      userId: data.userId,
      code: data.code,
      fullName: data.fullName,
      dateOfBirth: data.dateOfBirth,
      ...(data.profile ?? {}),
      statusChangedAt: data.now,
      createdAt: data.now,
      statusChanges: {
        create: [{ toStatus: "STUDYING", changedById: data.createdById, changedAt: data.now }],
      },
      guardians: data.guardian ? { create: [data.guardian] } : undefined,
    },
    select: { id: true, code: true },
  });
}

// ───────────── G2-01: hồ sơ HV / student profiles ─────────────

/** [VI] Các ô hồ sơ không phải liên lạc. / [EN] Profile fields that are not contact details. */
const PROFILE_SELECT = {
  id: true,
  code: true,
  fullName: true,
  dateOfBirth: true,
  level: true,
  note: true,
  status: true,
  statusChangedAt: true,
  endedAt: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** [VI] Ô liên lạc: chỉ đọc qua hàm có ghi audit. / [EN] Contact fields: only read by audited functions. */
const CONTACT_SELECT = {
  phone: true,
  email: true,
  address: true,
  guardians: { select: GUARDIAN_SELECT, orderBy: { createdAt: "asc" as const } },
} as const;

/** [VI] Bộ lọc danh sách HV. / [EN] Student list filter. */
export interface StudentListFilter {
  /** [VI] Đã chuẩn hóa không dấu. / [EN] Already accent-free. */
  search?: string;
  status?: "STUDYING" | "RESERVED" | "DROPPED" | "COMPLETED";
  level?: "HSK1" | "HSK2" | "HSK3" | "HSK4" | "HSK5" | "HSK6" | "CONVERSATION";
  skip: number;
  take: number;
}

/**
 * [VI] Một trang HV (chưa ẩn danh), mới tạo trước, kèm tổng số. Tìm theo họ tên không dấu hoặc mã HV.
 * [EN] One page of students (not anonymised), newest first, plus the total. Searches the accent-free name or the code.
 * @req 3B
 */
export async function listStudents(db: StudentsDb, filter: StudentListFilter) {
  const where = {
    anonymizedAt: null,
    ...(filter.search
      ? {
          OR: [
            { searchName: { contains: filter.search } },
            { code: { contains: filter.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.level ? { level: filter.level } : {}),
  };
  const [rows, total] = await Promise.all([
    db.student.findMany({
      where,
      select: {
        id: true,
        code: true,
        fullName: true,
        dateOfBirth: true,
        level: true,
        status: true,
        statusChangedAt: true,
        userId: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: filter.skip,
      take: filter.take,
    }),
    db.student.count({ where }),
  ]);
  return { rows, total };
}

/**
 * [VI] Số HV theo từng trạng thái (chip lọc trên danh sách). / [EN] Student count per status (list filter chips).
 * @req 3B
 */
export function countStudentsByStatus(db: StudentsDb) {
  return db.student.groupBy({
    by: ["status"],
    where: { anonymizedAt: null },
    _count: { _all: true },
  });
}

/**
 * [VI] Hồ sơ HV không kèm liên lạc, có lịch sử trạng thái và số đồng ý còn hiệu lực.
 * [EN] A student profile without contact details, with status history and the count of consents in force.
 * @req 3B
 */
export function findStudentProfile(db: StudentsDb, studentId: string) {
  return db.student.findFirst({
    where: { id: studentId, anonymizedAt: null },
    select: {
      ...PROFILE_SELECT,
      statusChanges: {
        select: {
          id: true,
          fromStatus: true,
          toStatus: true,
          reason: true,
          changedById: true,
          changedAt: true,
        },
        orderBy: [{ changedAt: "desc" }, { id: "desc" }],
        take: 50,
      },
      _count: { select: { guardians: true, consents: { where: { revokedAt: null } } } },
    },
  });
}

/**
 * [VI] Liên lạc của HV (SĐT, email, địa chỉ, phụ huynh). Service phải ghi audit trước khi trả ra (3M).
 * [EN] A student's contact details (phone, email, address, guardians). The service must audit before returning them (3M).
 * @req 3B, 3M
 */
export function findStudentContact(db: StudentsDb, studentId: string) {
  return db.student.findFirst({
    where: { id: studentId, anonymizedAt: null },
    select: { id: true, code: true, ...CONTACT_SELECT },
  });
}

/**
 * [VI] Hồ sơ của chính HV đang đăng nhập (kèm liên lạc của mình). / [EN] The signed-in student's own profile (with
 *      their own contacts).
 * @req 3B
 */
export function findStudentByUser(db: StudentsDb, userId: string) {
  return db.student.findFirst({
    where: { userId, anonymizedAt: null },
    select: { ...PROFILE_SELECT, ...CONTACT_SELECT },
  });
}

/**
 * [VI] Hồ sơ tối thiểu cho GV: chỉ họ tên, trình độ, trạng thái. Không chọn cột liên lạc nào.
 * [EN] The minimal profile for teachers: name, level and status only. No contact column is selected.
 * @req 3B
 */
export function findStudentMinimal(db: StudentsDb, studentId: string) {
  return db.student.findFirst({
    where: { id: studentId, anonymizedAt: null },
    select: { id: true, fullName: true, level: true, status: true, userId: true },
  });
}

/**
 * [VI] Ghi các ô hồ sơ. / [EN] Writes the profile fields.
 * @req 3B
 */
export async function updateStudentFields(
  db: StudentsDb,
  studentId: string,
  data: {
    fullName: string;
    dateOfBirth: Date;
    phone: string | null;
    email: string | null;
    address: string | null;
    level: StudentListFilter["level"] | null;
    note: string | null;
  },
): Promise<void> {
  await db.student.update({ where: { id: studentId }, data });
}

/**
 * [VI] Sửa một phụ huynh, chỉ khi đúng là phụ huynh của HV này. / [EN] Edits a guardian, only if it belongs to this student.
 * @req 3B
 */
export async function updateGuardian(
  db: StudentsDb,
  studentId: string,
  guardianId: string,
  data: { fullName: string; relationship: string; phone: string },
): Promise<boolean> {
  const result = await db.guardian.updateMany({ where: { id: guardianId, studentId }, data });
  return result.count === 1;
}

/**
 * [VI] Thêm phụ huynh. / [EN] Adds a guardian.
 * @req 3B
 */
export async function insertGuardian(
  db: StudentsDb,
  studentId: string,
  data: { fullName: string; relationship: string; phone: string },
): Promise<void> {
  await db.guardian.create({ data: { ...data, studentId }, select: { id: true } });
}

/**
 * [VI] Xóa phụ huynh chưa từng ký đồng ý (bản đồng ý phải giữ người ký). Trả false nếu không xóa được.
 * [EN] Deletes a guardian who never gave consent (a consent record must keep its signer). False if not deleted.
 * @req 3B, 8.2
 */
export async function deleteGuardian(
  db: StudentsDb,
  studentId: string,
  guardianId: string,
): Promise<boolean> {
  const result = await db.guardian.deleteMany({
    where: { id: guardianId, studentId, consents: { none: {} } },
  });
  return result.count === 1;
}

/**
 * [VI] Số phụ huynh còn lại của HV. / [EN] Number of guardians the student has.
 * @req 3B
 */
export function countGuardians(db: StudentsDb, studentId: string) {
  return db.guardian.count({ where: { studentId } });
}

/**
 * [VI] Đổi trạng thái nếu vẫn đang ở `from` (hai admin bấm cùng lúc thì một người thua), rồi ghi lịch sử.
 * [EN] Changes the status if it is still `from` (two admins at once: one loses), then appends the history row.
 * @req 3B
 */
export async function changeStudentStatus(
  db: StudentsDb,
  input: {
    studentId: string;
    from: NonNullable<StudentListFilter["status"]>;
    to: NonNullable<StudentListFilter["status"]>;
    reason: string | null;
    byId: string;
    endedAt: Date | null;
    now: Date;
  },
): Promise<boolean> {
  const result = await db.student.updateMany({
    where: { id: input.studentId, status: input.from },
    data: { status: input.to, statusChangedAt: input.now, endedAt: input.endedAt },
  });
  if (result.count !== 1) return false;
  await db.studentStatusChange.create({
    data: {
      studentId: input.studentId,
      fromStatus: input.from,
      toStatus: input.to,
      reason: input.reason,
      changedById: input.byId,
      changedAt: input.now,
    },
    select: { id: true },
  });
  return true;
}

const BRIEF_SELECT = {
  id: true,
  code: true,
  fullName: true,
  status: true,
  level: true,
  userId: true,
} as const;

/**
 * [VI] Phụ huynh đầu tiên của HV (G2B-07: người mua trên hóa đơn). / [EN] The student's first guardian (G2B-07).
 * @req U
 */
export function findFirstGuardian(db: StudentsDb, studentId: string) {
  return db.guardian.findFirst({
    where: { studentId, student: { anonymizedAt: null } },
    orderBy: { createdAt: "asc" },
    select: { fullName: true },
  });
}

/**
 * [VI] Thông tin tối thiểu của nhiều HV (G2-03: module classes hiện danh sách lớp). Không có liên lạc.
 * [EN] Minimal data for several students (G2-03: the classes module shows class rosters). No contacts.
 * @req 3B, 3D
 */
export function findStudentBriefs(db: StudentsDb, ids: readonly string[]) {
  return db.student.findMany({
    where: { id: { in: [...ids] }, anonymizedAt: null },
    select: BRIEF_SELECT,
  });
}

/**
 * [VI] Ngày sinh của HV theo tài khoản (G3-05, ngưỡng tuổi GV ↔ HV). / [EN] Students' birth dates by account (G3-05).
 * @req 4N
 */
export function findBirthDatesByUsers(db: StudentsDb, userIds: readonly string[]) {
  return db.student.findMany({
    where: { userId: { in: [...userIds] }, anonymizedAt: null },
    select: { userId: true, dateOfBirth: true },
  });
}

/**
 * [VI] Tìm HV theo tên không dấu hoặc mã HV, cho hộp "Thêm HV vào lớp" (G2-03).
 * [EN] Finds students by accent-free name or code, for the "Add student to class" box (G2-03).
 * @req 3D
 */
export function searchStudentBriefs(db: StudentsDb, search: string, take: number) {
  return db.student.findMany({
    where: {
      anonymizedAt: null,
      OR: [
        { searchName: { contains: search } },
        { code: { contains: search, mode: "insensitive" } },
      ],
    },
    select: BRIEF_SELECT,
    orderBy: [{ status: "asc" }, { fullName: "asc" }],
    take,
  });
}

// ───────────── G2-22: nhập Excel / Excel import ─────────────

/**
 * [VI] HV còn hồ sơ có cùng SĐT hoặc email. / [EN] A non-anonymised student with the same phone or email.
 * @req T
 */
export function findStudentByContact(
  db: StudentsDb,
  contact: { phone: string | null; email: string | null },
) {
  const or = [
    ...(contact.phone ? [{ phone: contact.phone }] : []),
    ...(contact.email ? [{ email: contact.email }] : []),
  ];
  if (or.length === 0) return Promise.resolve(null);
  return db.student.findFirst({
    where: { anonymizedAt: null, OR: or },
    select: { id: true, userId: true },
    orderBy: { createdAt: "asc" },
  });
}

/** [VI] Các ô nhập file có thể sửa, kèm tài khoản. / [EN] Import-editable fields plus the account. */
export function importedFieldsOf(db: StudentsDb, studentId: string) {
  return db.student.findUnique({
    where: { id: studentId },
    select: { userId: true, phone: true, email: true, address: true, level: true, note: true },
  });
}

/** [VI] Ghi các ô liên lạc/hồ sơ từ file. / [EN] Writes the contact/profile fields from the file. */
export async function setImportedFields(
  db: StudentsDb,
  studentId: string,
  data: {
    phone: string | null;
    email: string | null;
    address: string | null;
    level: string | null;
    note: string | null;
  },
): Promise<void> {
  await db.student.update({
    where: { id: studentId },
    data: { ...data, level: data.level as ChineseLevelId | null },
  });
}

/**
 * [VI] Xóa hồ sơ HV (phụ huynh, lịch sử trạng thái, đồng ý xóa theo). / [EN] Deletes a student profile (cascades).
 * @req T
 */
export async function deleteStudent(db: StudentsDb, studentId: string): Promise<void> {
  await db.student.delete({ where: { id: studentId } });
}
