/**
 * [VI] Dữ liệu thử cho test đầu-cuối: tạo tài khoản tạm (tên bắt đầu bằng "e2e-"), bật 2FA với bí mật biết trước, và
 *      dọn sạch sau khi chạy. Chỉ chạy trên DB ở máy (localhost/127.0.0.1) để không bao giờ đụng dữ liệu thật; muốn
 *      chạy nơi khác phải đặt E2E_ALLOW_REMOTE_DB=1. Mật khẩu sinh ngẫu nhiên mỗi lần, không in ra đâu cả.
 * [EN] Test data for the end-to-end tests: creates throwaway accounts (names start with "e2e-"), turns on 2FA with a
 *      known secret, and cleans everything up afterwards. Runs only against a local DB (localhost/127.0.0.1) so real
 *      data is never touched; anything else needs E2E_ALLOW_REMOTE_DB=1. Passwords are random per run and never logged.
 * @req 13
 * @see implementation-plan G1-14
 */
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { hashPassword } from "@ttt/crypto";
import { createDbClient, type DbClient } from "@ttt/db";
import {
  accountsRuntime,
  confirmTwoFactorSetup,
  signIn,
  signOut,
  startTwoFactorSetup,
  TERMS_VERSION,
} from "@ttt/domain/accounts";
import { randomBytes } from "node:crypto";
import { TotpDevice } from "./totp";

/** [VI] Mọi tài khoản thử đều bắt đầu bằng chuỗi này. / [EN] Every test account name starts with this. */
export const E2E_PREFIX = "e2e-";

type Role = "OWNER" | "STAFF" | "TEACHER" | "STUDENT";

/** [VI] Một tài khoản thử. / [EN] One test account. */
export interface TestAccount {
  userId: string;
  username: string;
  displayName: string;
  password: string;
}

/** [VI] Tài khoản thử đã bật 2FA. / [EN] A test account with 2FA on. */
export interface TwoFactorAccount extends TestAccount {
  device: TotpDevice;
  recoveryCodes: string[];
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`[e2e] thiếu biến môi trường / missing env var: ${name}`);
  return value;
}

/**
 * [VI] Chặn chạy trên DB không ở máy, vì bước dọn dẹp xóa tài khoản. / [EN] Refuses a non-local DB, since cleanup deletes accounts.
 * @req 9
 */
export function assertLocalDatabase(): void {
  if (process.env.E2E_ALLOW_REMOTE_DB === "1") return;
  const host = new URL(requireEnv("DATABASE_URL")).hostname;
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `[e2e] DB không ở máy (${host}); đặt E2E_ALLOW_REMOTE_DB=1 nếu chắc chắn / DB is not local; set E2E_ALLOW_REMOTE_DB=1 if sure`,
    );
  }
}

let client: DbClient | undefined;

/**
 * [VI] Client DB dùng chung trong một tiến trình test. / [EN] The shared DB client of one test process.
 * @req 13
 */
export function testDb(): DbClient {
  assertLocalDatabase();
  client ??= createDbClient({ connectionString: requireEnv("DATABASE_URL"), maxConnections: 2 });
  return client;
}

/**
 * [VI] Mã lần chạy, do global-setup đặt, để tên tài khoản không trùng giữa các lần chạy.
 * [EN] The run id set by global-setup, so account names never clash between runs.
 */
function runId(): string {
  return process.env.E2E_RUN ?? "local";
}

/**
 * [VI] Tên đăng nhập thử: "e2e-<lần chạy>-<d|p>.<tên><4 ký tự ngẫu nhiên>" (d = máy tính, p = điện thoại), tối đa 32
 *      ký tự. Phần ngẫu nhiên giúp hook chạy lại sau test hỏng không tạo trùng tên.
 * [EN] Test username: "e2e-<run>-<d|p>.<name><4 random chars>" (d = desktop, p = phone), at most 32 characters. The
 *      random part keeps a hook that reruns after a failed test from reusing a name.
 * @req 13
 */
export function testUsername(project: string, name: string): string {
  const suffix = randomBytes(2).toString("hex");
  return `${E2E_PREFIX}${runId()}-${project.charAt(0)}.${name}${suffix}`.toLowerCase();
}

/**
 * [VI] Mật khẩu ngẫu nhiên đủ mạnh, có dấu và khoảng trắng như người dùng thật hay gõ.
 * [EN] A random strong password with accents and spaces, the way real users type them.
 * @req 13
 */
export function testPassword(): string {
  return `Học tiếng Trung ${randomBytes(5).toString("hex")} mỗi ngày`;
}

