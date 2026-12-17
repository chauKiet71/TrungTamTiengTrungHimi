/**
 * [VI] Truy cập DB của module students qua `ModuleDb<"students">`: Student, Guardian, ParentalConsent. Chỉ service.ts
 *      gọi file này (ADR-0002 mục 4).
 * [EN] DB access for the students module via `ModuleDb<"students">`: Student, Guardian, ParentalConsent. Only
 *      service.ts may call this file (ADR-0002 section 4).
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
