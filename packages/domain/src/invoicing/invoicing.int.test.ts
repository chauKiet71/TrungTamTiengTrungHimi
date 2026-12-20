/**
 * [VI] Test tích hợp hóa đơn điện tử (G2B-07) với Postgres thật: mỗi khoản đóng đúng một nháp; cài đặt cần 2FA và
 *      không lộ thông tin đăng nhập; phát hành qua môi trường thử; phát hành lại sau lỗi hỏi nhà cung cấp trước nên
 *      không trùng; Giáo vụ chỉ phát hành khi được cho phép; HV chỉ thấy và tải hóa đơn đã phát hành của mình; hoàn phí
 *      ra hóa đơn điều chỉnh gắn hóa đơn gốc; HV đổi người mua áp cho hóa đơn chưa phát hành; tác vụ tự phát hành báo
 *      lỗi; ô tình trạng đếm lỗi quá 24 giờ.
 * [EN] E-invoice integration tests (G2B-07) against a real Postgres: one draft per payment; settings need 2FA and never
 *      expose credentials; issuing through the sandbox; re-issuing after a failure asks the provider first so nothing
 *      is issued twice; staff issue only when allowed; students only see and download their own issued invoices; a
 *      refund creates an adjustment linked to the original; a student's buyer change reaches unissued invoices; the
 *      auto-issue job reports failures; the health tile counts failures older than 24 hours.
 * @req U, 3A, 3M, 7, 9.1
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  adjustmentForRefund,
  draftForPayment,
  invoiceDetail,
  invoiceHealth,
  invoiceList,
  invoiceSettingsView,
  invoiceXmlFile,
  issueInvoice,
  issuePendingInvoices,
  myInvoices,
  saveInvoiceSettings,
  saveMyInvoiceBuyer,
  sandboxProvider,
  type InvoiceProviderAdapter,
  type InvoicingDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");

const SETTINGS = {
  provider: "SANDBOX",
  sellerTaxCode: "0101234567",
  templateCode: "1",
  series: "C26TAA",
  vatRate: "KCT",
  username: "api-user",
  secret: "khoa-thu-nghiem",
};

describe.skipIf(!hasInfra)("invoicing (integration)", () => {
  let db: DbClient;
  let deps: InvoicingDeps;
  let accounts: AccountsDeps;
  let branchId = "";
  let courseId = "";
  let classId = "";
  let owner: SessionView;
  let staff: SessionView;
  let seq = 0;
  const users: string[] = [];
  const students: string[] = [];
  const refunds: string[] = [];
  const invoiceIds: string[] = [];
  let settingsBefore: Awaited<ReturnType<typeof db.invoiceSettings.findUnique>> = null;
  /** [VI] Mỗi HV: phiên, mã HV, các đợt. / [EN] Each learner: session, student id, installments. */
  const learners: {
    session: SessionView;
    studentId: string;
    installments: string[];
    chargeId: string;
  }[] = [];

  /** [VI] HV thứ i (lỗi nếu chưa có). / [EN] Learner i (throws when missing). */
  function learnerAt(index: number) {
    const found = learners[index];
    if (!found) throw new Error(`no learner ${String(index)}`);
    return found;
  }

  async function signInAs(username: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function user(role: "OWNER" | "STAFF" | "STUDENT") {
    seq += 1;
    const row = await db.user.create({
      data: {
        username: `hd${run}.${String(seq)}`,
        displayName: `Thử HĐ ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(row.id);
    return { userId: row.id, session: await signInAs(row.username) };
  }

  async function learner(n: number) {
    const { userId, session } = await user("STUDENT");
    const student = await db.student.create({
      data: {
        userId,
        code: `D${run}${String(n)}`,
        fullName: `Phạm Thị ${["Hoa", "Huệ", "Cúc"][n] ?? "Em"}`,
        dateOfBirth: new Date(Date.UTC(2000, 1, 2)),
        status: "STUDYING",
      },
    });
    students.push(student.id);
    const enrollment = await db.enrollment.create({
      data: { classId, studentId: student.id, joinedOn: new Date("2031-01-05") },
    });
    const charge = await db.charge.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: student.id,
        classId,
        listPriceVnd: 3_000_000,
        amountVnd: 3_000_000,
        paidVnd: 0,
        billedFrom: new Date("2031-01-05"),
        installments: {
          create: [1, 2].map((s) => ({
            seq: s,
            amountVnd: 1_500_000,
            paidVnd: 0,
            dueOn: new Date(`2031-0${String(s)}-10`),
            originalDueOn: new Date(`2031-0${String(s)}-10`),
          })),
        },
      },
      include: { installments: { orderBy: { seq: "asc" } } },
    });
    return {
      session,
      studentId: student.id,
      chargeId: charge.id,
      installments: charge.installments.map((row) => row.id),
    };
  }

  /** [VI] Ghi một khoản đóng rồi tạo nháp như consumer. / [EN] Records a payment then drafts like the consumer. */
  async function pay(index: number, installment: number, amountVnd: number) {
    const who = learners[index];
    if (!who) throw new Error("no learner");
    const installmentId = who.installments[installment] ?? "";
    const payment = await db.tuitionPayment.create({
      data: {
        chargeId: who.chargeId,
        installmentId,
        studentId: who.studentId,
        amountVnd,
        method: "CASH",
        receivedAt: new Date(),
      },
    });
    const payload = {
      tuitionPaymentId: payment.id,
      studentId: who.studentId,
      installmentId,
      amountVnd,
    };
    const first = await deps.transact((tx) => draftForPayment(tx, payload));
    const again = await deps.transact((tx) => draftForPayment(tx, payload));
    if (!first) throw new Error("no draft");
    invoiceIds.push(first);
    return { invoiceId: first, again, paymentId: payment.id };
  }

  beforeAll(async () => {
    db = getDb();
    const now = () => new Date();
    deps = {
      db,
      transact: transactionRunner(db),
      now,
      secretKey: randomBytes(32),
      allowSandbox: true,
      providers: { SANDBOX: sandboxProvider() },
      sellerName: "Himi Chinese",
    };
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(now),
      twoFactorKey: randomBytes(32),
      now,
    };
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    settingsBefore = await db.invoiceSettings.findUnique({ where: { id: 1 } });
    await db.invoiceSettings.deleteMany({});
    courseId = (
      await db.course.create({
        data: {
          code: `HD${run.toUpperCase()}`,
          name: "Khóa hóa đơn",
          sessionCount: 24,
          sessionMinutes: 90,
        },
      })
    ).id;
    classId = (
      await db.class.create({
        data: {
          branchId,
          courseId,
          name: `Lớp HĐ ${run}`,
          mode: "ONLINE",
          startsOn: new Date("2031-01-05"),
          endsOn: new Date("2031-04-30"),
          minStudents: 1,
          maxStudents: 10,
          tuitionVnd: 3_000_000,
        },
      })
    ).id;
    owner = (await user("OWNER")).session;
    staff = (await user("STAFF")).session;
    learners.push(await learner(0), await learner(1));
  });

  afterAll(async () => {
    await db.invoice.deleteMany({
      where: { studentId: { in: students }, originalId: { not: null } },
    });
    await db.invoice.deleteMany({ where: { studentId: { in: students } } });
    await db.notification.deleteMany({
      where: { OR: invoiceIds.map((id) => ({ dedupeKey: { contains: id } })) },
    });
    await db.refund.deleteMany({ where: { id: { in: refunds } } });
    await db.tuitionPayment.deleteMany({ where: { studentId: { in: students } } });
    await db.charge.deleteMany({ where: { classId } });
    await db.enrollment.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.invoiceSettings.deleteMany({});
    if (settingsBefore) await db.invoiceSettings.create({ data: settingsBefore });
  });

  it("creates exactly one draft per payment with the class line and the student as buyer", async () => {
    const { invoiceId, again } = await pay(0, 0, 1_500_000);
    expect(again).toBe(invoiceId);
    const row = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(row).toMatchObject({
      kind: "ORIGINAL",
      status: "DRAFT",
      amountVnd: 1_500_000,
      buyerKind: "STUDENT",
      buyerName: "Phạm Thị Hoa",
      vatRate: "KCT",
      description: `Học phí lớp Lớp HĐ ${run}, đợt 1/2`,
    });
  });

  it("needs a fresh 2FA to save settings and never shows the stored secret", async () => {
    expect(await saveInvoiceSettings(deps, staff, SETTINGS)).toMatchObject({
      ok: false,
      reason: "forbidden",
    });
    expect(await saveInvoiceSettings(deps, owner, SETTINGS)).toMatchObject({
      ok: false,
      reason: "two_factor_required",
    });
    const fresh: SessionView = { ...owner, twoFactorVerifiedAt: new Date() };
    expect(await saveInvoiceSettings(deps, fresh, { ...SETTINGS, series: "bad" })).toMatchObject({
      ok: false,
      reason: "invalid",
      errors: { series: "invalid" },
    });
    expect(await saveInvoiceSettings(deps, fresh, SETTINGS)).toEqual({ ok: true });
    const row = await db.invoiceSettings.findUniqueOrThrow({ where: { id: 1 } });
    expect(row.credentialsBox).not.toContain("khoa-thu-nghiem");
    expect(row.credentialsHint).toBe("api-user");
    // [VI] Lưu lại với ô trống thì giữ khóa cũ. / [EN] Saving with blank fields keeps the stored key.
    expect(
      await saveInvoiceSettings(deps, fresh, { ...SETTINGS, username: "", secret: "" }),
    ).toEqual({ ok: true });
    const kept = await db.invoiceSettings.findUniqueOrThrow({ where: { id: 1 } });
    expect(kept.credentialsBox).toBe(row.credentialsBox);
    const view = await invoiceSettingsView(deps, owner);
    expect(view).toMatchObject({ provider: "SANDBOX", hasCredentials: true, needsTwoFactor: true });
    expect(JSON.stringify(view)).not.toContain("khoa-thu-nghiem");
    expect(await invoiceSettingsView(deps, staff)).toBeNull();
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "invoiceSettings.updated", actorId: owner.user.id },
      orderBy: { occurredAt: "desc" },
    });
    expect(JSON.stringify(audit.metadata)).not.toContain("khoa-thu-nghiem");
  });

  it("lets staff issue only when the owner allows it, then issues through the sandbox", async () => {
    const invoiceId = invoiceIds[0] ?? "";
    expect(await issueInvoice(deps, staff, invoiceId)).toEqual({ ok: false, reason: "forbidden" });
    expect(await issueInvoice(deps, learnerAt(0).session, invoiceId)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    const fresh: SessionView = { ...owner, twoFactorVerifiedAt: new Date() };
    await saveInvoiceSettings(deps, fresh, { ...SETTINGS, staffMayIssue: "on" });
    const issued = await issueInvoice(deps, staff, invoiceId);
    expect(issued.ok).toBe(true);
    expect(await issueInvoice(deps, staff, invoiceId)).toEqual({
      ok: false,
      reason: "already_issued",
    });
    const row = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(row).toMatchObject({
      status: "ISSUED",
      provider: "SANDBOX",
      series: "C26TAA",
      providerRef: `SANDBOX-${invoiceId}`,
      issuedById: staff.user.id,
      attempts: 1,
    });
    const list = await invoiceList(deps, staff, { page: 1 });
    expect(list?.counts.ISSUED).toBeGreaterThanOrEqual(1);
    expect(await invoiceList(deps, learnerAt(0).session, { page: 1 })).toBeNull();
  });

  it("re-issues after a lost answer by asking the provider first, never twice", async () => {
    const { invoiceId } = await pay(0, 1, 1_500_000);
    let issueCalls = 0;
    let delivered: Awaited<ReturnType<InvoiceProviderAdapter["issue"]>> | null = null;
    const flaky: InvoiceProviderAdapter = {
      id: "SANDBOX",
      issue: async (request, creds) => {
        issueCalls += 1;
        // [VI] Nhà cung cấp đã phát hành nhưng câu trả lời bị mất. / [EN] Issued, but the answer is lost.
        delivered = await sandboxProvider().issue(request, creds);
        throw new Error("socket hang up");
      },
      find: () => Promise.resolve(delivered?.ok ? delivered : null),
    };
    const flakyDeps = { ...deps, providers: { SANDBOX: flaky } };
    expect(await issueInvoice(flakyDeps, owner, invoiceId)).toEqual({
      ok: false,
      reason: "failed",
      error: "NETWORK",
    });
    const failed = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(failed).toMatchObject({ status: "FAILED", lastError: "NETWORK", attempts: 1 });
    expect(failed.failedSince).not.toBeNull();
    expect((await issueInvoice(flakyDeps, owner, invoiceId)).ok).toBe(true);
    expect(issueCalls).toBe(1);
    const row = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    expect(row).toMatchObject({
      status: "ISSUED",
      attempts: 2,
      lastError: null,
      failedSince: null,
    });
  });

  it("shows students only their own issued invoices and serves the XML", async () => {
    const mine = learnerAt(0);
    const other = learnerAt(1);
    const invoiceId = invoiceIds[0] ?? "";
    const view = await myInvoices(deps, mine.session);
    expect(view?.issued.map((row) => row.id)).toContain(invoiceId);
    expect(await invoiceDetail(deps, other.session, invoiceId)).toBeNull();
    expect(await invoiceXmlFile(deps, other.session, invoiceId)).toBeNull();
    const file = await invoiceXmlFile(deps, mine.session, invoiceId);
    expect(file?.fileName).toMatch(/^hoa-don-C26TAA-\d{8}\.xml$/);
    expect(file?.xml).toContain("<MST>0101234567</MST>");
    expect(file?.xml).toContain("<MoiTruongThu>1</MoiTruongThu>");
    // [VI] Nháp không hiện cho HV. / [EN] Drafts stay hidden from students.
    const { invoiceId: draftId } = await pay(1, 0, 1_500_000);
    expect(await invoiceDetail(deps, other.session, draftId)).toBeNull();
    expect((await myInvoices(deps, other.session))?.pending).toBe(1);
    expect(await myInvoices(deps, staff)).toBeNull();
  });

  it("applies a student's company choice to their unissued invoices", async () => {
    const other = learnerAt(1);
    expect(await saveMyInvoiceBuyer(deps, other.session, { kind: "COMPANY" })).toMatchObject({
      ok: false,
      reason: "invalid",
    });
    expect(
      await saveMyInvoiceBuyer(deps, other.session, {
        kind: "COMPANY",
        companyName: "Công ty TNHH Thử",
        taxCode: "0312345678",
        address: "Quận 1, TP.HCM",
      }),
    ).toEqual({ ok: true });
    const draft = await db.invoice.findFirstOrThrow({
      where: { studentId: other.studentId, status: "DRAFT" },
    });
    expect(draft).toMatchObject({
      buyerKind: "COMPANY",
      buyerName: "Công ty TNHH Thử",
      buyerTaxCode: "0312345678",
    });
    expect((await myInvoices(deps, other.session))?.buyer?.kind).toBe("COMPANY");
  });

  it("creates one adjustment per refund linked to the latest issued original", async () => {
    const mine = learnerAt(0);
    const refund = await db.refund.create({
      data: {
        studentId: mine.studentId,
        source: "WITHDRAWAL",
        paidVnd: 3_000_000,
        sessionsUsed: 0,
        sessionPriceVnd: 0,
        feePercent: 0,
        feeVnd: 0,
        suggestedVnd: 500_000,
        amountVnd: 500_000,
        status: "PAID",
        proposedById: owner.user.id,
        proposedAt: new Date(),
        decidedById: owner.user.id,
        decidedAt: new Date(),
        paidById: owner.user.id,
        paidAt: new Date(),
      },
    });
    refunds.push(refund.id);
    const payload = { refundId: refund.id, studentId: mine.studentId, amountVnd: 500_000 };
    const id = await deps.transact((tx) => adjustmentForRefund(tx, payload));
    expect(await deps.transact((tx) => adjustmentForRefund(tx, payload))).toBe(id);
    invoiceIds.push(id ?? "");
    const row = await db.invoice.findUniqueOrThrow({ where: { id: id ?? "" } });
    expect(row).toMatchObject({ kind: "ADJUSTMENT", status: "DRAFT", amountVnd: 500_000 });
    expect(row.originalId).toBe(invoiceIds[1]);
    expect((await issueInvoice(deps, owner, id ?? "")).ok).toBe(true);
    const file = await invoiceXmlFile(deps, mine.session, id ?? "");
    expect(file?.xml).toContain("<TCHDon>2</TCHDon>");
    expect(file?.xml).toContain("<HDonLQuan>");
  });

  it("auto-issues pending drafts and reports failures to owners and staff", async () => {
    const fresh: SessionView = { ...owner, twoFactorVerifiedAt: new Date() };
    await saveInvoiceSettings(deps, fresh, { ...SETTINGS, autoIssue: "", staffMayIssue: "on" });
    expect((await issuePendingInvoices(deps)).skipped).toBe(true);
    await saveInvoiceSettings(deps, fresh, { ...SETTINGS, autoIssue: "on", staffMayIssue: "on" });
    const broken: InvoiceProviderAdapter = {
      id: "SANDBOX",
      issue: () => Promise.resolve({ ok: false, error: "REJECTED" }),
      find: () => Promise.resolve(null),
    };
    const result = await issuePendingInvoices({ ...deps, providers: { SANDBOX: broken } });
    expect(result.skipped).toBe(false);
    expect(result.failed).toBeGreaterThanOrEqual(1);
    const draftId = invoiceIds[2] ?? "";
    expect(await db.invoice.findUniqueOrThrow({ where: { id: draftId } })).toMatchObject({
      status: "FAILED",
      lastError: "REJECTED",
    });
    const note = await db.notification.findFirst({
      where: { userId: staff.user.id, dedupeKey: { contains: draftId } },
    });
    expect(note?.href).toBe("/quan-tri/hoa-don?trang-thai=loi");
    expect(note?.body).not.toContain("Phạm");

    // [VI] Lỗi quá 24 giờ thì ô tình trạng đếm. / [EN] Failures older than 24 hours count on the tile.
    const before = await invoiceHealth({ db, now: new Date() });
    await db.invoice.update({
      where: { id: draftId },
      data: { failedSince: new Date(Date.now() - 25 * 3_600_000) },
    });
    const after = await invoiceHealth({ db, now: new Date() });
    expect(after.failedOverDay).toBe(before.failedOverDay + 1);
    expect(after.oldestFailedSince).not.toBeNull();

    // [VI] Tác vụ không tự thử lại hóa đơn lỗi; người dùng bấm phát hành lại. / [EN] The job never retries failures.
    expect((await issuePendingInvoices(deps)).checked).toBe(0);
    expect((await issueInvoice(deps, staff, draftId)).ok).toBe(true);
    expect(await db.invoice.findUniqueOrThrow({ where: { id: draftId } })).toMatchObject({
      status: "ISSUED",
      failedSince: null,
    });
  });
});
