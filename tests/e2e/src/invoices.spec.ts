/**
 * [VI] E2E hóa đơn điện tử (mục U, G2B-07) với môi trường thử nội bộ: Giáo vụ (được Chủ TT cho phép) mở "Hóa đơn điện
 *      tử" từ trang Học phí, lọc "Lỗi phát hành" thấy nhãn "Lỗi quá 24 giờ", phát hành một nháp và phát hành lại một
 *      hóa đơn lỗi; HV thấy hóa đơn đã phát hành của mình ở trang Học phí, mở bản in, tải XML và chọn xuất hóa đơn cho
 *      công ty; HV khác mở cùng link hay tải XML đều 404; Chủ TT lưu cài đặt, Giáo vụ mở cài đặt thì 404.
 * [EN] E-invoice E2E (section U, G2B-07) with the built-in sandbox: staff (allowed by the owner) open "E-invoices" from
 *      the Tuition page, filter "Failed" and see the "Failed over 24 hours" badge, issue a draft and re-issue a failed
 *      one; the student sees their issued invoice on the Tuition page, opens the printable copy, downloads the XML and
 *      chooses a company buyer; another student opening the link or the XML gets a 404; the owner saves the settings
 *      while staff get a 404 on the settings page.
 * @req U, 7, 10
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

test.describe("hóa đơn điện tử / e-invoices", () => {
  let owner: TwoFactorAccount;
  let staff: TwoFactorAccount;
  let learner: TestAccount;
  let other: TestAccount;
  let draftId = "";
  let failedId = "";
  let studentName = "";
  const suffix = String(randomInt(1000, 9999));
  let settingsBefore: Awaited<
    ReturnType<ReturnType<typeof testDb>["invoiceSettings"]["findUnique"]>
  > = null;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const db = testDb();
    settingsBefore = await db.invoiceSettings.findUnique({ where: { id: 1 } });
    await db.invoiceSettings.deleteMany({});
    await db.invoiceSettings.create({
      data: {
        id: 1,
        provider: "SANDBOX",
        sellerTaxCode: "0101234567",
        templateCode: "1",
        series: "C26TAA",
        vatRate: "KCT",
        autoIssue: false,
        staffMayIssue: true,
      },
    });

    owner = await createAdminAccount(project, "hd-owner", "OWNER");
    staff = await createAdminAccount(project, "hd-staff");
    learner = await createTestAccount({
      project,
      name: "hd-hv1",
      role: "STUDENT",
      onboarded: true,
    });
    other = await createTestAccount({ project, name: "hd-hv2", role: "STUDENT", onboarded: true });
    studentName = `Đỗ Thu Hà ${suffix}`;
    const student = await db.student.create({
      data: {
        userId: learner.userId,
        code: `HD${tag}${suffix}1`,
        fullName: studentName,
        dateOfBirth: new Date(Date.UTC(2000, 4, 2)),
        status: "STUDYING",
      },
    });
    await db.student.create({
      data: {
        userId: other.userId,
        code: `HD${tag}${suffix}2`,
        fullName: `Lý Minh Khôi ${suffix}`,
        dateOfBirth: new Date(Date.UTC(2000, 5, 2)),
        status: "STUDYING",
      },
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const courseId = (
      await db.course.create({
        data: {
          code: `HD-${tag}${suffix}`,
          name: `Khóa hóa đơn ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const start = new Date(Date.now() - 3 * DAY);
    const startDay = new Date(`${start.toISOString().slice(0, 10)}T00:00:00Z`);
    const className = `Lớp HĐ ${suffix}`;
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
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
      data: { classId, studentId: student.id, joinedOn: startDay },
    });
    const charge = await db.charge.create({
      data: {
        enrollmentId: enrollment.id,
        studentId: student.id,
        classId,
        listPriceVnd: 2_400_000,
        amountVnd: 2_400_000,
        paidVnd: 2_400_000,
        billedFrom: startDay,
        installments: {
          create: [1, 2].map((seq) => ({
            seq,
            amountVnd: 1_200_000,
            paidVnd: 1_200_000,
            paidAt: new Date(),
            dueOn: new Date(startDay.getTime() + seq * 10 * DAY),
            originalDueOn: new Date(startDay.getTime() + seq * 10 * DAY),
          })),
        },
      },
      include: { installments: { orderBy: { seq: "asc" } } },
    });
    // [VI] Không có worker trong e2e: ghi khoản đóng và hóa đơn thẳng vào DB như consumer làm.
    // [EN] No worker in e2e: write the payments and invoices directly, as the consumer would.
    const invoice = async (seq: number, failed: boolean) => {
      const installment = charge.installments[seq - 1];
      const payment = await db.tuitionPayment.create({
        data: {
          chargeId: charge.id,
          installmentId: installment?.id ?? "",
          studentId: student.id,
          amountVnd: 1_200_000,
          method: "CASH",
          receivedAt: new Date(),
        },
      });
      const row = await db.invoice.create({
        data: {
          kind: "ORIGINAL",
          status: failed ? "FAILED" : "DRAFT",
          studentId: student.id,
          paymentId: payment.id,
          amountVnd: 1_200_000,
          description: `Học phí lớp ${className}, đợt ${String(seq)}/2`,
          vatRate: "KCT",
          buyerKind: "STUDENT",
          buyerName: studentName,
          attempts: failed ? 1 : 0,
          lastError: failed ? "NETWORK" : null,
          failedSince: failed ? new Date(Date.now() - 30 * 3_600_000) : null,
          provider: failed ? "SANDBOX" : null,
        },
      });
      return row.id;
    };
    draftId = await invoice(1, false);
    failedId = await invoice(2, true);
  });

  test.afterAll(async () => {
    const db = testDb();
    await db.invoiceSettings.deleteMany({});
    if (settingsBefore) await db.invoiceSettings.create({ data: settingsBefore });
  });

  test("Giáo vụ phát hành nháp và phát hành lại hóa đơn lỗi", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/hoc-phi");
    await page.getByRole("link", { name: "Hóa đơn điện tử" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Hóa đơn điện tử" })).toBeVisible();
    await expect(page.getByText("Đang dùng Môi trường thử nội bộ.")).toBeVisible();

    await page.getByRole("link", { name: /^Lỗi phát hành/ }).click();
    await expect(page).toHaveURL(/trang-thai=loi/);
    const failedRow = page.getByRole("link").filter({ hasText: studentName });
    await expect(failedRow).toHaveCount(1);
    await expect(failedRow.getByText("Lỗi quá 24 giờ")).toBeVisible();

    await page.goto(`/hoa-don/${draftId}`);
    await expect(page.getByText("Bản nháp, chưa phát hành.")).toBeVisible();
    await page.getByRole("button", { name: "Phát hành hóa đơn" }).click();
    await expect(page.getByText("Đã phát hành hóa đơn.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Tải XML" })).toBeVisible();
    await expect(page.getByText("Môi trường thử nội bộ: không có giá trị pháp lý")).toBeVisible();

    await page.goto(`/hoa-don/${failedId}`);
    await expect(page.getByText("Lần phát hành gần nhất không được.")).toBeVisible();
    await page.getByRole("button", { name: "Phát hành lại" }).click();
    await expect(page.getByText("Đã phát hành hóa đơn.")).toBeVisible();

    const rows = await testDb().invoice.findMany({
      where: { id: { in: [draftId, failedId] } },
      select: { status: true, issuedById: true, lastError: true },
    });
    expect(rows.every((row) => row.status === "ISSUED" && row.issuedById === staff.userId)).toBe(
      true,
    );
    expect(rows.every((row) => row.lastError === null)).toBe(true);
  });

  test("HV xem, tải XML và chọn xuất hóa đơn cho công ty", async ({ page }) => {
    await signInFully(page, learner);
    await page.goto("/hoc-phi");
    const section = page.getByRole("region", { name: "Hóa đơn điện tử" });
    await expect(section.getByRole("link", { name: /đợt 1\/2/ })).toBeVisible();
    const xml = await page.request.get(`/hoa-don/${draftId}/xml`);
    expect(xml.status()).toBe(200);
    expect(xml.headers()["content-disposition"]).toContain("hoa-don-C26TAA-");
    const body = await xml.text();
    expect(body).toContain("<MST>0101234567</MST>");
    expect(body).toContain("<MoiTruongThu>1</MoiTruongThu>");

    await section.getByRole("link", { name: /đợt 1\/2/ }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Hóa đơn giá trị gia tăng" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "In hóa đơn" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Xử lý hóa đơn" })).toHaveCount(0);

    await page.goto("/hoc-phi");
    await page.getByText("Thông tin xuất hóa đơn", { exact: true }).click();
    await page.getByRole("radio", { name: /Công ty/ }).check();
    await page.getByLabel("Tên công ty").fill("Công ty TNHH Kiểm Thử");
    await page.getByLabel("Mã số thuế").fill("0312345678");
    await page.getByLabel("Địa chỉ công ty").fill("Quận 1, TP.HCM");
    await page.getByRole("button", { name: "Lưu thông tin xuất hóa đơn" }).click();
    await expect(page.getByText("Đã lưu thông tin xuất hóa đơn.")).toBeVisible();
    const buyer = await testDb().invoiceBuyer.findFirst({
      where: { student: { userId: learner.userId } },
    });
    expect(buyer).toMatchObject({ kind: "COMPANY", taxCode: "0312345678" });
  });

  test("HV khác không mở được hóa đơn", async ({ page }) => {
    await signInFully(page, other);
    await page.goto(`/hoa-don/${draftId}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    expect((await page.request.get(`/hoa-don/${draftId}/xml`)).status()).toBe(404);
    await page.goto("/quan-tri/hoa-don");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });

  test("Chủ TT lưu cài đặt", async ({ page }) => {
    await signInFully(page, owner);
    await page.goto("/quan-tri/hoa-don/cai-dat");
    await expect(
      page.getByRole("heading", { level: 1, name: "Cài đặt hóa đơn điện tử" }),
    ).toBeVisible();
    await page.getByLabel("Ký hiệu").fill("C26TAB");
    await page.getByLabel("Mật khẩu hoặc khóa API").fill("khoa-e2e-bi-mat");
    const code = page.getByLabel("Mã xác thực");
    if (await code.isVisible()) await code.fill(await owner.device.nextCode());
    await page.getByRole("button", { name: "Lưu cài đặt" }).click();
    await expect(page.getByText("Đã lưu cài đặt hóa đơn điện tử.")).toBeVisible();
    await expect(page.getByText("Ký hiệu C26TAB")).toBeVisible();
    await expect(page.getByText("khoa-e2e-bi-mat")).toHaveCount(0);
    const saved = await testDb().invoiceSettings.findUniqueOrThrow({ where: { id: 1 } });
    expect(saved.series).toBe("C26TAB");
    expect(saved.credentialsBox ?? "").not.toContain("khoa-e2e-bi-mat");
  });

  test("Giáo vụ không mở được cài đặt hóa đơn", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/hoa-don/cai-dat");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
