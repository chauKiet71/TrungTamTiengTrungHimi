/**
 * [VI] E2E học phí (I.1, I.2, I.3, G2-07): HV vào lớp đang học thì có khoản thu (gọi đúng hàm consumer dùng); Giáo vụ
 *      tìm HV trong trang Học phí, thu tiền mặt một phần, xem biên nhận (số tiền bằng chữ), gia hạn đợt; giảm giá trong
 *      mức thì áp ngay, vượt mức thì phải gửi Chủ TT; đề nghị hủy khoản thu chưa đóng; Chủ TT duyệt cả hai từ hàng chờ.
 *      HV thấy số cần đóng và biên nhận của mình; HV khác mở biên nhận đó gặp 404; GV không vào được trang học phí.
 * [EN] Tuition E2E (I.1, I.2, I.3, G2-07): a student joining an active class gets a charge (via the same function the
 *      consumer uses); staff find the student on the Tuition page, record partial cash, view the receipt (amount in
 *      words) and extend the installment; a discount within the limit applies at once, over the limit must go to the
 *      owner; staff propose voiding an unpaid charge; the owner approves both from the queue. Students see what they
 *      owe and their receipt; another student opening that receipt gets a 404; teachers cannot open tuition pages.
 * @req I.1, I.2, I.3, 7
 */
import { expect, test, type Page } from "@playwright/test";
import { billEnrollment } from "@ttt/domain/tuition";
import { randomInt } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully, submitAndSettle } from "./support/ui";

// [VI] Các bước nối tiếp nhau trên cùng hai khoản thu. / [EN] Steps build on the same two charges.
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;

/** [VI] Ngày "YYYY-MM-DD" theo giờ VN, cộng thêm số ngày. / [EN] Vietnam "YYYY-MM-DD" day plus some days. */
function vnDayPlus(days: number): string {
  return new Date(Date.now() + 7 * 3_600_000 + days * DAY).toISOString().slice(0, 10);
}

/** [VI] Hộp thoại đang mở. / [EN] The open dialog. */
const dialogOf = (page: Page) => page.getByRole("dialog").filter({ visible: true });