async function mainBranchId(db: DbClient): Promise<string> {
  const branch = await db.branch.findFirst({ orderBy: { createdAt: "asc" } });
  if (!branch) {
    throw new Error(
      "[e2e] chưa có cơ sở nào, chạy `pnpm db:seed` / no branch yet, run `pnpm db:seed`",
    );
  }
  return branch.id;
}

/**
 * [VI] Tạo tài khoản thử. `onboarded` = đã đổi mật khẩu và đồng ý điều khoản (bỏ qua trang "Bắt đầu").
 * [EN] Creates a test account. `onboarded` = password changed and terms accepted (skips the "Get started" page).
 * @req 13
 */
export async function createTestAccount(input: {
  project: string;
  name: string;
  role: Role;
  onboarded?: boolean;
}): Promise<TestAccount> {
  const db = testDb();
  const username = testUsername(input.project, input.name);
  const displayName = `E2E ${input.name}`;
  const password = testPassword();
  const branchId = input.role === "OWNER" ? null : await mainBranchId(db);
  const user = await db.user.create({
    data: {
      username,
      displayName,
      passwordHash: await hashPassword(password),
      status: "ACTIVE",
      roleGrants: { create: { role: input.role, branchId } },
      ...(input.onboarded === true && {
        mustChangePassword: false,
        termsAcceptances: { create: { termsVersion: TERMS_VERSION, acceptedAt: new Date() } },
      }),
    },
  });
  return { userId: user.id, username, displayName, password };
}

/**
 * [VI] Bật 2FA qua đúng hàm nghiệp vụ mà trang web dùng, giữ lại bí mật để test tự tính mã 6 số.
 * [EN] Turns on 2FA through the same domain functions the web uses, keeping the secret so tests can compute codes.
 * @req 13
 */
export async function enableTwoFactor(account: TestAccount): Promise<TwoFactorAccount> {
  const deps = await accountsRuntime();
  const signedIn = await signIn(deps, { username: account.username, password: account.password });
  if (!signedIn.ok)
    throw new Error(`[e2e] đăng nhập thất bại / sign-in failed: ${signedIn.reason}`);
  const started = await startTwoFactorSetup(deps, signedIn.token);
  if (!started.ok)
    throw new Error(`[e2e] không bật được 2FA / 2FA setup failed: ${started.reason}`);
  const device = new TotpDevice(started.secret);
  const confirmed = await confirmTwoFactorSetup(deps, signedIn.token, {
    code: await device.nextCode(),
  });
  if (!confirmed.ok) {
    throw new Error(`[e2e] mã 2FA bị từ chối / 2FA code refused: ${confirmed.reason}`);
  }
  await signOut(deps, signedIn.token);
  return { ...account, device, recoveryCodes: confirmed.recoveryCodes };
}

/**
 * [VI] Tạo tài khoản quản trị (mặc định Giáo vụ) đã xong mọi bước và đã bật 2FA.
 * [EN] Creates an admin account (staff by default) with every step done and 2FA on.
 * @req 13
 */
export async function createAdminAccount(
  project: string,
  name: string,
  role: "OWNER" | "STAFF" = "STAFF",
): Promise<TwoFactorAccount> {
  return enableTwoFactor(await createTestAccount({ project, name, role, onboarded: true }));
}

/**
 * [VI] Ngày sinh (dạng ô date yyyy-mm-dd) để HV luôn đúng `years` tuổi so với hôm nay.
 * [EN] A birth date (date-input format yyyy-mm-dd) that keeps a student exactly `years` old today.
 * @req 13
 */
export function birthDateForAge(years: number, today: Date = new Date()): string {
  return `${String(today.getUTCFullYear() - years)}-01-15`;
}

async function deleteScans(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const s3 = new S3Client({
    endpoint: requireEnv("S3_ENDPOINT"),
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: requireEnv("S3_ACCESS_KEY"),
      secretAccessKey: requireEnv("S3_SECRET_KEY"),
    },
  });
  const Bucket = requireEnv("S3_BUCKET");
  for (const Key of keys) await s3.send(new DeleteObjectCommand({ Bucket, Key }));
  s3.destroy();
}

/**
 * [VI] Xóa mọi dữ liệu thử: tài khoản "e2e-", hồ sơ HV/GV của họ, đồng ý phụ huynh và mọi file đã tải lên. Audit log giữ nguyên
 *      (chỉ ghi thêm, mục 9). Trả số tài khoản đã xóa.
 * [EN] Deletes all test data: "e2e-" accounts, their student/teacher records, parental consents and uploaded files. The audit log
 *      stays (append-only, section 9). Returns how many accounts were deleted.
 * @req 13
 */
