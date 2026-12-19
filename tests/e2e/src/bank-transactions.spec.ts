/**
 * [VI] E2E xử lý giao dịch ngân hàng (I.5, I.2, G2-18): một giao dịch thiếu mã vào "Giao dịch chưa khớp"; Giáo vụ mở
 *      trang, tìm HV, gán vào đợt → giao dịch "Đã khớp", có biên nhận, ghi audit log; thẻ "Theo ngày" có giao dịch đó;
 *      HV mở trang giao dịch nhận 404. Giao dịch tạo qua `ingestTransfer` (như webhook) nên không cần khóa SePay.
 * [EN] Bank transaction handling E2E (I.5, I.2, G2-18): a transfer without a code lands in "Unmatched"; staff open it,
 *      search the student and assign it → the transaction is matched, a receipt exists, the audit log has the action;
 *      the "By day" tab lists it; a student gets a 404. The transaction comes through `ingestTransfer` (like the
 *      webhook), so no SePay key is needed.
 * @req I.5, I.2, 7, 13
 */
import { expect, test } from "@playwright/test";
import { ingestTransfer, paymentsRuntime } from "@ttt/domain/payments";
import { randomInt } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;

test.describe("giao dịch ngân hàng / bank transactions", () => {
  let staff: TwoFactorAccount;
  let learner: TestAccount;
  let installmentId = "";
  let transactionId = "";
  let studentName = "";
  let content = "";
  const sepayId = BigInt(randomInt(1, 2 ** 31 - 1)) * 1000n + BigInt(randomInt(0, 999));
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
    staff = await createAdminAccount(project, "gd-staff");
    learner = await createTestAccount({ project, name: "gd-hv", role: "STUDENT", onboarded: true });
    studentName = `Đỗ Khánh Linh ${tag}${suffix}`;
    const student = await db.student.create({
      data: {
        userId: learner.userId,
        code: `GD${tag}${suffix}`,
        fullName: studentName,
        dateOfBirth: new Date(Date.UTC(2000, 5, 1)),
        status: "STUDYING",
      },
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const courseId = (
      await db.course.create({
        data: {
          code: `GD-${tag}${suffix}`,
          name: `Khóa giao dịch ${suffix}`,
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
          name: `Lớp giao dịch ${suffix}`,
          mode: "ONLINE",
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 1,
          tuitionVnd: 1_200_000,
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
        listPriceVnd: 1_200_000,
        amountVnd: 1_200_000,
        billedFrom: startDay,
        installments: { create: { seq: 1, amountVnd: 1_200_000, dueOn: due, originalDueOn: due } },
      },
      include: { installments: true },
    });
    installmentId = charge.installments[0]?.id ?? "";
    content = `PH chuyen hoc phi con ${suffix}`;
    const result = await ingestTransfer(
      paymentsRuntime(),
      {
        sepayId,
        direction: "IN",
        amountVnd: 1_200_000,
        content,
        code: null,
        referenceCode: `FT${sepayId.toString()}`,
        gateway: "Vietcombank",
        accountNumber: "0123456789",
        transactionAt: new Date(),
        raw: { id: Number(sepayId % 1_000_000_000n) },
      },
      "WEBHOOK",
    );
    if (result.status !== "unmatched") throw new Error(`expected unmatched, got ${result.status}`);
    transactionId = result.bankTransactionId;
  });

  test.afterAll(async () => {
    const db = testDb();
    await db.outbox.deleteMany({ where: { aggregateId: transactionId } });
    await db.bankTransaction.deleteMany({ where: { id: transactionId } });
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

  test("Giáo vụ gán giao dịch chưa khớp vào đúng đợt, có audit", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/hoc-phi/giao-dich");
    await expect(
      page.getByRole("heading", { level: 1, name: "Giao dịch ngân hàng" }),
    ).toBeVisible();
    await page.locator(`a[href="/quan-tri/hoc-phi/giao-dich/${transactionId}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/quan-tri/hoc-phi/giao-dich/${transactionId}$`));
    await expect(page.getByTestId("tx-content")).toHaveText(content);
    await expect(page.locator("p", { hasText: /^Nội dung không có mã HM$/ })).toBeVisible();

    await page.getByRole("searchbox").fill(studentName.slice(0, 13));
    await page.getByRole("searchbox").press("Enter");
    const choice = page.getByRole("listitem").filter({ hasText: studentName });
    await expect(choice).toBeVisible();
    await choice.getByRole("button", { name: "Gán vào đợt này" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Gán vào đợt này" }).click();

    await expect(page.getByText("Đã gán giao dịch vào đợt và tạo biên nhận.")).toBeVisible();
    await expect(page.getByText("Đã khớp", { exact: true })).toBeVisible();
    await expect(page.getByText("Giáo vụ gán tay")).toBeVisible();

    const db = testDb();
    const payment = await db.tuitionPayment.findFirstOrThrow({
      where: { installmentId },
      include: { receipt: true },
    });
    expect(payment).toMatchObject({
      amountVnd: 1_200_000,
      bankTransactionId: transactionId,
      recordedById: staff.userId,
    });
    expect(payment.receipt).not.toBeNull();
    expect(
      await db.auditLog.count({
        where: {
          action: "payments.assigned",
          resourceId: transactionId,
          actorId: staff.userId,
        },
      }),
    ).toBe(1);

    await page.goto("/quan-tri/hoc-phi/giao-dich?tab=theo-ngay");
    await expect(
      page.locator(`a[href="/quan-tri/hoc-phi/giao-dich/${transactionId}"]`),
    ).toBeVisible();
  });

  test("HV không mở được trang giao dịch", async ({ page }) => {
    await signInFully(page, learner);
    await page.goto("/quan-tri/hoc-phi/giao-dich");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