test.describe("học phí / tuition", () => {
  let staff: TwoFactorAccount;
  let owner: TwoFactorAccount;
  let teacher: TestAccount;
  let learner: TestAccount;
  let other: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const className = `Học phí ${suffix}`;
  const nameA = `Trần Thu Hà ${suffix}`;
  const nameB = `Đỗ Minh Khang ${suffix}`;
  let codeA = "";
  let chargeA = "";
  let chargeB = "";
  let receiptUrl = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const db = testDb();
    staff = await createAdminAccount(project, "hp-staff");
    owner = await createAdminAccount(project, "hp-owner", "OWNER");
    teacher = await createTestAccount({ project, name: "hp-gv", role: "TEACHER", onboarded: true });
    learner = await createTestAccount({
      project,
      name: "hp-hv1",
      role: "STUDENT",
      onboarded: true,
    });
    other = await createTestAccount({ project, name: "hp-hv2", role: "STUDENT", onboarded: true });
    codeA = `HP${tag}${suffix}1`;
    const studentA = await db.student.create({
      data: {
        userId: learner.userId,
        code: codeA,
        fullName: nameA,
        dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
        status: "STUDYING",
      },
    });
    const studentB = await db.student.create({
      data: {
        userId: other.userId,
        code: `HP${tag}${suffix}2`,
        fullName: nameB,
        dateOfBirth: new Date(Date.UTC(2001, 0, 15)),
        status: "STUDYING",
      },
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const courseId = (
      await db.course.create({
        data: {
          code: `HP-${tag}${suffix}`,
          name: `Khóa học phí ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    // [VI] Lớp mở 10 ngày trước: đợt duy nhất hạn sau 7 ngày nên đang quá hạn. / [EN] Opened 10 days ago: the single
    //      installment was due after 7 days, so it is overdue.
    const startDay = new Date(`${vnDayPlus(-10)}T00:00:00Z`);
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "OFFLINE",
          room: `P.HP${suffix}`,
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 2,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          openedOn: startDay,
          createdById: staff.userId,
        },
      })
    ).id;
    for (const studentId of [studentA.id, studentB.id]) {
      const enrollment = await db.enrollment.create({
        data: { classId, studentId, joinedOn: startDay },
      });
      await db.$transaction((tx) => billEnrollment(tx, enrollment.id));
    }
    const charges = await db.charge.findMany({
      where: { classId },
      select: { id: true, studentId: true },
    });
    chargeA = charges.find((row) => row.studentId === studentA.id)?.id ?? "";
    chargeB = charges.find((row) => row.studentId === studentB.id)?.id ?? "";
    expect(chargeA).not.toBe("");
    expect(chargeB).not.toBe("");
  });

  test("Giáo vụ thu tiền mặt một phần, xem biên nhận và gia hạn", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/hoc-phi?q=${codeA}`);
    await expect(page.getByRole("heading", { level: 1, name: "Học phí" })).toBeVisible();
    await page.getByRole("link", { name: new RegExp(nameA) }).click();
    await expect(page).toHaveURL(new RegExp(`/quan-tri/hoc-phi/${chargeA}`));
    await expect(page.getByRole("heading", { level: 1, name: nameA })).toBeVisible();
    await expect(
      page.getByText(/Hạn \d{2}\/\d{2}\/\d{4} · quá 3 ngày/).filter({ visible: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Thu tiền mặt" }).click();
    const cash = dialogOf(page);
    await cash.getByLabel("Số tiền nhận (đồng)").fill("1.000.000");
    await expect(cash.getByText(/Đóng một phần: còn thiếu 2\.000\.000/)).toBeVisible();
    await submitAndSettle(page, () => cash.getByRole("button", { name: "Ghi nhận" }).click());
    await expect(
      page.getByText("Đã ghi nhận tiền mặt và tạo biên nhận.").filter({ visible: true }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Xem và in biên nhận" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Biên nhận" })).toBeVisible();
    const receipt = page.locator("#receipt");
    await expect(receipt).toContainText(/BN-\d{6}/);
    await expect(receipt).toContainText("Bằng chữ: Một triệu đồng");
    await expect(receipt).toContainText(nameA);
    await expect(page.getByRole("button", { name: "In biên nhận" })).toBeVisible();
    receiptUrl = new URL(page.url()).pathname;

    await page.goto(`/quan-tri/hoc-phi/${chargeA}`);
    await page.getByRole("button", { name: "Gia hạn" }).click();
    const extend = dialogOf(page);
    const newDue = vnDayPlus(14);
    await extend.getByLabel("Hạn mới").fill(newDue);
    await extend.getByLabel("Lý do").fill("Phụ huynh xin lùi hạn hai tuần");
    await submitAndSettle(page, () => extend.getByRole("button", { name: "Gia hạn" }).click());
    await expect(page.getByText("Đã gia hạn đợt đóng.").filter({ visible: true })).toBeVisible();
    await expect(page.getByText(/đã gia hạn, hạn đầu/).filter({ visible: true })).toBeVisible();

    const installment = await testDb().installment.findFirstOrThrow({
      where: { chargeId: chargeA },
    });
    expect(installment.dueOn.toISOString().slice(0, 10)).toBe(newDue);
    expect(installment.paidVnd).toBe(1_000_000);
    expect(installment.extendedCount).toBe(1);
  });

  test("Giáo vụ giảm trong mức thì áp ngay, vượt mức phải gửi Chủ TT; đề nghị hủy khoản chưa đóng", async ({
    page,
  }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/hoc-phi/${chargeA}`);
    // [VI] Đã có khoản đóng nên không hủy được. / [EN] It has a payment, so it cannot be voided.
    await expect(page.getByRole("button", { name: "Đề nghị hủy" })).toHaveCount(0);

    await page.getByRole("button", { name: "Giảm giá" }).click();
    let discount = dialogOf(page);
    await discount.getByLabel("Số tiền giảm (đồng)").fill("200.000");
    await submitAndSettle(page, () =>
      discount.getByRole("button", { name: "Áp giảm giá" }).click(),
    );
    await expect(page.getByText("Đã áp giảm giá.").filter({ visible: true })).toBeVisible();

    await page.getByRole("button", { name: "Giảm giá" }).click();
    discount = dialogOf(page);
    await discount.getByLabel("Số tiền giảm (đồng)").fill("300.000");
    await expect(discount.getByText("Vượt mức bạn được tự áp.")).toBeVisible();
    await expect(discount.getByRole("button", { name: "Áp giảm giá" })).toHaveCount(0);
    await discount.getByLabel("Lý do").fill("Anh chị em ruột cùng học, xin thêm ưu đãi");
    await submitAndSettle(page, () =>
      discount.getByRole("button", { name: "Gửi Chủ TT duyệt" }).click(),
    );
    await expect(
      page.getByText("Đã gửi yêu cầu giảm giá cho Chủ trung tâm duyệt.").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/Chờ Chủ trung tâm duyệt: Giảm thêm 300\.000/).filter({ visible: true }),
    ).toBeVisible();
    // [VI] Giáo vụ không tự duyệt được; đang chờ thì không gửi thêm. / [EN] Staff cannot decide; no second request.
    await expect(page.getByRole("button", { name: "Duyệt", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Giảm giá" })).toHaveCount(0);

    let charge = await testDb().charge.findUniqueOrThrow({ where: { id: chargeA } });
    expect(charge.discountVnd).toBe(200_000);

    await page.goto(`/quan-tri/hoc-phi/${chargeB}`);
    await page.getByRole("button", { name: "Đề nghị hủy" }).click();
    const proposal = dialogOf(page);
    await proposal.getByLabel("Lý do").fill("Xếp nhầm lớp, HV chuyển sang lớp tối");
    await submitAndSettle(page, () =>
      proposal.getByRole("button", { name: "Đề nghị hủy" }).click(),
    );
    await expect(
      page
        .getByText("Đã gửi đề nghị hủy khoản thu cho Chủ trung tâm duyệt.")
        .filter({ visible: true }),
    ).toBeVisible();
    charge = await testDb().charge.findUniqueOrThrow({ where: { id: chargeB } });
    expect(charge.status).toBe("OPEN");
  });

  test("Chủ TT duyệt giảm giá và hủy khoản thu từ hàng chờ", async ({ page }) => {
    await signInFully(page, owner);
    await expect(page.getByRole("link", { name: /Còn phải thu/ })).toBeVisible();
    await page.goto("/quan-tri/hoc-phi?tab=cho-duyet");
    await expect(page.getByRole("heading", { name: "Yêu cầu chờ duyệt" })).toBeVisible();

    const discountRow = page
      .getByRole("listitem")
      .filter({ hasText: "Giảm 300.000 đ" })
      .filter({ hasText: nameA });
    await discountRow.getByRole("button", { name: "Duyệt" }).click();
    await submitAndSettle(page, () =>
      dialogOf(page).getByRole("button", { name: "Duyệt" }).click(),
    );
    await expect(page.getByText("Đã duyệt yêu cầu.").filter({ visible: true })).toBeVisible();
    await expect(discountRow).toHaveCount(0);

    const voidRow = page.getByRole("listitem").filter({ hasText: `Hủy khoản thu của ${nameB}` });
    await voidRow.getByRole("button", { name: "Duyệt" }).click();
    await submitAndSettle(page, () =>
      dialogOf(page).getByRole("button", { name: "Duyệt" }).click(),
    );
    await expect(voidRow).toHaveCount(0);

    const [a, b] = await Promise.all([
      testDb().charge.findUniqueOrThrow({ where: { id: chargeA } }),
      testDb().charge.findUniqueOrThrow({ where: { id: chargeB } }),
    ]);
    expect(a.discountVnd).toBe(500_000);
    expect(a.amountVnd).toBe(2_500_000);
    expect(b.status).toBe("VOID");

    await page.goto(`/quan-tri/hoc-phi/${chargeA}`);
    await expect(page.getByText(/Đề nghị giảm 300\.000/).filter({ visible: true })).toBeVisible();
    await expect(
      page.getByText("Đã duyệt", { exact: true }).filter({ visible: true }),
    ).toBeVisible();
  });

  test("HV thấy học phí và biên nhận của mình; HV khác gặp 404", async ({ page, browser }) => {
    await signInFully(page, learner);
    await expect(page.getByRole("link", { name: /Học phí cần đóng/ })).toContainText("1.500.000");
    await page.goto("/hoc-phi");
    await expect(page.getByRole("heading", { level: 1, name: "Học phí" })).toBeVisible();
    const due = page.getByRole("region", { name: "Cần đóng" });
    await expect(due).toContainText("1.500.000");
    await expect(due).toContainText(className);
    await page.getByRole("link", { name: /BN-\d{6}/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Biên nhận" })).toBeVisible();
    await expect(page.locator("#receipt")).toContainText("1.000.000");

    const otherPage = await (await browser.newContext()).newPage();
    await signInFully(otherPage, other);
    await otherPage.goto(receiptUrl);
    await expect(
      otherPage.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    // [VI] Khoản thu đã hủy không hiện với HV. / [EN] Void charges are hidden from students.
    await otherPage.goto("/hoc-phi");
    await expect(otherPage.getByText("Bạn chưa có khoản học phí nào.")).toBeVisible();
  });

  test("GV không vào được trang học phí", async ({ page }) => {
    await signInFully(page, teacher);
    for (const path of ["/quan-tri/hoc-phi", `/quan-tri/hoc-phi/${chargeA}`, "/hoc-phi"]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
      ).toBeVisible();
    }
  });
});