export async function deleteTestData(): Promise<number> {
  const db = testDb();
  const users = await db.user.findMany({
    where: { username: { startsWith: E2E_PREFIX } },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);
  if (userIds.length === 0) return 0;
  // [VI] G2-22: tài khoản HV/GV nhập từ Excel không có tiền tố "e2e-"; lấy qua lô nhập do tài khoản e2e tạo rồi dọn
  //      cùng. Xóa file gốc trong kho và lô nhập (bản ghi của lô xóa theo).
  // [EN] G2-22: students/teachers imported from Excel lack the "e2e-" prefix; find them through batches created by e2e
  //      accounts and clean them up too. Delete the stored originals and the batches (items cascade).
  const batches = await db.importBatch.findMany({
    where: { createdById: { in: userIds } },
    select: {
      id: true,
      fileKey: true,
      items: { select: { entityType: true, entityId: true, action: true } },
    },
  });
  const created = batches.flatMap((batch) =>
    batch.items.filter((item) => item.action === "CREATED"),
  );
  const importedOwners = [
    ...(await db.student.findMany({
      where: {
        id: { in: created.filter((i) => i.entityType === "Student").map((i) => i.entityId) },
      },
      select: { userId: true },
    })),
    ...(await db.teacher.findMany({
      where: {
        id: { in: created.filter((i) => i.entityType === "Teacher").map((i) => i.entityId) },
      },
      select: { userId: true },
    })),
  ];
  for (const owner of importedOwners) if (owner.userId) userIds.push(owner.userId);
  await deleteScans(batches.flatMap((batch) => (batch.fileKey ? [batch.fileKey] : [])));
  await db.importBatch.deleteMany({ where: { id: { in: batches.map((batch) => batch.id) } } });
  // [VI] G2B-01: lead không có khóa ngoại tới tài khoản nên xóa theo người tạo (kể cả lead nhập từ Excel).
  // [EN] G2B-01: leads have no foreign key to accounts, so delete them by creator (imported leads included).
  await db.lead.deleteMany({ where: { createdById: { in: userIds } } });
  const students = await db.student.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const studentIds = students.map((student) => student.id);
  // [VI] G2-03: ghi danh và lớp chặn xóa HV/GV (Restrict). Xóa sự kiện outbox, ghi danh, lớp (lịch học và lịch sử GV
  //      xóa theo) và khóa học do tài khoản e2e tạo, trước khi xóa hồ sơ.
  // [EN] G2-03: enrollments and classes block student/teacher deletion (Restrict). Delete outbox events, enrollments,
  //      classes (slots and teacher history cascade) and courses created by e2e accounts before the profiles.
  const classes = await db.class.findMany({
    where: { createdById: { in: userIds } },
    select: { id: true },
  });
  const classIds = classes.map((item) => item.id);
  const enrollments = await db.enrollment.findMany({
    where: { OR: [{ classId: { in: classIds } }, { studentId: { in: studentIds } }] },
    select: { id: true },
  });
  const enrollmentIds = enrollments.map((item) => item.id);
  // [VI] G2-07: khoản thu chặn xóa ghi danh/HV/lớp, khoản đóng và biên nhận chặn xóa khoản thu (Restrict). Xóa biên
  //      nhận → khoản đóng → khoản thu (đợt, giảm giá, yêu cầu duyệt xóa theo).
  // [EN] G2-07: charges block enrollment/student/class deletion, payments and receipts block charge deletion
  //      (Restrict). Delete receipts → payments → charges (installments, discounts, approvals cascade).
  // [VI] G2-21: số dư, hoàn phí, bảo lưu, chuyển lớp của HV e2e (số dư/hoàn phí chặn xóa HV). Bản ghi chuyển lớp và
  //      bảo lưu không có khóa ngoại nên xóa theo HV.
  // [EN] G2-21: balances, refunds, reservations and transfers of e2e students (balances/refunds block student
  //      deletion). Transfers and reservations have no foreign keys, so delete them by student.
  // [VI] Hóa đơn điện tử (G2B-07): điều chỉnh trước, gốc sau. / [EN] E-invoices (G2B-07): adjustments first.
  await db.invoice.deleteMany({
    where: { studentId: { in: studentIds }, originalId: { not: null } },
  });
  await db.invoice.deleteMany({ where: { studentId: { in: studentIds } } });
  await db.balanceEntry.deleteMany({ where: { studentId: { in: studentIds } } });
  await db.refund.deleteMany({ where: { studentId: { in: studentIds } } });
  await db.reservation.deleteMany({ where: { studentId: { in: studentIds } } });
  await db.classTransfer.deleteMany({ where: { studentId: { in: studentIds } } });
  const charges = await db.charge.findMany({
    where: {
      OR: [
        { enrollmentId: { in: enrollmentIds } },
        { studentId: { in: studentIds } },
        { classId: { in: classIds } },
      ],
    },
    select: { id: true },
  });
  const chargeIds = charges.map((item) => item.id);
  const payments = await db.tuitionPayment.findMany({
    where: { chargeId: { in: chargeIds } },
    select: { id: true },
  });
  const paymentIds = payments.map((item) => item.id);
  await db.receipt.deleteMany({ where: { paymentId: { in: paymentIds } } });
  await db.tuitionPayment.deleteMany({ where: { id: { in: paymentIds } } });
  await db.charge.deleteMany({ where: { id: { in: chargeIds } } });
  await db.outbox.deleteMany({
    where: { aggregateId: { in: [...classIds, ...enrollmentIds, ...chargeIds, ...paymentIds] } },
  });
  await db.enrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
  // [VI] G2-08: tài liệu chặn xóa lớp (Restrict). Xóa file trong kho rồi xóa dòng tài liệu.
  // [EN] G2-08: materials block class deletion (Restrict). Delete the stored files, then the rows.
  const materials = await db.material.findMany({
    where: { OR: [{ classId: { in: classIds } }, { uploadedById: { in: userIds } }] },
    select: { id: true, fileKey: true },
  });
  await deleteScans(materials.map((item) => item.fileKey));
  await db.material.deleteMany({ where: { id: { in: materials.map((item) => item.id) } } });
  // [VI] G2-19: ngày nghỉ do tài khoản e2e thêm, kèm sự kiện và thông báo của nó (gửi cả Chủ TT/Giáo vụ có sẵn).
  // [EN] G2-19: days off added by e2e accounts, with their events and notifications (sent to seeded admins too).
  const holidays = await db.holiday.findMany({
    where: { createdById: { in: userIds } },
    select: { id: true },
  });
  const holidayIds = holidays.map((item) => item.id);
  await db.notification.deleteMany({
    where: { OR: holidayIds.map((id) => ({ dedupeKey: { startsWith: `holiday:${id}` } })) },
  });
  await db.outbox.deleteMany({ where: { aggregateId: { in: holidayIds } } });
  await db.holiday.deleteMany({ where: { id: { in: holidayIds } } });
  // [VI] G2-20: lượt học bù và khách của buổi chặn xóa HV (Restrict). / [EN] G2-20: make-ups and guests block students.
  await db.makeupBooking.deleteMany({ where: { studentId: { in: studentIds } } });
  await db.sessionGuest.deleteMany({ where: { studentId: { in: studentIds } } });
  // [VI] G3-14: chat của tài khoản e2e (nhóm lớp e2e, 1-1, hộp thư Trung tâm) chặn xóa lớp và tài khoản (Restrict).
  //      Xóa vi phạm, lần khóa, file đính kèm, tin, sự kiện tin, rồi cuộc trò chuyện (thành viên xóa theo). Lời mời,
  //      bạn bè, chặn xóa theo tài khoản (Cascade).
  // [EN] G3-14: chats of e2e accounts (e2e class groups, 1-1s, centre threads) block class and account deletion
  //      (Restrict). Delete violations, suspensions, attachments, messages, message events, then conversations
  //      (members cascade). Requests, friendships and blocks cascade with the account.
  const conversations = await db.conversation.findMany({
    where: {
      OR: [
        { classId: { in: classIds } },
        { userLowId: { in: userIds } },
        { userHighId: { in: userIds } },
        { ownerUserId: { in: userIds } },
      ],
    },
    select: { id: true },
  });
  const conversationIds = conversations.map((item) => item.id);
  const messages = await db.message.findMany({
    where: { OR: [{ conversationId: { in: conversationIds } }, { senderId: { in: userIds } }] },
    select: { id: true, fileKey: true },
  });
  const messageIds = messages.map((item) => item.id);
  await db.chatViolation.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { messageId: { in: messageIds } }] },
  });
  await db.chatSuspension.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { createdById: { in: userIds } }] },
  });
  await deleteScans(messages.flatMap((item) => (item.fileKey ? [item.fileKey] : [])));
  // [VI] G5-04: yêu cầu quét của tệp chat (không có khóa ngoại tới tin). / [EN] G5-04: chat file scan requests.
  await db.scanRequest.deleteMany({
    where: { subjectType: "chatMessage", subjectId: { in: messageIds } },
  });
  await db.message.deleteMany({ where: { id: { in: messageIds } } });
  await db.outbox.deleteMany({
    where: { aggregateId: { in: [...messageIds, ...conversationIds] } },
  });
  await db.conversation.deleteMany({ where: { id: { in: conversationIds } } });
  // [VI] G6-01: bài đánh giá giữ lớp và điểm giữ HV (Restrict); xóa điểm của HV thử rồi bài của lớp thử (điểm theo bài
  //      tự xóa theo). / [EN] G6-01: assessments hold classes and grades hold students (Restrict); delete test
  //      students' grades, then test classes' assessments (their grades cascade).
  await db.grade.deleteMany({ where: { studentId: { in: studentIds } } });
  await db.assessment.deleteMany({ where: { classId: { in: classIds } } });
  await db.class.deleteMany({ where: { id: { in: classIds } } });
  await db.course.deleteMany({ where: { createdById: { in: userIds } } });
  const consents = await db.parentalConsent.findMany({
    where: { studentId: { in: studentIds } },
    select: { scanFileKey: true },
  });
  await deleteScans(
    consents.flatMap((consent) => (consent.scanFileKey ? [consent.scanFileKey] : [])),
  );
  await db.parentalConsent.deleteMany({ where: { studentId: { in: studentIds } } });
  await db.student.deleteMany({ where: { id: { in: studentIds } } });
  // [VI] G2-02: hồ sơ GV chặn xóa tài khoản (Restrict); xóa file bằng cấp/hợp đồng rồi xóa hồ sơ (bảng con xóa theo).
  // [EN] G2-02: teacher profiles block account deletion (Restrict); delete qualification/contract files, then the
  //      profile (child tables cascade).
  const teachers = await db.teacher.findMany({
    where: { userId: { in: userIds } },
    select: {
      id: true,
      qualifications: { select: { fileKey: true } },
      contracts: { select: { fileKey: true } },
    },
  });
  await deleteScans(
    teachers.flatMap((teacher) => [
      ...teacher.qualifications.flatMap((item) => (item.fileKey ? [item.fileKey] : [])),
      ...teacher.contracts.map((item) => item.fileKey),
    ]),
  );
  // [VI] G6-02: dòng lương đã chốt giữ hồ sơ GV (Restrict). / [EN] G6-02: frozen payroll lines hold teachers (Restrict).
  await db.payrollLine.deleteMany({
    where: { teacherId: { in: teachers.map((teacher) => teacher.id) } },
  });
  await db.teacher.deleteMany({ where: { id: { in: teachers.map((teacher) => teacher.id) } } });
  // [VI] G2-09: dòng ảnh đại diện xóa theo tài khoản (Cascade), nhưng file trong kho phải xóa riêng.
  // [EN] G2-09: avatar rows cascade with the account, but the stored files must be deleted separately.
  const photos = await db.profilePhoto.findMany({
    where: { userId: { in: userIds } },
    select: { id: true, fileKey: true },
  });
  await deleteScans(photos.map((item) => item.fileKey));
  // [VI] G5-04: yêu cầu quét ảnh đại diện. / [EN] G5-04: avatar scan requests.
  await db.scanRequest.deleteMany({
    where: { subjectType: "profilePhoto", subjectId: { in: photos.map((item) => item.id) } },
  });
  // [VI] G2-13: sự kiện duyệt ảnh và đổi tài khoản ngân hàng của người thử; thông báo xóa theo tài khoản (Cascade).
  // [EN] G2-13: avatar review and bank change events of test users; notifications cascade with the account.
  await db.outbox.deleteMany({
    where: { aggregateId: { in: [...photos.map((item) => item.id), ...userIds] } },
  });
  // [VI] G6-05: lần gửi thông báo của admin e2e và thông báo của nó. / [EN] G6-05: e2e broadcasts and their notices.
  const broadcasts = await db.broadcast.findMany({
    where: { sentById: { in: userIds } },
    select: { id: true },
  });
  await db.notification.deleteMany({
    where: { dedupeKey: { in: broadcasts.map((item) => `broadcast:${item.id}`) } },
  });
  await db.broadcast.deleteMany({ where: { sentById: { in: userIds } } });
  const deleted = await db.user.deleteMany({ where: { id: { in: userIds } } });
  return deleted.count;
}

/**
 * [VI] Đóng kết nối DB của tiến trình. / [EN] Closes the process DB connection.
 * @req 13
 */
export async function closeTestDb(): Promise<void> {
  await client?.$disconnect();
  client = undefined;
}
