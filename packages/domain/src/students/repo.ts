/**
 * [VI] Truy cập DB của module students qua `ModuleDb<"students">`: Student, StudentStatusChange, Guardian,
 *      ParentalConsent. Chỉ service.ts gọi file này (ADR-0002 mục 4).
 * [EN] DB access for the students module via `ModuleDb<"students">`: Student, StudentStatusChange, Guardian,
 *      ParentalConsent. Only service.ts may call this file (ADR-0002 section 4).
 * @req 3A, 3B
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";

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
  },
) {
  return db.student.create({
    data: {
      userId: data.userId,
      code: data.code,
      fullName: data.fullName,
      dateOfBirth: data.dateOfBirth,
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
