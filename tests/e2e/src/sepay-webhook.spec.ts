/**
 * [VI] E2E webhook SePay (I.5, mục 13 "Thanh toán SePay", G2-16), bằng webhook giả lập gửi tới server thật:
 *      - Sai API key bị từ chối và không ghi nhận gì; chỉ nhận POST.
 *      - HV đang mở trang chuyển khoản; webhook đúng mã, đúng số tiền thì trang đổi sang "Đã nhận đủ" trong 5 giây mà
 *        không cần tải lại; gửi lại cùng webhook chỉ có 1 khoản đóng.
 *      Cần biến `SEPAY_WEBHOOK_KEY` giống nhau ở server và ở lần chạy test (khóa thử ngẫu nhiên, chỉ localhost); thiếu
 *      thì bỏ qua.
 * [EN] SePay webhook E2E (I.5, section 13 "SePay payments", G2-16) with simulated webhooks against the real server:
 *      a wrong API key is rejected and records nothing; POST only; with the student's transfer page open, a webhook
 *      with the right code and amount flips the page to "Fully received" within 5 seconds without a reload; resending
 *      the same webhook still yields one payment. Needs the same `SEPAY_WEBHOOK_KEY` on the server and the test run
 *      (a random local-only test key); skipped otherwise.
 * @req I.5, 9, 13
 */
import { expect, test } from "@playwright/test";
import { codeForInstallment } from "@ttt/domain/payments";
import { randomInt } from "node:crypto";
import { createTestAccount, testDb, type TestAccount } from "./support/accounts";
import { signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

const KEY = process.env.SEPAY_WEBHOOK_KEY ?? "";
const HOOK = "/api/webhooks/sepay";
const DAY = 86_400_000;

/** [VI] Body webhook theo mẫu SePay. / [EN] A webhook body shaped like SePay's sample. */
function hookBody(id: number, amount: number, content: string) {
  return {
    id,
    gateway: "Vietcombank",
    transactionDate: new Date(Date.now() + 7 * 3_600_000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " "),
    accountNumber: "0123456789",
    subAccount: "",
    code: null,
    content,
    transferType: "in",
    description: content,
    transferAmount: amount,
    accumulated: amount,
    referenceCode: `FT${String(id)}`,
  };
}

test.describe("webhook SePay / SePay webhook", () => {
  test.skip(KEY.length === 0, "SEPAY_WEBHOOK_KEY chưa đặt / not set");

  let learner: TestAccount;
  let installmentId = "";
  let code = "";
  const sepayId = randomInt(1, 2 ** 31 - 1) * 1000 + randomInt(0, 999);
  let settingsBefore: Awaited<
    ReturnType<ReturnType<typeof testDb>["tuitionSettings"]["findUnique"]>
  > = null;
  let bankBefore: Awaited<ReturnType<ReturnType<typeof testDb>["bankAccount"]["findUnique"]>> =
    null;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const suffix = String(randomInt(1000, 9999));
    const db = testDb();
    settingsBefore = await db.tuitionSettings.findUnique({ where: { id: 1 } });
    bankBefore = await db.bankAccount.findUnique({ where: { id: 1 } });
    await db.bankAccount.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        bankBin: "970436",
        accountNumber: "0123456789",
        accountName: "TRUNG TAM KIEM THU",
      },
      update: { bankBin: "970436", accountNumber: "0123456789", accountName: "TRUNG TAM KIEM THU" },
    });
    await db.tuitionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, onlineEnabled: true },
      update: { onlineEnabled: true },
    });
    const staff = await createTestAccount({ project, name: "sp-staff", role: "STAFF" });
    learner = await createTestAccount({ project, name: "sp-hv", role: "STUDENT", onboarded: true });
    const student = await db.student.create({
      data: {
        userId: learner.userId,
        code: `SP${tag}${suffix}`,
        fullName: `Hoàng Gia Bảo ${suffix}`,
        dateOfBirth: new Date(Date.UTC(1999, 3, 9)),
        status: "STUDYING",
      },
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const courseId = (
      await db.course.create({
        data: {
          code: `SP-${tag}${suffix}`,
          name: `Khóa SePay ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(
      `${new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10)}T00:00:00Z`,
    );
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: `Lớp SePay ${suffix}`,
          mode: "ONLINE",
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 1,
          tuitionVnd: 1_800_000,
          status: "ACTIVE",
          openedOn: startDay,
          createdById: staff.userId,
        },
      })
    ).id;
    const enrollment = await db.enrollment.create({
      data: { classId, studentId: student.id, joinedOn: startDay },
    });
    const due = new Date(startDay.getTime() + 10 * DAY);
    const charge = await db.charge.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: student.id,
        classId,
        listPriceVnd: 1_800_000,
        amountVnd: 1_800_000,
        billedFrom: startDay,
        installments: { create: { seq: 1, amountVnd: 1_800_000, dueOn: due, originalDueOn: due } },
      },
      include: { installments: true },
    });
    installmentId = charge.installments[0]?.id ?? "";
    code = await codeForInstallment(db, installmentId);
  });

  test.afterAll(async () => {
    const db = testDb();
    const banked = await db.bankTransaction.findMany({
      where: { sepayId: BigInt(sepayId) },
      select: { id: true },
    });
    const ids = banked.map((row) => row.id);
    await db.outbox.deleteMany({ where: { aggregateId: { in: ids } } });
    await db.bankTransaction.deleteMany({ where: { id: { in: ids } } });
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
  });

  test("sai khóa bị từ chối, chỉ nhận POST", async ({ request }) => {
    const body = hookBody(sepayId, 1_800_000, code);
    const wrong = await request.post(HOOK, {
      headers: { Authorization: "Apikey khong-dung" },
      data: body,
    });
    expect(wrong.status()).toBe(401);
    expect(await wrong.json()).toEqual({ success: false });
    const missing = await request.post(HOOK, { data: body });
    expect(missing.status()).toBe(401);
    expect(await testDb().bankTransaction.count({ where: { sepayId: BigInt(sepayId) } })).toBe(0);
    expect((await request.get(HOOK)).status()).toBe(405);
  });

  test("webhook đúng thì trang HV đổi sang Đã nhận đủ trong 5 giây; gửi lại không ghi trùng", async ({
    page,
    request,
  }) => {
    await signInFully(page, learner);
    await page.goto(`/hoc-phi/thanh-toan/${installmentId}`);
    await expect(page.getByTestId("transfer-code")).toHaveText(code);
    await expect(page.getByTestId("transfer-waiting")).toBeVisible();

    const body = hookBody(sepayId, 1_800_000, `IBFT ${code.toLowerCase()} hoc phi`);
    const auth = { Authorization: `Apikey ${KEY}` };
    const started = Date.now();
    const sent = await request.post(HOOK, { headers: auth, data: body });
    expect(sent.status()).toBe(200);
    expect(await sent.json()).toEqual({ success: true });
    await expect(page.getByTestId("transfer-paid")).toBeVisible({ timeout: 5_000 });
    expect(Date.now() - started).toBeLessThan(5_000);

    const again = await request.post(HOOK, { headers: auth, data: body });
    expect(again.status()).toBe(200);
    const db = testDb();
    expect(await db.tuitionPayment.count({ where: { installmentId } })).toBe(1);
    expect(await db.bankTransaction.count({ where: { sepayId: BigInt(sepayId) } })).toBe(1);
  });
});
