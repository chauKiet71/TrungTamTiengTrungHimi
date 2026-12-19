/**
 * [VI] Truy cập DB của module teachers qua `ModuleDb<"teachers">`: Teacher, TeacherQualification, TeacherContract,
 *      TeacherPayRate. Chỉ các file service của module gọi file này (ADR-0002 mục 4). Hàm đọc cho Giáo vụ không bao giờ
 *      chọn bảng lương: lương chỉ đọc qua `listPayRates`, và service chỉ gọi hàm đó khi người xem được phép (3C).
 * [EN] DB access for the teachers module via `ModuleDb<"teachers">`: Teacher, TeacherQualification, TeacherContract,
 *      TeacherPayRate. Only the module's service files call this file (ADR-0002 section 4). Reads for staff never
 *      select pay: pay is only read through `listPayRates`, which services call only for viewers allowed to see it (3C).
 * @req 3C
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type {
  ContractKindId,
  PayUnitId,
  QualificationKindId,
  TeacherProfileData,
  TeacherStatusId,
} from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type TeachersDb = ModuleDb<"teachers">;

const QUALIFICATION_SELECT = {
  id: true,
  kind: true,
  title: true,
  level: true,
  issuer: true,
  issuedOn: true,
  expiresOn: true,
  fileKey: true,
  createdAt: true,
} as const;

// [VI] fileKey không nằm trong danh sách hợp đồng: chỉ đọc khi mở file. / [EN] fileKey stays out of contract lists:
//      it is only read when opening the file.
const CONTRACT_SELECT = {
  id: true,
  kind: true,
  startsOn: true,
  endsOn: true,
  nonSolicitation: true,
  note: true,
  createdAt: true,
} as const;

/**
 * [VI] Danh sách GV có lọc trạng thái và tìm theo tên không dấu. Kèm ngày hợp đồng (không kèm file) để báo tình trạng.
 * [EN] Teacher list filtered by status and searched by accent-free name. Includes contract dates (not files) for the
 *      status badge.
 * @req 3C
 */
export function listTeachers(
  db: TeachersDb,
  filter: { status?: TeacherStatusId; search?: string; skip: number; take: number },
) {
  const where = {
    anonymizedAt: null,
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.search ? { searchName: { contains: filter.search } } : {}),
  };
  return Promise.all([
    db.teacher.findMany({
      where,
      select: {
        id: true,
        userId: true,
        fullName: true,
        specialization: true,
        status: true,
        startedOn: true,
        _count: { select: { qualifications: true } },
        contracts: { select: { startsOn: true, endsOn: true } },
      },
      orderBy: [{ status: "asc" }, { searchName: "asc" }],
      skip: filter.skip,
      take: filter.take,
    }),
    db.teacher.count({ where }),
  ]);
}

/**
 * [VI] Số GV theo trạng thái (cho các nút lọc). / [EN] Teacher counts per status (for the filter chips).
 * @req 3C
 */
export function countTeachersByStatus(db: TeachersDb) {
  return db.teacher.groupBy({
    by: ["status"],
    where: { anonymizedAt: null },
    _count: { _all: true },
  });
}

/**
 * [VI] Tìm nhanh GV cho ô `Ctrl+K`. / [EN] Quick teacher search for `Ctrl+K`.
 * @req 3C
 */
export function searchTeachers(db: TeachersDb, search: string, take: number) {
  return db.teacher.findMany({
    where: { anonymizedAt: null, searchName: { contains: search } },
    select: { id: true, fullName: true, specialization: true, status: true },
    orderBy: [{ status: "asc" }, { searchName: "asc" }],
    take,
  });
}

/**
 * [VI] Hồ sơ GV kèm bằng cấp và hợp đồng (không có lương). / [EN] Teacher profile with qualifications and contracts
 *      (no pay).
 * @req 3C
 */
export function findTeacherProfile(db: TeachersDb, where: { id: string } | { userId: string }) {
  return db.teacher.findFirst({
    where: { ...where, anonymizedAt: null },
    select: {
      id: true,
      userId: true,
      branchId: true,
      fullName: true,
      phone: true,
      email: true,
      specialization: true,
      startedOn: true,
      status: true,
      leftAt: true,
      createdAt: true,
      qualifications: { select: QUALIFICATION_SELECT, orderBy: { createdAt: "asc" } },
      contracts: { select: CONTRACT_SELECT, orderBy: { startsOn: "desc" } },
    },
  });
}

/**
 * [VI] GV tối thiểu để kiểm trước khi ghi. / [EN] Minimal teacher row checked before a write.
 * @req 3C
 */
