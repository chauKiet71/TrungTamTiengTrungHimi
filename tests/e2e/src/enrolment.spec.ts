/**
 * [VI] E2E đăng ký học và danh sách chờ (mục Q, G2B-05): Giáo vụ đưa lead vào danh sách chờ của lớp đã đầy, trang lớp
 *      hiện thẻ "Danh sách chờ" có lead kèm lối "Đăng ký học"; ở trang lead, Giáo vụ chuyển lead thành học viên trong
 *      một lần bấm (họ tên/SĐT/email lấy từ lead), xếp vào lớp còn chỗ: thấy mã HV, mật khẩu tạm, câu "Đã xếp vào lớp
 *      … và sinh khoản học phí", lead sang "Đã đăng ký" và khối chỉ còn lối mở hồ sơ HV; dòng chờ của lead chuyển sang HV.
 * [EN] Enrolment and waiting list E2E (section Q, G2B-05): staff put a lead on a full class's waiting list, the class
 *      page shows a "Waiting list" card with the lead and an "Enrol" link; on the lead page staff convert the lead to a
 *      student in one click (name/phone/email come from the lead) into a class with seats: they see the student code,
 *      the temporary password and "placed in … and billed", the lead becomes "enrolled" and the block keeps only a link to the student;
 *      the lead's waiting row moves to the student.
 * @req Q, 3A, 10
 */
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  testUsername,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

const DAY = 24 * 3_600_000;

test.describe("đăng ký học / enrolment", () => {
  let staff: TwoFactorAccount;
  let leadId = "";
  let fullClassId = "";
  const suffix = String(randomInt(1000, 9999));
  const leadName = `Phan Đăng Ký ${suffix}`;
  const openName = `Lớp còn chỗ ${suffix}`;
  const fullName = `Lớp đã đầy ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "dk-staff");
    const holder = await createTestAccount({
      project,
      name: "dk-hv",
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const courseId = (
      await db.course.create({
        data: {
          code: `DK-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa đăng ký ${suffix}`,
          level: "HSK2",
          sessionCount: 24,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(Date.now() - 7 * DAY);
    const makeClass = async (name: string, maxStudents: number, enrolledCount: number) =>
      (
        await db.class.create({
          data: {
            branchId: branch.id,
            courseId,
            name,
            mode: "ONLINE",
            startsOn: startDay,
            endsOn: new Date(startDay.getTime() + 90 * DAY),
            minStudents: 1,
            maxStudents,
            enrolledCount,
            tuitionVnd: 3_000_000,
            status: "ACTIVE",
            openedOn: startDay,
            createdById: staff.userId,
          },
        })
      ).id;
    await makeClass(openName, 10, 0);
    fullClassId = await makeClass(fullName, 1, 1);
    // [VI] Lớp đầy: một HV chiếm chỗ duy nhất (sĩ số lưu sẵn ở enrolledCount). / [EN] The only seat is taken.
    const holderId = (
      await db.student.create({
        data: {
          userId: holder.userId,
          code: `D${suffix}`,
          fullName: `HV Giữ Chỗ ${suffix}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      })
    ).id;
    await db.enrollment.create({
      data: { classId: fullClassId, studentId: holderId, joinedOn: startDay },
    });
    const now = new Date();
    leadId = (
      await db.lead.create({
        data: {
          fullName: leadName,
          phone: `09${String(randomInt(10_000_000, 99_999_999))}`,
          email: `dang.ky.${suffix}@example.com`,
          source: "FACEBOOK",
          need: "HSK",
          status: "TRIED",
          consentAt: now,
          consentMethod: "PHONE",
          lastContactAt: now,
          assigneeId: staff.userId,
          createdById: staff.userId,
        },
      })
    ).id;
  });

  test("Giáo vụ đưa lead vào danh sách chờ của lớp đã đầy", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/tuyen-sinh/${leadId}`);
    const block = page.getByRole("region", { name: "Đăng ký học" });
    const select = block.getByLabel("Chờ lớp đã đầy");
    await select.selectOption({ value: fullClassId });
    await block.getByRole("button", { name: "Vào danh sách chờ" }).click();
    await expect(
      page.getByText("Đã đưa lead vào danh sách chờ.", { exact: false }).first(),
    ).toBeVisible();
    await expect(block.getByRole("button", { name: `Bỏ chờ lớp ${fullName}` })).toBeVisible();

    await page.goto(`/quan-tri/lop-hoc/${fullClassId}`);
    const card = page.getByRole("region", { name: /^Danh sách chờ/ });
    await expect(card.getByText(leadName)).toBeVisible();
    await expect(card.getByText("Lead", { exact: true })).toBeVisible();
    await expect(card.getByRole("link", { name: "Đăng ký học" })).toBeVisible();
  });

  test("Giáo vụ chuyển lead thành học viên và xếp vào lớp còn chỗ", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/lop-hoc/${fullClassId}`);
    await page
      .getByRole("region", { name: /^Danh sách chờ/ })
      .getByRole("link", { name: "Đăng ký học" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/quan-tri/tuyen-sinh/${leadId}`));
    const block = page.getByRole("region", { name: "Đăng ký học" });
    await block.getByLabel("Ngày sinh").fill("1998-05-20");
    const username = testUsername(test.info().project.name, "dk-moi");
    await block.getByLabel("Tên đăng nhập").fill(username);
    const select = block.getByLabel("Xếp vào lớp");
    const option = select.locator("option", { hasText: openName });
    await select.selectOption({ value: (await option.getAttribute("value")) ?? "" });
    await block.getByRole("button", { name: "Đăng ký học" }).click();

    await expect(block.getByRole("heading", { name: /^Đã đăng ký học · Mã HV / })).toBeVisible();
    await expect(
      block.getByText(`Đã xếp vào lớp ${openName} và sinh khoản học phí.`),
    ).toBeVisible();
    await expect(block.getByText(username)).toBeVisible();
    await expect(block.getByText("Mật khẩu tạm chỉ hiện lần này.")).toBeVisible();

    // [VI] Thông tin lấy từ lead, lead khóa ở "Đã đăng ký". / [EN] Data came from the lead; it is locked as enrolled.
    const student = await testDb().student.findFirstOrThrow({
      where: { user: { username } },
      include: { enrollments: true, waitlist: true },
    });
    expect(student.fullName).toBe(leadName);
    expect(student.email).toBe(`dang.ky.${suffix}@example.com`);
    expect(student.enrollments).toHaveLength(1);
    expect(student.waitlist.map((entry) => entry.classId)).toEqual([fullClassId]);

    await page.reload();
    await expect(page.getByText("Đã đăng ký", { exact: true }).first()).toBeVisible();
    const after = page.getByRole("region", { name: "Đăng ký học" });
    await expect(after.getByRole("link", { name: "Mở hồ sơ học viên" })).toBeVisible();
    await expect(after.getByRole("button", { name: "Đăng ký học" })).toHaveCount(0);

    await page.goto(`/quan-tri/lop-hoc/${fullClassId}`);
    const card = page.getByRole("region", { name: /^Danh sách chờ/ });
    await expect(card.getByText(leadName)).toBeVisible();
    await expect(card.getByText("Học viên", { exact: true })).toBeVisible();
  });
});
