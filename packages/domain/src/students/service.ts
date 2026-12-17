/**
 * [VI] Use case đồng ý của phụ huynh cho HV dưới 18 tuổi (3A, G1-10). Hai cách: Giáo vụ tải scan phiếu giấy đã ký, hoặc
 *      gửi mã SMS tới phụ huynh rồi nhập mã phụ huynh đọc lại (Chủ TT chốt 17/12/2026: Giáo vụ nhập mã). Ghi nhận xong
 *      thì tài khoản HV đang chờ được kích hoạt ngay trong cùng transaction, kèm audit log. Mọi use case kiểm policy
 *      trước (`account.manage`: Chủ TT, Giáo vụ).
 * [EN] Parental consent use cases for students under 18 (3A, G1-10). Two ways: staff upload the signed paper form, or
 *      send an SMS code to the guardian and type the code the guardian reads back (owner decision 17/12/2026: staff
 *      type the code). Once recorded, the waiting student account is activated in the same transaction, with an audit
 *      entry. Every use case checks policy first (`account.manage`: owner, staff).
 * @req 3A, 8.2, 3M
 * @see ADR-0002
 */
import { randomUUID } from "node:crypto";
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import {
  accountSummaries,
  activateAfterParentalConsent,
  toActor,
  type SessionView,
} from "../accounts";
import type { FileStore } from "../kernel/file-store";
import type { DbClient, Transact } from "../kernel/runtime";
import type { SmsSender } from "../kernel/sms";
import type { ConsentOtpStore } from "./otp-store";
import * as repo from "./repo";
import {
  adultCutoff,
  ageOn,
  CONSENT_CODE_SECONDS,
  CONSENT_RESEND_SECONDS,
  consentSmsText,
  isAcceptableSigningDate,
  maskPhone,
  MAX_SCAN_BYTES,
  parseIsoDate,
  SCAN_EXTENSION,
  sniffScanType,
  vnToday,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface StudentsDeps {
  db: DbClient;
  transact: Transact;
  files: FileStore;
  sms: SmsSender;
  otp: ConsentOtpStore;
  /** [VI] Địa chỉ app ghi trong SMS. / [EN] App address used in SMS text. */
  appUrl: string;
  now: () => Date;
}

/** [VI] Một phụ huynh trên màn hình quản trị. / [EN] One guardian on the admin screen. */
export interface GuardianView {
  id: string;
  fullName: string;
  relationship: string;
  phone: string;
  phoneMasked: string;
}

/** [VI] Một HV đang chờ đồng ý. / [EN] One student awaiting consent. */
export interface AwaitingConsentView {
  studentId: string;
  code: string;
  fullName: string;
  age: number;
  account: { username: string; status: string } | null;
  guardians: GuardianView[];
}

/** [VI] Một lần ghi nhận gần đây. / [EN] One recent consent record. */
export interface RecentConsentView {
  id: string;
  studentCode: string;
  studentName: string;
  guardianName: string;
  relationship: string;
  method: "PAPER_SCAN" | "GUARDIAN_OTP";
  recordedAt: Date;
  hasScan: boolean;
}

/** [VI] Lỗi dùng chung. / [EN] Shared failures. */
type CommonFailure =
  | { ok: false; reason: "forbidden" }
  | { ok: false; reason: "not_found" | "not_minor" | "already_consented" };

/** [VI] Kết quả màn hình hàng chờ. / [EN] Consent queue outcome. */
export type ConsentQueueResult =
  | { ok: true; awaiting: AwaitingConsentView[]; recent: RecentConsentView[] }
  | { ok: false; reason: "forbidden" };

/** [VI] Kết quả ghi nhận phiếu giấy. / [EN] Paper form outcome. */
export type PaperConsentResult =
  | { ok: true; accountActivated: boolean }
  | CommonFailure
  | { ok: false; reason: "invalid_date" | "file_missing" | "file_too_large" | "file_type" };

/** [VI] Kết quả gửi mã. / [EN] Code send outcome. */
export type SendCodeResult =
  | { ok: true; phoneMasked: string; expiresInSeconds: number; resendAfterSeconds: number }
  | CommonFailure
  | { ok: false; reason: "resend_too_soon" | "daily_limit"; retryAfterSeconds: number }
  | { ok: false; reason: "sms_unavailable" };

/** [VI] Kết quả nhập mã. / [EN] Code entry outcome. */
export type ConfirmCodeResult =
  | { ok: true; accountActivated: boolean }
  | CommonFailure
  | { ok: false; reason: "invalid_code" | "no_code" | "too_many_wrong" }
  | { ok: false; reason: "wrong_code"; attemptsLeft: number };

/** [VI] Kết quả mở file scan. / [EN] Scan link outcome. */
export type ScanLinkResult =
  { ok: true; url: string } | { ok: false; reason: "forbidden" | "not_found" };

const Ids = z.object({ studentId: z.uuid(), guardianId: z.uuid() });

/**
 * [VI] Người đang thao tác có được ghi nhận đồng ý không. / [EN] Whether the acting user may record consent.
 */
function allowed(deps: StudentsDeps, session: SessionView): boolean {
  return can(toActor(session, deps.now()), "account.manage").allowed;
}

function primaryRole(session: SessionView): Role {
  const role = session.user.roles[0];
  if (!role) throw new Error("[students] phiên không có vai trò / session without a role");
  return role;
}

/**
 * [VI] Hàng chờ: HV dưới 18 chưa có đồng ý (kèm phụ huynh, tài khoản), và 10 lần ghi nhận gần nhất.
 * [EN] The queue: under-18 students without consent (with guardians and account), plus the 10 latest records.
 * @req 3A
 */
export async function consentQueue(
  deps: StudentsDeps,
  session: SessionView,
): Promise<ConsentQueueResult> {
  if (!allowed(deps, session)) return { ok: false, reason: "forbidden" };
  const today = vnToday(deps.now());
  const [students, recent] = await Promise.all([
    repo.listAwaitingConsent(deps.db, adultCutoff(today)),
    repo.listRecentConsents(deps.db, 10),
  ]);
  const accounts = await accountSummaries(
    deps.db,
    students.flatMap((student) => (student.userId ? [student.userId] : [])),
  );
  return {
    ok: true,
    awaiting: students.map((student) => {
      const account = student.userId ? accounts.get(student.userId) : undefined;
      return {
        studentId: student.id,
        code: student.code,
        fullName: student.fullName,
        age: ageOn(student.dateOfBirth, today),
        account: account ? { username: account.username, status: account.status } : null,
        guardians: student.guardians.map((guardian) => ({
          ...guardian,
          phoneMasked: maskPhone(guardian.phone),
        })),
      };
    }),
    recent: recent.map((row) => ({
      id: row.id,
      studentCode: row.student.code,
      studentName: row.student.fullName,
      guardianName: row.guardian.fullName,
      relationship: row.guardian.relationship,
      method: row.method,
      recordedAt: row.createdAt,
      hasScan: row.scanFileKey !== null,
    })),
  };
}

/**
 * [VI] Tìm HV + phụ huynh và kiểm điều kiện chung: có thật, phụ huynh của đúng HV, còn dưới 18, chưa có đồng ý.
 * [EN] Loads student + guardian and checks the shared conditions: exists, the guardian belongs to the student, still
 *      under 18, no consent yet.
 */
async function loadTarget(deps: StudentsDeps, studentId: string, guardianId: string) {
  const target = await repo.findConsentTarget(deps.db, studentId, guardianId);
  const guardian = target?.guardians[0];
  if (!target || !guardian || target.endedAt) return { ok: false, reason: "not_found" } as const;
  if (ageOn(target.dateOfBirth, vnToday(deps.now())) >= 18) {
    return { ok: false, reason: "not_minor" } as const;
  }
  if (target._count.consents > 0) return { ok: false, reason: "already_consented" } as const;
  return { ok: true, target, guardian } as const;
}

/**
 * [VI] Ghi bản đồng ý, kích hoạt tài khoản HV đang chờ, ghi audit, tất cả trong một transaction.
 * [EN] Inserts the consent, activates the waiting student account and writes the audit entry, in one transaction.
 */
async function saveConsent(
  deps: StudentsDeps,
  session: SessionView,
  input: {
    studentId: string;
    guardianId: string;
    userId: string | null;
    relationship: string;
    method: "PAPER_SCAN" | "GUARDIAN_OTP";
    scanFileKey?: string;
    givenAt: Date;
    ipAddress?: string;
  },
): Promise<boolean> {
  const now = deps.now();
  return deps.transact(async (tx) => {
    const consent = await repo.insertConsent(tx, {
      studentId: input.studentId,
      guardianId: input.guardianId,
      method: input.method,
      scanFileKey: input.scanFileKey,
      otpVerifiedAt: input.method === "GUARDIAN_OTP" ? now : undefined,
      givenAt: input.givenAt,
      recordedById: session.user.id,
    });
    const accountActivated = input.userId
      ? await activateAfterParentalConsent(tx, input.userId)
      : false;
    await recordAudit(tx, {
      actor: { kind: "user", userId: session.user.id, role: primaryRole(session) },
      action: "student.parentalConsentRecorded",
      resource: { type: "Student", id: input.studentId },
      ip: input.ipAddress,
      metadata: {
        consentId: consent.id,
        method: input.method,
        guardianRelationship: input.relationship,
        accountActivated,
      },
    });
    return accountActivated;
  });
}

/**
 * [VI] Cách 1: Giáo vụ tải scan phiếu giấy phụ huynh đã ký. Nhận PDF, JPEG, PNG, WebP tới 10 MB, xét theo nội dung
 *      file. Ngày ký không ở tương lai và không quá 1 năm. Ghi DB lỗi thì xóa file vừa tải để không sót file mồ côi.
 * [EN] Method 1: staff upload the paper form the guardian signed. PDF, JPEG, PNG or WebP up to 10 MB, judged by content.
 *      The signing date is not in the future and at most a year old. If the DB write fails the uploaded file is
 *      deleted so no orphan is left behind.
 * @req 3A, 8.2, 9
 */
export async function recordPaperConsent(
  deps: StudentsDeps,
  session: SessionView,
  input: {
    studentId: string;
    guardianId: string;
    signedOn: string;
    file: Uint8Array | null;
    ipAddress?: string;
  },
): Promise<PaperConsentResult> {
  if (!allowed(deps, session)) return { ok: false, reason: "forbidden" };
  const ids = Ids.safeParse(input);
  if (!ids.success) return { ok: false, reason: "not_found" };
  const signedOn = parseIsoDate(input.signedOn);
  if (!signedOn || !isAcceptableSigningDate(signedOn, vnToday(deps.now()))) {
    return { ok: false, reason: "invalid_date" };
  }
  if (!input.file || input.file.byteLength === 0) return { ok: false, reason: "file_missing" };
  if (input.file.byteLength > MAX_SCAN_BYTES) return { ok: false, reason: "file_too_large" };
  const type = sniffScanType(input.file);
  if (!type) return { ok: false, reason: "file_type" };

  const loaded = await loadTarget(deps, ids.data.studentId, ids.data.guardianId);
  if (!loaded.ok) return loaded;
  const { target, guardian } = loaded;

  const key = `consents/${target.id}/${randomUUID()}.${SCAN_EXTENSION[type]}`;
  await deps.files.put(key, input.file, type);
  try {
    const accountActivated = await saveConsent(deps, session, {
      studentId: target.id,
      guardianId: guardian.id,
      userId: target.userId,
      relationship: guardian.relationship,
      method: "PAPER_SCAN",
      scanFileKey: key,
      givenAt: signedOn,
      ipAddress: input.ipAddress,
    });
    return { ok: true, accountActivated };
  } catch (error) {
    await deps.files.delete(key).catch(() => undefined);
    throw error;
  }
}

/**
 * [VI] Cách 2, bước 1: gửi mã 6 số tới số điện thoại phụ huynh. Gửi lại sau 60 giây, tối đa 5 tin/ngày. Gửi lỗi thì hủy
 *      mã. Ghi audit (theo dõi chi phí và lạm dụng), không ghi mã.
 * [EN] Method 2, step 1: send a 6-digit code to the guardian's phone. Resend after 60 seconds, at most 5 a day. A failed
 *      send cancels the code. Audited (cost and abuse tracking), without the code.
 * @req 3A, 9
 */
export async function sendConsentCode(
  deps: StudentsDeps,
  session: SessionView,
  input: { studentId: string; guardianId: string; ipAddress?: string },
): Promise<SendCodeResult> {
  if (!allowed(deps, session)) return { ok: false, reason: "forbidden" };
  const ids = Ids.safeParse(input);
  if (!ids.success) return { ok: false, reason: "not_found" };
  const loaded = await loadTarget(deps, ids.data.studentId, ids.data.guardianId);
  if (!loaded.ok) return loaded;
  const { target, guardian } = loaded;

  const issued = await deps.otp.issue(target.id, guardian.id);
  if (!issued.ok) return issued;
  try {
    await deps.sms.send(
      guardian.phone,
      consentSmsText({ studentName: target.fullName, code: issued.code, appUrl: deps.appUrl }),
    );
  } catch (error) {
    await deps.otp.cancel(target.id, guardian.id);
    console.error(
      "[students] consent SMS failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { ok: false, reason: "sms_unavailable" };
  }
  await recordAudit(deps.db, {
    actor: { kind: "user", userId: session.user.id, role: primaryRole(session) },
    action: "student.consentSmsSent",
    resource: { type: "Student", id: target.id },
    ip: input.ipAddress,
    metadata: { guardianRelationship: guardian.relationship },
  });
  return {
    ok: true,
    phoneMasked: maskPhone(guardian.phone),
    expiresInSeconds: CONSENT_CODE_SECONDS,
    resendAfterSeconds: CONSENT_RESEND_SECONDS,
  };
}

/**
 * [VI] Cách 2, bước 2: Giáo vụ nhập mã phụ huynh đọc lại. Đúng thì ghi nhận đồng ý và kích hoạt tài khoản.
 * [EN] Method 2, step 2: staff type the code the guardian reads back. Correct means consent is recorded and the account
 *      activated.
 * @req 3A, 8.2
 */
export async function confirmConsentCode(
  deps: StudentsDeps,
  session: SessionView,
  input: { studentId: string; guardianId: string; code: string; ipAddress?: string },
): Promise<ConfirmCodeResult> {
  if (!allowed(deps, session)) return { ok: false, reason: "forbidden" };
  const ids = Ids.safeParse(input);
  if (!ids.success) return { ok: false, reason: "not_found" };
  const code = input.code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, reason: "invalid_code" };
  const loaded = await loadTarget(deps, ids.data.studentId, ids.data.guardianId);
  if (!loaded.ok) return loaded;
  const { target, guardian } = loaded;

  const checked = await deps.otp.verify(target.id, guardian.id, code);
  if (!checked.ok) return checked;
  const accountActivated = await saveConsent(deps, session, {
    studentId: target.id,
    guardianId: guardian.id,
    userId: target.userId,
    relationship: guardian.relationship,
    method: "GUARDIAN_OTP",
    givenAt: deps.now(),
    ipAddress: input.ipAddress,
  });
  return { ok: true, accountActivated };
}

/**
 * [VI] Link tạm 5 phút để xem file scan. Mỗi lần mở ghi audit (phiếu có thông tin phụ huynh, mục 3M).
 * [EN] A 5-minute link to view a scan. Every opening is audited (the form holds guardian data, section 3M).
 * @req 3A, 3M, 9
 */
export async function consentScanLink(
  deps: StudentsDeps,
  session: SessionView,
  consentId: string,
): Promise<ScanLinkResult> {
  if (!allowed(deps, session)) return { ok: false, reason: "forbidden" };
  if (!z.uuid().safeParse(consentId).success) return { ok: false, reason: "not_found" };
  const consent = await repo.findConsentScan(deps.db, consentId);
  if (!consent?.scanFileKey) return { ok: false, reason: "not_found" };
  const extension = consent.scanFileKey.split(".").pop() ?? "bin";
  const url = await deps.files.signedUrl(consent.scanFileKey, {
    downloadName: `dong-y-phu-huynh-${consent.student.code}.${extension}`,
  });
  await recordAudit(deps.db, {
    actor: { kind: "user", userId: session.user.id, role: primaryRole(session) },
    action: "student.consentScanViewed",
    resource: { type: "Student", id: consent.studentId },
    metadata: { consentId: consent.id },
  });
  return { ok: true, url };
}
