/**
 * [VI] Mỗi model Prisma thuộc đúng một chủ: một module nghiệp vụ, `kernel` (outbox, consumer), `audit` hoặc `ops`
 *      (giám sát hệ thống, G1-15).
 *      `ModuleDb<M>` chỉ để lộ các model của chủ M, nên repo của module này gọi model của module khác
 *      là lỗi biên dịch. `$queryRaw` và `$transaction` không có trong `ModuleDb` (ADR-0002 mục 4.3).
 *      Thêm model mới mà quên khai chủ ở đây thì `tsc` báo lỗi.
 * [EN] Every Prisma model has exactly one owner: a business module, `kernel` (outbox, consumers), `audit` or `ops`
 *      (system monitoring, G1-15).
 *      `ModuleDb<M>` exposes only M's models, so a repo touching another module's model fails to compile.
 *      `$queryRaw` and `$transaction` are not part of `ModuleDb` (ADR-0002 section 4.3).
 *      Adding a model without declaring its owner here is a `tsc` error.
 * @req 7, 9
 * @see ADR-0002
 */
import type { Prisma } from "./generated/prisma/client";

/**
 * [VI] 24 module nghiệp vụ, đúng như packages/domain/module-tiers.json (test đối chiếu hai danh sách).
 * [EN] The 24 business modules, as in packages/domain/module-tiers.json (a test keeps the two in sync).
 */
export const DOMAIN_MODULES = [
  "accounts",
  "courses",
  "holidays",
  "students",
  "teachers",
  "schedule",
  "classes",
  "notifications",
  "attendance",
  "materials",
  "grades",
  "friendships",
  "tuition",
  "moderation",
  "scans",
  "payroll",
  "calls",
  "leads",
  "payments",
  "academic",
  "invoicing",
  "chat",
  "imports",
  "reports",
] as const;

export type DomainModule = (typeof DOMAIN_MODULES)[number];

/** [VI] Chủ của một model. / [EN] The owner of a model. */
export type ModelOwner = DomainModule | "kernel" | "audit" | "ops";

/**
 * [VI] Bảng model → chủ. `satisfies` bắt buộc đủ mọi model, không thừa, không thiếu.
 * [EN] Model → owner map. `satisfies` forces every model to be listed, no more and no fewer.
 */
export const modelOwner = {
  Branch: "accounts",
  User: "accounts",
  RoleGrant: "accounts",
  AuthSession: "accounts",
  TermsAcceptance: "accounts",
  TotpSecret: "accounts",
  TotpRecoveryCode: "accounts",
  ProfilePhoto: "accounts",
  Student: "students",
  StudentStatusChange: "students",
  Guardian: "students",
  ParentalConsent: "students",
  Teacher: "teachers",
  TeacherQualification: "teachers",
  TeacherContract: "teachers",
  TeacherPayRate: "teachers",
  Course: "courses",
  Class: "classes",
  ClassSlot: "classes",
  ClassTeacher: "classes",
  ClassSession: "schedule",
  AttendanceRecord: "attendance",
  AttendanceSheet: "attendance",
  Material: "materials",
  Assessment: "grades",
  Grade: "grades",
  PayrollRun: "payroll",
  PayrollLine: "payroll",
  Notification: "notifications",
  Broadcast: "notifications",
  PushSubscription: "notifications",
  PushDelivery: "notifications",
  TuitionSettings: "tuition",
  BankAccount: "tuition",
  Charge: "tuition",
  Installment: "tuition",
  ChargeDiscount: "tuition",
  ApprovalRequest: "tuition",
  TuitionPayment: "tuition",
  Receipt: "tuition",
  PaymentCode: "payments",
  BankTransaction: "payments",
  Holiday: "holidays",
  SessionGuest: "schedule",
  AcademicPolicy: "academic",
  MakeupBooking: "academic",
  BalanceEntry: "tuition",
  Refund: "tuition",
  ClassTransfer: "academic",
  Reservation: "academic",
  ImportBatch: "imports",
  ImportItem: "imports",
  Lead: "leads",
  LeadAppointment: "leads",
  PlacementTest: "leads",
  TrialLesson: "leads",
  WaitlistEntry: "leads",
  InvoiceSettings: "invoicing",
  InvoiceBuyer: "invoicing",
  Invoice: "invoicing",
  FriendshipSettings: "friendships",
  FriendRequest: "friendships",
  Friendship: "friendships",
  UserBlock: "friendships",
  Conversation: "chat",
  ConversationMember: "chat",
  Message: "chat",
  ChatViolation: "moderation",
  ChatSuspension: "moderation",
  Enrollment: "classes",
  CallRoom: "calls",
  CallParticipantLog: "calls",
  AuditLog: "audit",
  Outbox: "kernel",
  ConsumedEvent: "kernel",
  DeadLetter: "kernel",
  JobHeartbeat: "ops",
  ErrorEvent: "ops",
  ScanRequest: "scans",
} as const satisfies Record<Prisma.ModelName, ModelOwner>;

type OwnerMap = typeof modelOwner;

/**
 * [VI] Tên thuộc tính trên client (`user`, `roleGrant`…) của các model thuộc chủ O.
 * [EN] Client property names (`user`, `roleGrant`…) of the models owned by O.
 */
export type ModelsOf<O extends ModelOwner> = {
  [N in keyof OwnerMap]: OwnerMap[N] extends O ? Uncapitalize<N> : never;
}[keyof OwnerMap];

/**
 * [VI] Phần của transaction client mà chủ O được phép dùng.
 * [EN] The slice of the transaction client that owner O may use.
 */
export type ModuleDb<O extends ModelOwner> = Pick<
  Prisma.TransactionClient,
  ModelsOf<O> & keyof Prisma.TransactionClient
>;
