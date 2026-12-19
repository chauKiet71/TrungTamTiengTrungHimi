/**
 * [VI] Test tích hợp chuyển khoản (G2-15) với Postgres thật: chỉ HV chủ đợt mở được hướng dẫn; mã sinh một lần, giữ
 *      nguyên khi mở lại, đúng dạng và khác nhau giữa các đợt; đợt đã trả hoặc chuyển khoản đang tắt thì không mở;
 *      trạng thái đổi ngay khi tiền được ghi nhận; HV khác và Giáo vụ đều thấy "không có".
 *      G2-16: webhook đúng mã đúng tiền ghi đủ (biên nhận, thông báo, sự kiện); gửi trùng chỉ ghi 1 lần; thiếu ghi một
 *      phần; thừa ghi đủ và phần thừa vào "Cần xử lý"; đợt đã đóng, khoản đã hủy vào "Cần xử lý"; sai/thiếu mã vào
 *      "Giao dịch chưa khớp"; tiền ra bị bỏ qua.
 * [EN] Transfer integration tests (G2-15) against a real Postgres: only the owning student opens instructions; the
 *      code is created once, kept on reopen, well-formed and distinct per installment; paid installments or disabled
 *      transfers do not open; status flips once money is recorded; other students and staff see "not found".
 *      G2-16: an exact webhook pays in full (receipt, notification, events); a resend records once; short pays
 *      partly; over pays in full with the excess in "Needs review"; paid installments and void charges go to "Needs
 *      review"; wrong/missing codes go to "Unmatched"; money out is ignored.
 * @req I.5, I.3, 9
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
import { reminderHistory, tuitionRuntime } from "../tuition";
import { notify } from "../notifications";
import {
  applyBankExcess,
  assignBankTransaction,
  bankTransactionDetail,
  bankTransactionList,
  bankTransactionsByDay,
  CODE_RE,
  codeForInstallment,
  decideBankRefund,
  dismissBankTransaction,
  proposeBankRefund,
  formatVnStamp,
  ingestTransfer,
  installmentOfCode,
  reconcileSepay,
  transferInstructions,
  transferStatus,
  type IncomingTransfer,
  type PaymentsDeps,
  type SepayApi,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
/** [VI] Mã giao dịch SePay riêng cho mỗi lần chạy. / [EN] SePay ids unique per run. */
let nextSepayId = BigInt(Date.now()) * 1000n + BigInt(randomBytes(1)[0] ?? 0);

