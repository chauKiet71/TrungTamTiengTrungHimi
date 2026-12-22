/**
 * [VI] E2E gửi thông báo (3K, G6-05): Giáo vụ mở trang từ "Thông báo", bấm gửi khi trống thì thấy lỗi từng ô; mở từ
 *      trang lớp thì lớp đã chọn sẵn, gửi có hỏi lại và báo số người nhận; tìm một HV theo tên rồi gửi riêng; HV thấy
 *      cả hai, đọc xong thì lịch sử hiện số người đã đọc; HV mở trang gửi thì gặp "Không tìm thấy trang". Không gửi
 *      toàn trung tâm ở đây vì sẽ tới cả tài khoản khác trên máy.
 * [EN] Broadcast E2E (3K, G6-05): staff open the page from "Notifications", an empty submit flags each field; from the
 *      class page the class is preselected, sending asks first and reports the recipient count; staff find a student by
 *      name and notify just them; the student sees both, and reading shows up in the history; the student gets "page
 *      not found" on the send page. No centre-wide send here, since it would reach other local accounts.
 * @req 3K, 7, 10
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

// [VI] Các bước nối tiếp trên cùng một lớp. / [EN] Steps build on the same class.
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;

test.describe("gửi thông báo / broadcasts", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let student: TestAccount;
  let classId = "";
  const suffix = String(randomInt(1000, 9999));
  const className = `Lớp báo tin ${suffix}`;
  const classTitle = `Đổi phòng học ${suffix}`;
  const personTitle = `Mời gặp giáo vụ ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const db = testDb();
    staff = await createAdminAccount(project, `gtgvu${suffix}`, "STAFF");
    teacher = await createTestAccount({
      project,
      name: `gtgv${suffix}`,
      role: "TEACHER",
      onboarded: true,
    });
    student = await createTestAccount({
      project,
      name: `gthv${suffix}`,
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const today = new Date(new Date().toISOString().slice(0, 10));
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Báo Tin ${suffix}` },
      })
    ).id;
    const studentId = (
      await db.student.create({
        data: {
          userId: student.userId,
          code: `GT${tag}${suffix}`,
          fullName: `Học viên báo tin ${suffix}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      })
    ).id;
    const courseId = (
      await db.course.create({
        data: {
          code: `GT-${tag}${suffix}`,
          name: `Khóa báo tin ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "ONLINE",
          startsOn: today,
          endsOn: new Date(today.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 1,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          openedOn: today,
          createdById: staff.userId,
        },
      })
    ).id;
    await db.classTeacher.create({
      data: { classId, teacherId, assignedAt: today, assignedById: staff.userId },
    });
    await db.enrollment.create({ data: { classId, studentId, joinedOn: today } });
  });

  test("Giáo vụ gửi cho lớp và cho một người, có hỏi lại", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/thong-bao");
    await page.getByRole("link", { name: "Gửi thông báo" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Gửi thông báo" })).toBeVisible();

    // [VI] Bấm gửi khi trống: lỗi từng ô, chưa hỏi lại. / [EN] Empty submit: field errors, no confirmation yet.
    const send = page.getByRole("button", { name: "Gửi thông báo" });
    await send.click();
    await expect(page.getByText("Nhập tiêu đề.")).toBeVisible();
    await expect(page.getByText("Nhập nội dung.")).toBeVisible();
    await expect(page.getByLabel("Tiêu đề")).toBeFocused();
    await expect(page.getByRole("dialog")).toBeHidden();

    // [VI] Từ trang lớp: lớp đã chọn sẵn. / [EN] From the class page: the class is preselected.
    await page.goto(`/quan-tri/lop-hoc/${classId}`);
    await page.getByRole("link", { name: "Gửi thông báo" }).click();
    await expect(page.getByLabel("Lớp", { exact: true })).toHaveValue(classId);
    await expect(page.getByText("Sẽ gửi cho 2 người.")).toBeVisible();
    await page.getByLabel("Tiêu đề").fill(classTitle);
    await page.getByLabel("Nội dung").fill("Tối nay học ở phòng 302.");
    await send.click();
    const dialog = page.getByRole("dialog", { name: `Gửi cho 2 người ở ${className}?` });
    await expect(dialog).toContainText(classTitle);
    await dialog.getByRole("button", { name: "Gửi ngay" }).click();
    await expect(page.getByText("Đã gửi cho 2 người.")).toBeVisible();
    // [VI] Form trống lại cho lần sau. / [EN] The form clears for the next notice.
    await expect(page.getByLabel("Tiêu đề")).toHaveValue("");
    const sentRow = page.getByTestId("sent-broadcast").filter({ hasText: classTitle });
    await expect(sentRow).toContainText(className);
    await expect(sentRow).toContainText("0/2 người đã đọc");

    await page.getByText("Một người", { exact: true }).click();
    await page.getByLabel("Người nhận").fill(student.username);
    await page
      .getByRole("list", { name: "Người tìm thấy" })
      .getByRole("button", { name: new RegExp(student.username) })
      .click();
    await expect(page.getByRole("button", { name: "Đổi người" })).toBeVisible();
    await page.getByLabel("Tiêu đề").fill(personTitle);
    await page.getByLabel("Nội dung").fill("Ghé văn phòng trước giờ học nhé.");
    await send.click();
    await page
      .getByRole("dialog", { name: `Gửi cho ${student.displayName}?` })
      .getByRole("button", { name: "Gửi ngay" })
      .click();
    await expect(page.getByText("Đã gửi cho 1 người.")).toBeVisible();
    await expect(page.getByTestId("sent-broadcast").filter({ hasText: personTitle })).toContainText(
      "Chưa đọc",
    );
  });

  test("HV nhận cả hai, không mở được trang gửi", async ({ page }) => {
    await signInFully(page, student);
    await page.goto("/thong-bao");
    const rows = page.getByTestId("notification-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: classTitle })).toContainText("Tối nay học ở phòng 302.");
    await expect(page.getByRole("link", { name: "Gửi thông báo" })).toHaveCount(0);
    await page.getByRole("button", { name: "Đánh dấu đã đọc tất cả" }).click();
    await expect(page.getByText("Đã đánh dấu đọc tất cả thông báo.")).toBeVisible();

    await page.goto("/quan-tri/thong-bao");
    await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  });

  test("Giáo vụ thấy số người đã đọc", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/thong-bao");
    const rows = page.getByTestId("sent-broadcast");
    await expect(rows.filter({ hasText: classTitle })).toContainText("1/2 người đã đọc");
    await expect(rows.filter({ hasText: personTitle })).toContainText("Đã đọc");
    // [VI] Trang không tràn ngang trên điện thoại. / [EN] No horizontal overflow on phones.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
