/**
 * [VI] E2E trang chủ "việc cần làm" (mục 2A.2, 2A.4, G2-10):
 *      - Chủ TT thấy hàng số liệu và "Việc chờ duyệt"; duyệt một yêu cầu hủy khoản thu ngay trên thẻ trong 2 chạm
 *        (Duyệt → xác nhận), ở lại trang chủ, khoản thu bị hủy.
 *      - HV bấm "Đóng học phí" trên trang chủ là tới mã QR (1 chạm, chỉ tiêu ≤ 2).
 *      - Giáo vụ thấy "Việc hôm nay" và lối tắt; HV không thấy khối của admin.
 * [EN] "To-do" home page E2E (sections 2A.2, 2A.4, G2-10):
 *      - Owners see the figures row and "Awaiting approval"; approve a void request right on the card in 2 taps
 *        (Approve → confirm), staying on the home page; the charge is void.
 *      - A student taps "Pay tuition" on the home page and reaches the QR (1 tap, target ≤ 2).
 *      - Staff see "Today" and shortcuts; students never see admin blocks.
 * @req 10, I.1, I.3, I.5
 * @see implementation-plan 2A.2, 2A.4
 */
import { expect, test } from "@playwright/test";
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

test.describe("trang chủ việc cần làm / to-do home", () => {
  let owner: TwoFactorAccount;
  let staff: TwoFactorAccount;
  let learner: TestAccount;
  let studentName = "";
  let payInstallmentId = "";
  let voidChargeId = "";
  let approvalId = "";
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
    owner = await createAdminAccount(project, "tc-owner", "OWNER");
    staff = await createAdminAccount(project, "tc-staff");
    learner = await createTestAccount({ project, name: "tc-hv", role: "STUDENT", onboarded: true });
    studentName = `Lý Minh Châu ${tag}${suffix}`;
    const student = await db.student.create({
      data: {
        userId: learner.userId,
        code: `TC${tag}${suffix}`,
        fullName: studentName,
        dateOfBirth: new Date(Date.UTC(2001, 1, 2)),
        status: "STUDYING",
      },
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const courseId = (
      await db.course.create({
        data: {
          code: `TC-${tag}${suffix}`,
          name: `Khóa trang chủ ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(
      `${new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10)}T00:00:00Z`,
    );
    /** [VI] Một lớp đang học có HV và khoản thu 1 đợt. / [EN] A running class with the student and a 1-part charge. */
    const billedClass = async (name: string, amount: number, dueInDays: number) => {
      const classId = (
        await db.class.create({
          data: {
            branchId: branch.id,
            courseId,
            name: `${name} ${suffix}`,
            mode: "ONLINE",
            startsOn: startDay,
            endsOn: new Date(startDay.getTime() + 90 * DAY),
            minStudents: 1,
            maxStudents: 10,
            enrolledCount: 1,
            tuitionVnd: amount,
            status: "ACTIVE",
            openedOn: startDay,
            createdById: staff.userId,
          },
        })
      ).id;
      const enrollment = await db.enrollment.create({
        data: { classId, studentId: student.id, joinedOn: startDay },
      });
      const due = new Date(startDay.getTime() + dueInDays * DAY);
      return db.charge.create({
        data: {
          enrollmentId: enrollment.id,
          studentId: student.id,
          classId,
          listPriceVnd: amount,
          amountVnd: amount,
          billedFrom: startDay,
          installments: { create: { seq: 1, amountVnd: amount, dueOn: due, originalDueOn: due } },
        },
        include: { installments: true },
      });
    };
    const payCharge = await billedClass("Lớp trang chủ A", 1_200_000, 5);
    payInstallmentId = payCharge.installments[0]?.id ?? "";
    const voidCharge = await billedClass("Lớp trang chủ B", 900_000, 40);
    voidChargeId = voidCharge.id;
    // [VI] Gửi từ lâu để đứng đầu hàng chờ (cũ trước). / [EN] Dated long ago so it leads the queue (oldest first).
    approvalId = (
      await db.approvalRequest.create({
        data: {
          kind: "VOID",
          chargeId: voidChargeId,
          reason: "HV chuyển sang lớp khác, ghi trùng khoản thu",
          requestedById: staff.userId,
          requestedAt: new Date("2000-01-01T00:00:00Z"),
        },
      })
    ).id;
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

  test("Chủ TT duyệt yêu cầu ngay trên trang chủ trong 2 chạm", async ({ page }) => {
    await signInFully(page, owner);
    await expect(page.getByRole("region", { name: "Số liệu chính" })).toContainText("Đã thu");
    const approvals = page.getByTestId("home-approvals");
    const card = approvals.getByRole("listitem").filter({ hasText: studentName });
    await expect(card).toContainText(`Hủy khoản thu của ${studentName}`);

    await card.getByRole("button", { name: "Duyệt", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Duyệt", exact: true }).click();

    await expect(page).toHaveURL(/\/\?xong=duyet$/);
    await expect(page.getByText("Đã duyệt yêu cầu.")).toBeVisible();
    await expect(page.getByTestId("home-approvals").filter({ hasText: studentName })).toHaveCount(
      0,
    );
    const db = testDb();
    expect(await db.approvalRequest.findUnique({ where: { id: approvalId } })).toMatchObject({
      status: "APPROVED",
      decidedById: owner.userId,
    });
    expect(await db.charge.findUnique({ where: { id: voidChargeId } })).toMatchObject({
      status: "VOID",
    });
  });

  test("HV bấm Đóng học phí trên trang chủ là tới mã QR", async ({ page }) => {
    await signInFully(page, learner);
    await expect(page.getByRole("region", { name: "Số liệu chính" })).toHaveCount(0);
    await expect(page.getByTestId("home-approvals")).toHaveCount(0);
    const tuition = page.getByTestId("home-tuition");
    await expect(tuition).toContainText("1.200.000");
    await tuition.getByTestId("home-pay").click();
    await expect(page).toHaveURL(new RegExp(`/hoc-phi/thanh-toan/${payInstallmentId}$`));
    await expect(page.getByTestId("transfer-code")).toBeVisible();
    await expect(page.getByTestId("transfer-qr")).toBeVisible();
  });

  test("Giáo vụ thấy Việc hôm nay và lối tắt, không thấy Việc chờ duyệt", async ({ page }) => {
    await signInFully(page, staff);
    await expect(page.getByRole("region", { name: /Việc hôm nay/ })).toBeVisible();
    const shortcuts = page.getByRole("navigation", { name: "Lối tắt" });
    await expect(shortcuts.getByRole("link", { name: "Lớp học" })).toHaveAttribute(
      "href",
      "/quan-tri/lop-hoc",
    );
    await expect(shortcuts.getByRole("link", { name: "Hệ thống" })).toHaveCount(0);
    await expect(page.getByTestId("home-approvals")).toHaveCount(0);
  });
});