export function findTeacherMinimal(db: TeachersDb, id: string) {
  return db.teacher.findFirst({
    where: { id, anonymizedAt: null },
    select: { id: true, userId: true, fullName: true, status: true },
  });
}

/**
 * [VI] userId của mọi hồ sơ GV (để tìm tài khoản GV chưa có hồ sơ). / [EN] userIds of every teacher profile (to find
 *      teacher accounts without one).
 * @req 3C
 */
export async function teacherUserIds(db: TeachersDb): Promise<string[]> {
  const rows = await db.teacher.findMany({ select: { userId: true } });
  return rows.map((row) => row.userId);
}

/**
 * [VI] Hồ sơ GV của một tài khoản có chưa. / [EN] Whether an account already has a teacher profile.
 * @req 3C
 */
export function findTeacherByUser(db: TeachersDb, userId: string) {
  return db.teacher.findUnique({ where: { userId }, select: { id: true } });
}

/**
 * [VI] Tạo hồ sơ GV. / [EN] Creates a teacher profile.
 * @req 3C
 */
export function insertTeacher(
  db: TeachersDb,
  data: { userId: string; branchId: string; fullName: string },
) {
  return db.teacher.create({ data, select: { id: true } });
}

/**
 * [VI] Ghi hồ sơ GV đã kiểm. / [EN] Saves a validated teacher profile.
 * @req 3C
 */
export async function updateTeacher(db: TeachersDb, id: string, data: TeacherProfileData) {
  await db.teacher.update({ where: { id }, data });
}

/**
 * [VI] Đổi trạng thái nếu vẫn đúng trạng thái cũ (chống hai người bấm cùng lúc). Trả true nếu có đổi.
 * [EN] Changes status only if it is still the old one (guards against two admins at once). Returns true if changed.
 * @req 3C, 5
 */
export async function changeTeacherStatus(
  db: TeachersDb,
  input: { id: string; from: TeacherStatusId; to: TeacherStatusId; now: Date },
): Promise<boolean> {
  const { count } = await db.teacher.updateMany({
    where: { id: input.id, status: input.from },
    data: { status: input.to, leftAt: input.to === "LEFT" ? input.now : null },
  });
  return count === 1;
}

/**
 * [VI] Thêm bằng cấp. / [EN] Adds a qualification.
 * @req 3C
 */
export function insertQualification(
  db: TeachersDb,
  data: {
    teacherId: string;
    kind: QualificationKindId;
    title: string;
    level: string | null;
    issuer: string | null;
    issuedOn: Date | null;
    expiresOn: Date | null;
    fileKey: string | null;
    createdById: string;
  },
) {
  return db.teacherQualification.create({ data, select: { id: true } });
}

/**
 * [VI] Một bằng cấp của một GV. / [EN] One qualification of one teacher.
 * @req 3C
 */
export function findQualification(db: TeachersDb, teacherId: string, id: string) {
  return db.teacherQualification.findFirst({
    where: { id, teacherId },
    select: {
      id: true,
      title: true,
      kind: true,
      fileKey: true,
      teacher: { select: { userId: true } },
    },
  });
}

/**
 * [VI] Xóa một bằng cấp. / [EN] Deletes a qualification.
 * @req 3C
 */
export async function deleteQualification(db: TeachersDb, id: string) {
  await db.teacherQualification.delete({ where: { id } });
}

/**
 * [VI] Lưu một hợp đồng. / [EN] Saves a contract.
 * @req 3C, 1
 */
export function insertContract(
  db: TeachersDb,
  data: {
    teacherId: string;
    kind: ContractKindId;
    startsOn: Date;
    endsOn: Date | null;
    note: string | null;
    fileKey: string;
    createdById: string;
  },
) {
  return db.teacherContract.create({
    data: { ...data, nonSolicitation: true },
    select: { id: true },
  });
}

/**
 * [VI] File của một hợp đồng. / [EN] The file of one contract.
 * @req 3C
 */
export function findContractFile(db: TeachersDb, teacherId: string, id: string) {
  return db.teacherContract.findFirst({
    where: { id, teacherId },
    select: { id: true, fileKey: true, startsOn: true },
  });
}

/**
 * [VI] Mọi mức lương của một GV, mới nhất trước. Chỉ gọi khi người xem được xem lương (3C).
 * [EN] Every pay rate of a teacher, newest first. Only called for viewers allowed to see pay (3C).
 * @req 3C
 */
