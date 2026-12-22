/**
 * [VI] E2E chuyển khoản học phí (I.5, G2-15): khi Chủ TT đã bật chuyển khoản, HV bấm "Chuyển khoản" ở trang Học phí
 *      thì thấy mã QR, số tài khoản và nội dung là mã HM ngẫu nhiên (đúng mã lưu trong DB, không chứa tên); HV khác mở
 *      cùng link hay hỏi trạng thái đều gặp 404; khi tiền được ghi nhận, trang đang mở tự đổi sang "Đã nhận đủ".
 * [EN] Tuition transfer E2E (I.5, G2-15): with transfers enabled, a student taps "Transfer" on the Tuition page and
 *      sees the QR code, the account number and a random HM code as the note (the one stored in the DB, no names);
 *      another student opening the same link or polling its status gets a 404; when money is recorded, the open page
 *      switches to "Fully received" by itself.
 * @req I.5, 9
 */
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { createTestAccount, testDb, type TestAccount } from "./support/accounts";
import { signInFully } from "./support/ui";

// [VI] Các bước nối tiếp trên cùng một đợt. / [EN] Steps build on the same installment.
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;
const CODE = /^HM[2-9A-HJ-NP-Z]{8}$/;

test.describe("chuyển khoản học phí / tuition transfer", () => {
  let learner: TestAccount;
  let other: TestAccount;
  let installmentId = "";
  let chargeId = "";
  const suffix = String(randomInt(1000, 9999));
  let settingsBefore: Awaited<
    ReturnType<ReturnType<typeof testDb>["tuitionSettings"]["findUnique"]>
  > = null;
  let bankBefore: Awaited<ReturnType<ReturnType<typeof testDb>["bankAccount"]["findUnique"]>> =
    null;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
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

    const staff = await createTestAccount({ project, name: "ck-staff", role: "STAFF" });
    learner = await createTestAccount({
      project,
      name: "ck-hv1",
      role: "STUDENT",
      onboarded: true,
    });
    other = await createTestAccount({ project, name: "ck-hv2", role: "STUDENT", onboarded: true });
    const studentA = await db.student.create({
      data: {
        userId: learner.userId,
        code: `CK${tag}${suffix}1`,
        fullName: `Phạm Thu Trang ${suffix}`,
        dateOfBirth: new Date(Date.UTC(2000, 4, 2)),
        status: "STUDYING",
      },
    });
    await db.student.create({
      data: {
        userId: other.userId,
        code: `CK${tag}${suffix}2`,
        fullName: `Vũ Đức Long ${suffix}`,
        dateOfBirth: new Date(Date.UTC(2000, 5, 2)),
        status: "STUDYING",
      },
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const courseId = (
      await db.course.create({
        data: {
          code: `CK-${tag}${suffix}`,
          name: `Khóa chuyển khoản ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const start = new Date(Date.now() - 3 * DAY);
    const startDay = new Date(`${start.toISOString().slice(0, 10)}T00:00:00Z`);
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: `Lớp CK ${suffix}`,
          mode: "ONLINE",
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 1,
          tuitionVnd: 2_400_000,
          status: "ACTIVE",
          openedOn: startDay,
          createdById: staff.userId,
        },
      })
    ).id;
    const enrollment = await db.enrollment.create({
      data: { classId, studentId: studentA.id, joinedOn: startDay },
    });
    const due = new Date(startDay.getTime() + 10 * DAY);
    const charge = await db.charge.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: studentA.id,
        classId,
        listPriceVnd: 2_400_000,
        amountVnd: 2_400_000,
        billedFrom: startDay,
        installments: {
          create: { seq: 1, amountVnd: 2_400_000, dueOn: due, originalDueOn: due },
        },
      },
      include: { installments: true },
    });
    chargeId = charge.id;
    installmentId = charge.installments[0]?.id ?? "";
  });

  test.afterAll(async () => {
    const db = testDb();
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

  test("HV mở trang chuyển khoản thấy QR và mã; HV khác gặp 404", async ({ page, browser }) => {
    await signInFully(page, learner);
    await page.goto("/hoc-phi");
    await page.getByTestId("transfer-next").click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Chuyển khoản học phí" }),
    ).toBeVisible();
    await expect(page.getByTestId("transfer-qr").locator("svg")).toBeVisible();
    const code = (await page.getByTestId("transfer-code").textContent())?.trim() ?? "";
    expect(code).toMatch(CODE);
    const stored = await testDb().paymentCode.findUniqueOrThrow({ where: { installmentId } });
    expect(stored.code).toBe(code);
    await expect(page.getByText("0123 4567 89")).toBeVisible();
    await expect(page.getByText("2.400.000 đ").first()).toBeVisible();
    await expect(page.getByTestId("transfer-waiting")).toBeVisible();

    // [VI] Mở lại vẫn đúng mã cũ. / [EN] Reopening keeps the same code.
    await page.reload();
    await expect(page.getByTestId("transfer-code")).toHaveText(code);

    const otherContext = await browser.newContext();
    const otherPage = await otherContext.newPage();
    await signInFully(otherPage, other);
    await otherPage.goto(`/hoc-phi/thanh-toan/${installmentId}`);
    await expect(
      otherPage.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    const status = await otherPage.request.get(`/hoc-phi/thanh-toan/${installmentId}/trang-thai`);
    expect(status.status()).toBe(404);
    await otherContext.close();
  });

  test("tiền về thì trang đang mở tự đổi sang Đã nhận đủ", async ({ page }) => {
    await signInFully(page, learner);
    await page.goto(`/hoc-phi/thanh-toan/${installmentId}`);
    await expect(page.getByTestId("transfer-waiting")).toBeVisible();
    const db = testDb();
    await db.installment.update({
      where: { id: installmentId },
      data: { paidVnd: 2_400_000, paidAt: new Date() },
    });
    await db.charge.update({
      where: { id: chargeId },
      data: { paidVnd: 2_400_000, status: "PAID" },
    });
    // [VI] Ghi thẳng DB nên không có tín hiệu realtime; đang nối realtime thì trang chỉ hỏi lại mỗi 30 giây (G4-08).
    // [EN] A direct DB write sends no realtime signal; while connected the page re-checks every 30 seconds (G4-08).
    await expect(page.getByTestId("transfer-paid")).toContainText("Đã nhận đủ tiền đợt này", {
      timeout: 45_000,
    });
  });
});