describe.skipIf(!hasInfra)("payments (integration)", () => {
  let db: DbClient;
  let deps: PaymentsDeps;
  let accounts: AccountsDeps;
  let courseId: string;
  let classId: string;
  const users: string[] = [];
  const students: string[] = [];
  let settingsBefore: Awaited<ReturnType<typeof db.tuitionSettings.findUnique>> = null;
  let bankBefore: Awaited<ReturnType<typeof db.bankAccount.findUnique>> = null;
  let staff: SessionView;
  /** [VI] HV 0 có khoản 2 đợt (đợt 1 đã trả); HV 1 có khoản riêng. / [EN] Student 0: 2 installments, #1 paid. */
  const learners: { session: SessionView; installments: string[]; userId: string }[] = [];
  const sepayIds: bigint[] = [];
  let ownerId = "";
  const silenceKeys: string[] = [];

  /** [VI] Một giao dịch giả lập từ SePay. / [EN] One simulated SePay transaction. */
  function transfer(
    amountVnd: number,
    content: string,
    direction: "IN" | "OUT" = "IN",
  ): IncomingTransfer {
    nextSepayId += 1n;
    sepayIds.push(nextSepayId);
    return {
      sepayId: nextSepayId,
      direction,
      amountVnd,
      content,
      code: null,
      referenceCode: `FT${String(nextSepayId)}`,
      gateway: "Vietcombank",
      accountNumber: "0123456789",
      transactionAt: new Date(),
      raw: { id: Number(nextSepayId % 1_000_000_000n), content },
    };
  }

  async function account(name: string, role: "STAFF" | "STUDENT", branchId: string) {
    const user = await db.user.create({
      data: {
        username: `ck${run}.${name}`,
        displayName: `Thử CK ${name}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return { userId: user.id, session: result.session };
  }

  async function learner(n: number, branchId: string, paidFirst: boolean) {
    const { userId, session } = await account(`hv${String(n)}`, "STUDENT", branchId);
    const student = await db.student.create({
      data: {
        userId,
        code: `K${run}${String(n)}`,
        fullName: `Trần Thị ${["Lan", "Mai"][n] ?? "Em"}`,
        dateOfBirth: new Date(Date.UTC(2001, 2, 3)),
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
        paidVnd: paidFirst ? 1_500_000 : 0,
        billedFrom: new Date("2031-01-05"),
        installments: {
          create: [1, 2].map((seq) => ({
            seq,
            amountVnd: 1_500_000,
            paidVnd: paidFirst && seq === 1 ? 1_500_000 : 0,
            paidAt: paidFirst && seq === 1 ? new Date() : null,
            dueOn: new Date(`2031-0${String(seq)}-10`),
            originalDueOn: new Date(`2031-0${String(seq)}-10`),
          })),
        },
      },
      include: { installments: { orderBy: { seq: "asc" } } },
    });
    return { session, userId, installments: charge.installments.map((row) => row.id) };
  }

  beforeAll(async () => {
    db = getDb();
    deps = { db, transact: transactionRunner(db), now: () => new Date() };
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    settingsBefore = await db.tuitionSettings.findUnique({ where: { id: 1 } });
    bankBefore = await db.bankAccount.findUnique({ where: { id: 1 } });
    await db.bankAccount.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        bankBin: "970436",
        accountNumber: "0123456789",
        accountName: "TRUNG TAM THU",
      },
      update: { bankBin: "970436", accountNumber: "0123456789", accountName: "TRUNG TAM THU" },
    });
    await db.tuitionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, onlineEnabled: true },
      update: { onlineEnabled: true },
    });
    courseId = (
      await db.course.create({
        data: {
          code: `CK${run.toUpperCase()}`,
          name: "Khóa chuyển khoản",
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
          name: `Lớp CK ${run}`,
          mode: "ONLINE",
          startsOn: new Date("2031-01-05"),
          endsOn: new Date("2031-04-30"),
          minStudents: 1,
          maxStudents: 10,
          tuitionVnd: 3_000_000,
        },
      })
    ).id;
    staff = (await account("gv", "STAFF", branchId)).session;
    learners.push(
      await learner(0, branchId, true),
      await learner(1, branchId, false),
      await learner(2, branchId, false),
      await learner(3, branchId, false),
      await learner(4, branchId, false),
      await learner(5, branchId, false),
    );
    // [VI] Một Chủ TT để nhận cảnh báo webhook im lặng (G2-17). / [EN] An owner for the silence alert (G2-17).
    const owner = await db.user.create({
      data: {
        username: `ck${run}.chu`,
        displayName: "Thử CK Chủ",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "OWNER", branchId: null } },
      },
    });
    users.push(owner.id);
    ownerId = owner.id;
  });

  afterAll(async () => {
    const charges = (await db.charge.findMany({ where: { classId }, select: { id: true } })).map(
      (row) => row.id,
    );
    const payments = (
      await db.tuitionPayment.findMany({
        where: { chargeId: { in: charges } },
        select: { id: true },
      })
    ).map((row) => row.id);
    const banked = (
      await db.bankTransaction.findMany({
        where: { sepayId: { in: sepayIds } },
        select: { id: true },
      })
    ).map((row) => row.id);
    await db.receipt.deleteMany({ where: { paymentId: { in: payments } } });
    await db.tuitionPayment.deleteMany({ where: { id: { in: payments } } });
    await db.bankTransaction.deleteMany({ where: { id: { in: banked } } });
    await db.outbox.deleteMany({ where: { aggregateId: { in: [...payments, ...banked] } } });
    await db.charge.deleteMany({ where: { classId } });
    await db.enrollment.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { id: courseId } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.notification.deleteMany({ where: { dedupeKey: { in: silenceKeys } } });
    await db.notification.deleteMany({
      where: { href: { in: banked.map((id) => `/quan-tri/hoc-phi/giao-dich/${id}`) } },
    });
    await db.user.deleteMany({ where: { id: { in: users } } });
    if (settingsBefore) {
      const { id: _id, updatedAt: _at, ...rest } = settingsBefore;
      await db.tuitionSettings.update({ where: { id: 1 }, data: rest });
    } else {
      await db.tuitionSettings.deleteMany({ where: { id: 1 } });
    }
    await db.bankAccount.deleteMany({ where: { id: 1 } });
    if (bankBefore) {
      const { updatedAt: _at, ...rest } = bankBefore;
      await db.bankAccount.create({ data: rest });
    }
    await db.$disconnect();
  });

  it("gives the owning student one stable, well-formed code per installment", async () => {
    const [a, b] = learners;
    if (!a || !b) throw new Error("no learners");
    const due = a.installments[1] ?? "";
    const first = await transferInstructions(deps, a.session, due);
    if (!first.ok) throw new Error(`instructions failed: ${first.reason}`);
    expect(first.view.code).toMatch(CODE_RE);
    expect(first.view.amountVnd).toBe(1_500_000);
    expect(first.view.bank).toMatchObject({
      bankShort: "Vietcombank",
      accountNumber: "0123456789",
    });
    expect(first.view.installment).toMatchObject({ seq: 2, count: 2, className: `Lớp CK ${run}` });
    expect(first.view.qrPayload).toContain(first.view.code);
    expect(first.view.qrPayload).toContain("0006970436");

    const again = await transferInstructions(deps, a.session, due);
    expect(again.ok && again.view.code).toBe(first.view.code);
    expect(await installmentOfCode(db, first.view.code)).toBe(due);

    const other = await transferInstructions(deps, b.session, b.installments[0] ?? "");
    expect(other.ok && other.view.code).not.toBe(first.view.code);
  });

  it("hides other people's installments and refuses paid ones", async () => {
    const [a, b] = learners;
    if (!a || !b) throw new Error("no learners");
    const due = a.installments[1] ?? "";
    expect(await transferInstructions(deps, b.session, due)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await transferInstructions(deps, staff, due)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await transferStatus(deps, b.session, due)).toEqual({ ok: false, reason: "not_found" });
    expect(await transferInstructions(deps, a.session, "not-a-uuid")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await transferInstructions(deps, a.session, a.installments[0] ?? "")).toEqual({
      ok: false,
      reason: "paid",
    });
  });

  it("reports status changes and respects disabled transfers", async () => {
    const [, b] = learners;
    if (!b) throw new Error("no learner");
    const due = b.installments[1] ?? "";
    expect(await transferStatus(deps, b.session, due)).toEqual({
      ok: true,
      amountVnd: 1_500_000,
      paidVnd: 0,
      remainingVnd: 1_500_000,
      paid: false,
    });
    await db.installment.update({
      where: { id: due },
      data: { paidVnd: 1_500_000, paidAt: new Date() },
    });
    expect(await transferStatus(deps, b.session, due)).toMatchObject({ ok: true, paid: true });

    await db.tuitionSettings.update({ where: { id: 1 }, data: { onlineEnabled: false } });
    expect(await transferInstructions(deps, b.session, b.installments[0] ?? "")).toEqual({
      ok: false,
      reason: "unavailable",
    });
    await db.tuitionSettings.update({ where: { id: 1 }, data: { onlineEnabled: true } });
  });

  describe("SePay (G2-16)", () => {
    it("pays an installment in full once, with receipt, notification and events", async () => {
      const c = learners[2];
      if (!c) throw new Error("no learner");
      const first = c.installments[0] ?? "";
      const code = await codeForInstallment(db, first);
      const sent = transfer(1_500_000, `MBVCB.123 ${code.toLowerCase()} nop hoc phi`);
      const result = await ingestTransfer(deps, sent, "WEBHOOK");
      expect(result).toMatchObject({ status: "matched", partial: false });
      // [VI] Gửi lại cùng giao dịch: bỏ qua. / [EN] Resending the same transaction is ignored.
      expect(await ingestTransfer(deps, sent, "WEBHOOK")).toEqual({ status: "duplicate" });

      const installment = await db.installment.findUniqueOrThrow({ where: { id: first } });
      expect(installment.paidVnd).toBe(1_500_000);
      expect(installment.paidAt).not.toBeNull();
      const payments = await db.tuitionPayment.findMany({
        where: { installmentId: first },
        include: { receipt: true },
      });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ method: "BANK_TRANSFER", amountVnd: 1_500_000 });
      expect(payments[0]?.receipt).not.toBeNull();
      const row = await db.bankTransaction.findUniqueOrThrow({ where: { sepayId: sent.sepayId } });
      expect(row).toMatchObject({ status: "MATCHED", installmentId: first, matchedVnd: 1_500_000 });
      expect(payments[0]?.bankTransactionId).toBe(row.id);
      const notice = await db.notification.findFirstOrThrow({
        where: { userId: c.userId, kind: "PAYMENT_RECEIVED" },
      });
      expect(notice.title).toBe("Đã nhận 1.500.000đ học phí");
      expect(notice.href).toBe(`/hoc-phi/bien-nhan/${payments[0]?.receipt?.id ?? ""}`);
      const types = (
        await db.outbox.findMany({
          where: { aggregateId: { in: [row.id, payments[0]?.id ?? ""] } },
          select: { type: true },
        })
      ).map((item) => item.type);
      expect(types.sort()).toEqual(["payment.matched", "tuitionPayment.recorded"]);
      expect(await transferStatus(deps, c.session, first)).toMatchObject({ ok: true, paid: true });
    });

    it("records short payments partly and parks the excess", async () => {
      const c = learners[2];
      if (!c) throw new Error("no learner");
      const second = c.installments[1] ?? "";
      const code = await codeForInstallment(db, second);
      expect(await ingestTransfer(deps, transfer(1_000_000, code), "WEBHOOK")).toMatchObject({
        status: "matched",
        partial: true,
      });
      expect(await transferStatus(deps, c.session, second)).toMatchObject({
        remainingVnd: 500_000,
        paid: false,
      });
      const over = transfer(800_000, `HP ${code} HM`);
      expect(await ingestTransfer(deps, over, "RECONCILE")).toMatchObject({
        status: "needs_review",
        issue: "OVERPAID",
      });
      expect(
        await db.bankTransaction.findUniqueOrThrow({ where: { sepayId: over.sepayId } }),
      ).toMatchObject({ status: "NEEDS_REVIEW", matchedVnd: 500_000, excessVnd: 300_000n });
      expect(await transferStatus(deps, c.session, second)).toMatchObject({ paid: true });
      const charge = await db.charge.findFirstOrThrow({
        where: { installments: { some: { id: second } } },
      });
      expect(charge).toMatchObject({ status: "PAID", paidVnd: 3_000_000 });

      // [VI] Đợt đã đóng đủ: cả số vào "Cần xử lý". / [EN] Already paid: the whole amount needs review.
      expect(await ingestTransfer(deps, transfer(200_000, code), "WEBHOOK")).toMatchObject({
        status: "needs_review",
        issue: "CLOSED_INSTALLMENT",
      });
      const overpaid = await db.outbox.count({
        where: {
          type: "payment.overpaid",
          aggregateId: {
            in: (
              await db.bankTransaction.findMany({
                where: { sepayId: { in: sepayIds } },
                select: { id: true },
              })
            ).map((row) => row.id),
          },
        },
      });
      expect(overpaid).toBe(2);
    });

    it("sends cancelled charges to review, unknown codes to unmatched, ignores money out", async () => {
      const d = learners[3];
      if (!d) throw new Error("no learner");
      const first = d.installments[0] ?? "";
      const code = await codeForInstallment(db, first);
      await db.charge.updateMany({
        where: { installments: { some: { id: first } } },
        data: {
          status: "VOID",
          voidedAt: new Date(),
          voidedById: staff.user.id,
          voidReason: "Thử",
        },
      });
      expect(await ingestTransfer(deps, transfer(1_500_000, code), "WEBHOOK")).toMatchObject({
        status: "needs_review",
        issue: "CANCELLED_CHARGE",
      });
      expect(
        await ingestTransfer(deps, transfer(500_000, "chuyen tien hoc"), "WEBHOOK"),
      ).toMatchObject({
        status: "unmatched",
        issue: "NO_CODE",
      });
      expect(await ingestTransfer(deps, transfer(500_000, "HMZZZZZZZZ"), "WEBHOOK")).toMatchObject({
        status: "unmatched",
        issue: "UNKNOWN_CODE",
      });
      const other = await codeForInstallment(db, learners[1]?.installments[0] ?? "");
      expect(
        await ingestTransfer(deps, transfer(500_000, `${code} ${other}`), "WEBHOOK"),
      ).toMatchObject({ status: "unmatched", issue: "MANY_CODES" });
      expect(await ingestTransfer(deps, transfer(90_000, code, "OUT"), "WEBHOOK")).toMatchObject({
        status: "ignored",
      });
      expect(await db.tuitionPayment.count({ where: { installmentId: first } })).toBe(0);
    });
  });

  describe("SePay reconcile (G2-17)", () => {
    it("records a missed transfer once and skips foreign or malformed rows", async () => {
      const e = learners[4];
      if (!e) throw new Error("no learner");
      const first = e.installments[0] ?? "";
      const code = await codeForInstallment(db, first);
      nextSepayId += 1n;
      sepayIds.push(nextSepayId);
      const row = (account: string) => ({
        id: String(nextSepayId),
        bank_brand_name: "Vietcombank",
        account_number: account,
        transaction_date: formatVnStamp(new Date()),
        amount_out: "0.00",
        amount_in: "1500000.00",
        accumulated: "0.00",
        transaction_content: `${code} nop hoc phi`,
        reference_number: `FT${String(nextSepayId)}`,
        code: null,
        sub_account: null,
        bank_account_id: "1",
      });
      const asked: { fromVn: string; accountNumber: string | null }[] = [];
      const api: SepayApi = {
        listTransactions: (input) => {
          asked.push(input);
          return Promise.resolve([
            row("0123456789"),
            { ...row("9999999999"), id: "1" },
            { id: "x" },
          ]);
        },
      };
      const report = await reconcileSepay(deps, api);
      expect(report).toMatchObject({
        configured: true,
        fetched: 3,
        recorded: 1,
        duplicates: 0,
        invalid: 2,
      });
      expect(asked[0]?.accountNumber).toBe("0123456789");
      expect(asked[0]?.fromVn).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);

      const again = await reconcileSepay(deps, api);
      expect(again).toMatchObject({ recorded: 0, duplicates: 1 });
      expect(await db.tuitionPayment.count({ where: { installmentId: first } })).toBe(1);
      const stored = await db.bankTransaction.findUniqueOrThrow({
        where: { sepayId: nextSepayId },
      });
      expect(stored).toMatchObject({
        source: "RECONCILE",
        status: "MATCHED",
        installmentId: first,
      });
      const matched = await db.outbox.findFirstOrThrow({
        where: { aggregateId: stored.id, type: "payment.matched" },
      });
      expect(matched.payload).toMatchObject({ matchedBy: "reconcile" });
    });

    it("alerts owners once a day after 3 silent days with open charges", async () => {
      const later = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
      const key = `sepay-silent:${formatVnStamp(later).slice(0, 10)}`;
      silenceKeys.push(key);
      const future: PaymentsDeps = { ...deps, now: () => later };
      const report = await reconcileSepay(future, null);
      expect(report).toMatchObject({ configured: false, silent: true, fetched: 0 });
      await reconcileSepay(future, null);
      const alerts = await db.notification.findMany({ where: { userId: ownerId, dedupeKey: key } });
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatchObject({ kind: "GENERAL", href: "/quan-tri/hoc-phi/cai-dat" });
      // [VI] Hôm nay vẫn có webhook: không báo. / [EN] Webhooks arrived today: no alert.
      expect((await reconcileSepay(deps, null)).silent).toBe(false);
    });
  });
  describe("staff handling (G2-18)", () => {
    const ownerSession = (): SessionView => ({
      ...staff,
      user: {
        ...staff.user,
        id: ownerId,
        roles: ["OWNER"],
        grants: [{ role: "OWNER", branchId: null }],
      },
    });

    it("assigns an unmatched transfer by hand, then applies the excess to the next installment", async () => {
      const f = learners[5];
      if (!f) throw new Error("no learner");
      const [first, second] = f.installments;
      const unmatched = await ingestTransfer(
        deps,
        transfer(2_000_000, "chuyen tien hoc"),
        "WEBHOOK",
      );
      if (unmatched.status !== "unmatched") throw new Error("expected unmatched");
      const id = unmatched.bankTransactionId;

      const list = await bankTransactionList(deps, staff, "unmatched");
      expect(list.ok && list.rows.some((row) => row.tx.id === id)).toBe(true);
      const detail = await bankTransactionDetail(deps, staff, { id, search: "Em" });
      expect(detail.ok && detail.detail.can.assign).toBe(true);
      expect(detail.ok && detail.detail.choices.some((c) => c.installmentId === first)).toBe(true);
      expect(await bankTransactionList(deps, learners[0]?.session ?? staff, "unmatched")).toEqual({
        ok: false,
        reason: "forbidden",
      });

      const assigned = await assignBankTransaction(deps, staff, {
        bankTransactionId: id,
        installmentId: first ?? "",
      });
      expect(assigned).toMatchObject({ ok: true, excessVnd: 500_000, partial: false });
      expect(
        await assignBankTransaction(deps, staff, {
          bankTransactionId: id,
          installmentId: first ?? "",
        }),
      ).toEqual({ ok: false, reason: "state" });
      const row = await db.bankTransaction.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        status: "NEEDS_REVIEW",
        issue: "OVERPAID",
        installmentId: first,
        matchedVnd: 1_500_000,
        excessVnd: 500_000n,
        matchedById: staff.user.id,
      });
      expect(
        await db.auditLog.count({ where: { action: "payments.assigned", resourceId: id } }),
      ).toBe(1);
      const matched = await db.outbox.findFirstOrThrow({
        where: { aggregateId: id, type: "payment.matched" },
      });
      expect(matched.payload).toMatchObject({ matchedBy: "manual" });

      // [VI] Đợt của HV khác: từ chối. / [EN] Another student's installment is refused.
      expect(
        await applyBankExcess(deps, staff, {
          bankTransactionId: id,
          installmentId: learners[1]?.installments[1] ?? "",
        }),
      ).toEqual({ ok: false, reason: "other_student" });
      const applied = await applyBankExcess(deps, staff, {
        bankTransactionId: id,
        installmentId: second ?? "",
      });
      expect(applied).toMatchObject({ ok: true, appliedVnd: 500_000, leftVnd: 0 });
      expect(await db.bankTransaction.findUniqueOrThrow({ where: { id } })).toMatchObject({
        resolution: "APPLIED",
        excessVnd: 0n,
        matchedVnd: 2_000_000,
        resolvedById: staff.user.id,
      });
      const payment = await db.tuitionPayment.findFirstOrThrow({
        where: { installmentId: second },
      });
      expect(payment).toMatchObject({
        amountVnd: 500_000,
        method: "BANK_TRANSFER",
        bankTransactionId: null,
      });
      expect(payment.note).toContain("Tiền thừa từ giao dịch");
      const review = await bankTransactionList(deps, staff, "review");
      expect(review.ok && review.rows.some((r) => r.tx.id === id)).toBe(false);
    });

    it("lets staff propose a refund and only an owner confirm it", async () => {
      const paid = learners[2]?.installments[0] ?? "";
      const code = await codeForInstallment(db, paid);
      const closed = await ingestTransfer(deps, transfer(300_000, code), "WEBHOOK");
      if (closed.status !== "needs_review") throw new Error("expected review");
      const id = closed.bankTransactionId;
      expect(await proposeBankRefund(deps, staff, { bankTransactionId: id, note: "ok" })).toEqual({
        ok: false,
        reason: "note_required",
      });
      expect(
        await proposeBankRefund(deps, staff, {
          bankTransactionId: id,
          note: "Phụ huynh chuyển nhầm, xin hoàn lại",
        }),
      ).toEqual({ ok: true });
      expect(
        await db.notification.count({
          where: { userId: ownerId, href: `/quan-tri/hoc-phi/giao-dich/${id}` },
        }),
      ).toBe(1);
      expect(await decideBankRefund(deps, staff, { bankTransactionId: id, approve: true })).toEqual(
        { ok: false, reason: "forbidden" },
      );
      const detail = await bankTransactionDetail(deps, ownerSession(), { id });
      expect(detail.ok && detail.detail.can.decideRefund).toBe(true);
      expect(
        await decideBankRefund(deps, ownerSession(), { bankTransactionId: id, approve: true }),
      ).toEqual({ ok: true });
      expect(await db.bankTransaction.findUniqueOrThrow({ where: { id } })).toMatchObject({
        resolution: "REFUNDED",
        resolvedById: ownerId,
        proposedById: staff.user.id,
      });
    });

    it("dismisses non-tuition money and lists the day's transactions", async () => {
      const other = await ingestTransfer(deps, transfer(70_000, "tra tien an trua"), "WEBHOOK");
      if (other.status !== "unmatched") throw new Error("expected unmatched");
      const id = other.bankTransactionId;
      expect(
        await dismissBankTransaction(deps, staff, {
          bankTransactionId: id,
          note: "Tiền ăn trưa, không phải học phí",
        }),
      ).toEqual({ ok: true });
      expect(await db.bankTransaction.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: "UNMATCHED",
        resolution: "DISMISSED",
      });
      const list = await bankTransactionList(deps, staff, "unmatched");
      expect(list.ok && list.rows.some((row) => row.tx.id === id)).toBe(false);

      const day = await bankTransactionsByDay(deps, staff, {});
      if (!day.ok) throw new Error("day failed");
      expect(day.view.rows.some((row) => row.tx.id === id)).toBe(true);
      expect(day.view.totals.inVnd).toBeGreaterThanOrEqual(70_000);
      expect(day.view.totals.count).toBeGreaterThanOrEqual(1);
    });

    it("shows who was reminded and when", async () => {
      const f = learners[5];
      if (!f) throw new Error("no learner");
      await notify(db, {
        userIds: [f.userId],
        kind: "TUITION_REMINDER",
        title: "Sắp đến hạn học phí",
        body: "Thử",
        dedupeKey: `nhac:${f.installments[1] ?? ""}:2031-02-10`,
      });
      const history = await reminderHistory(tuitionRuntime(), staff);
      if (!history.ok) throw new Error("history failed");
      const row = history.rows.find(
        (item) => item.dueOn === "2031-02-10" && item.installment?.seq === 2,
      );
      expect(row).toMatchObject({
        recipient: "Thử CK hv5",
        read: false,
        installment: { count: 2 },
      });
      expect(await reminderHistory(tuitionRuntime(), f.session)).toEqual({
        ok: false,
        reason: "forbidden",
      });
    });
  });
});