export function listPayRates(db: TeachersDb, teacherId: string) {
  return db.teacherPayRate.findMany({
    where: { teacherId },
    select: {
      id: true,
      unit: true,
      amountVnd: true,
      effectiveFrom: true,
      note: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { effectiveFrom: "desc" },
  });
}

/**
 * [VI] Mức lương đang áp dụng của nhiều GV (cho danh sách của Chủ TT). / [EN] Pay rates in force for many teachers (for
 *      the owner's list).
 * @req 3C
 */
export function listPayRatesFor(db: TeachersDb, teacherIds: readonly string[], until: Date) {
  return db.teacherPayRate.findMany({
    where: { teacherId: { in: [...teacherIds] }, effectiveFrom: { lte: until } },
    select: { teacherId: true, unit: true, amountVnd: true, effectiveFrom: true },
    orderBy: { effectiveFrom: "desc" },
  });
}

/**
 * [VI] Mức lương cùng ngày áp dụng (nếu có) để ghi đè. / [EN] The rate on the same effective date (if any), to replace.
 * @req 3C
 */
export function findPayRateOn(db: TeachersDb, teacherId: string, effectiveFrom: Date) {
  return db.teacherPayRate.findUnique({
    where: { teacherId_effectiveFrom: { teacherId, effectiveFrom } },
    select: { id: true, unit: true, amountVnd: true },
  });
}

/**
 * [VI] Đặt mức lương cho một ngày áp dụng (thêm mới hoặc thay mức cùng ngày). / [EN] Sets the rate for an effective
 *      date (insert, or replace the one on the same date).
 * @req 3C
 */
export function upsertPayRate(
  db: TeachersDb,
  data: {
    teacherId: string;
    unit: PayUnitId;
    amountVnd: number;
    effectiveFrom: Date;
    note: string | null;
    createdById: string;
  },
) {
  const { teacherId, effectiveFrom, ...rest } = data;
  return db.teacherPayRate.upsert({
    where: { teacherId_effectiveFrom: { teacherId, effectiveFrom } },
    create: data,
    update: rest,
    select: { id: true },
  });
}

const BRIEF_SELECT = {
  id: true,
  userId: true,
  fullName: true,
  status: true,
  specialization: true,
} as const;

/**
 * [VI] Thông tin tối thiểu của nhiều GV (G2-03: module classes). Không có lương, liên lạc.
 * [EN] Minimal data for several teachers (G2-03: the classes module). No pay, no contacts.
 * @req 3C, 3D
 */
export function findTeacherBriefs(db: TeachersDb, ids: readonly string[]) {
  return db.teacher.findMany({ where: { id: { in: [...ids] } }, select: BRIEF_SELECT });
}

/**
 * [VI] GV đang dạy (để chọn gán vào lớp), theo tên. / [EN] Active teachers (to pick for a class), by name.
 * @req 3D
 */
export function listActiveTeacherBriefs(db: TeachersDb) {
  return db.teacher.findMany({
    where: { status: "ACTIVE", anonymizedAt: null },
    select: BRIEF_SELECT,
    orderBy: { fullName: "asc" },
    take: 200,
  });
}

// ───────────── G2-22: nhập Excel / Excel import ─────────────

/**
 * [VI] GV còn hồ sơ có cùng SĐT hoặc email. / [EN] A non-anonymised teacher with the same phone or email.
 * @req T
 */
export function findTeacherByContact(
  db: TeachersDb,
  contact: { phone: string | null; email: string | null },
) {
  const or = [
    ...(contact.phone ? [{ phone: contact.phone }] : []),
    ...(contact.email ? [{ email: contact.email }] : []),
  ];
  if (or.length === 0) return Promise.resolve(null);
  return db.teacher.findFirst({
    where: { anonymizedAt: null, OR: or },
    select: { id: true, userId: true },
    orderBy: { createdAt: "asc" },
  });
}

/** [VI] Các ô nhập file có thể sửa, kèm tài khoản. / [EN] Import-editable fields plus the account. */
export function teacherImportFields(db: TeachersDb, teacherId: string) {
  return db.teacher.findUnique({
    where: { id: teacherId },
    select: { userId: true, phone: true, email: true, specialization: true, startedOn: true },
  });
}

/** [VI] Ghi các ô từ file. / [EN] Writes the fields from the file. */
export async function setTeacherImportFields(
  db: TeachersDb,
  teacherId: string,
  data: {
    phone: string | null;
    email: string | null;
    specialization: string | null;
    startedOn: Date | null;
  },
): Promise<void> {
  await db.teacher.update({ where: { id: teacherId }, data });
}

/**
 * [VI] Xóa hồ sơ GV (bằng cấp, hợp đồng, mức lương xóa theo). / [EN] Deletes a teacher profile (cascades).
 * @req T
 */
export async function deleteTeacher(db: TeachersDb, teacherId: string): Promise<void> {
  await db.teacher.delete({ where: { id: teacherId } });
}
