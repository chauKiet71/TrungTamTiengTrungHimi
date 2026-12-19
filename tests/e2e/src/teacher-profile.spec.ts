/**
 * [VI] E2E hồ sơ GV (3C, G2-02): Chủ TT bấm "Thêm giáo viên" (form chọn sẵn vai trò GV, xong có nút "Hoàn thiện hồ sơ
 *      GV"), tạo hồ sơ cho tài khoản GV cũ, rồi đặt lương (hộp đặt lương đọc số tiền ngay). Giáo vụ xem danh sách và
 *      hồ sơ nhưng không có cột/thẻ lương. GV tự xem hồ sơ của mình kèm mức lương.
 * [EN] Teacher profile E2E (3C, G2-02): the owner presses "Add teacher" (the form preselects the teacher role and then
 *      offers "Complete teacher profile"), creates a profile for a legacy teacher account, then sets pay (the dialog
 *      reads the amount back right away). Staff see the list and profile without any pay column or card. The teacher
 *      sees their own profile with the pay rate.
 * @req 3C, 7
 */
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  testUsername,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { openFromMenu, signInFully, submitAndSettle } from "./support/ui";

// [VI] Các bước nối tiếp nhau: Chủ TT tạo hồ sơ, rồi Giáo vụ và GV xem. / [EN] Steps build on each other.
test.describe.configure({ mode: "serial" });

test.describe("hồ sơ giáo viên / teacher profiles", () => {
  let owner: TwoFactorAccount;
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  // [VI] Mã hồ sơ GV cũ, để bấm đúng dòng (tên hiển thị trùng giữa lượt máy tính và điện thoại).
  // [EN] The legacy teacher's profile id, to click the right row (display names repeat across desktop and phone runs).
  let teacherId = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    owner = await createAdminAccount(project, "gv-owner", "OWNER");
    staff = await createAdminAccount(project, "gv-staff");
    // [VI] Tài khoản GV tạo kiểu cũ (chưa có hồ sơ). / [EN] A legacy teacher account (no profile yet).
    teacher = await createTestAccount({
      project,
      name: "gv-teacher",
      role: "TEACHER",
      onboarded: true,
    });
  });

  test("Chủ TT thêm GV, tạo hồ sơ cho tài khoản cũ và đặt lương", async ({ page }) => {
    await signInFully(page, owner);
    await page.goto("/");
    await openFromMenu(page, "Giáo viên");
    await expect(page.getByRole("heading", { level: 1, name: "Giáo viên" })).toBeVisible();

    // [VI] "Thêm giáo viên" mở form đã chọn sẵn GV. / [EN] "Add teacher" opens the form with the role preselected.
    await page.getByRole("link", { name: "Thêm giáo viên" }).click();
    await expect(page.getByRole("radio", { name: /^Giáo viên/ })).toBeChecked();
    const fullName = `Cô Thử ${String(randomInt(1000, 9999))}`;
    await page.getByLabel("Họ tên", { exact: true }).fill(fullName);
    await page
      .getByLabel("Tên đăng nhập", { exact: true })
      .fill(testUsername(test.info().project.name, "gv-new"));
    await submitAndSettle(page, () => page.getByRole("button", { name: "Tạo tài khoản" }).click());
    const created = page.getByRole("region", { name: `Đã tạo tài khoản cho ${fullName}` });
    await created.getByRole("link", { name: "Hoàn thiện hồ sơ GV" }).click();
    await expect(page.getByRole("heading", { level: 1, name: fullName })).toBeVisible();

    // [VI] Tài khoản GV cũ hiện trong khối "chưa có hồ sơ"; bấm tạo là vào hồ sơ.
    // [EN] The legacy account sits in the "no profile yet" block; creating one opens the profile.
    await page.goto("/quan-tri/giao-vien");
    await submitAndSettle(page, () =>
      page.getByRole("button", { name: `Tạo hồ sơ cho ${teacher.displayName}` }).click(),
    );
    await expect(page.getByRole("heading", { level: 1, name: teacher.displayName })).toBeVisible();

    // [VI] Đặt lương: hộp đọc ngay "180.000 đ/buổi" trước khi lưu. / [EN] The dialog reads the amount back before saving.
    const pay = page.getByRole("region", { name: "Mức lương" });
    await pay.getByRole("button", { name: "Đặt mức lương" }).click();
    const dialog = page.getByRole("dialog", { name: "Đặt mức lương" });
    await dialog.getByRole("radio", { name: "Theo buổi" }).check();
    await dialog.getByRole("textbox", { name: /^Số tiền mỗi buổi/ }).fill("180000");
    await expect(dialog.getByText("= 180.000 đ/buổi")).toBeVisible();
    await dialog.getByRole("button", { name: "Lưu mức lương" }).click();
    // [VI] Hộp nằm trong vùng "Mức lương": chờ hộp đóng (đã lưu) rồi mới đọc vùng.
    // [EN] The dialog sits inside the region: wait for it to close (saved) before reading the region.
    await expect(dialog).toBeHidden();
    await expect(pay).toContainText("180.000 đ");
    teacherId = new URL(page.url()).pathname.split("/").pop() ?? "";
    const audit = await testDb().auditLog.findMany({
      where: { action: "teacher.payRateSet", resourceId: teacherId, actorId: owner.userId },
    });
    expect(audit).toHaveLength(1);
  });

  test("Giáo vụ xem danh sách và hồ sơ GV nhưng không thấy lương", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/giao-vien");
    await expect(page.getByRole("heading", { level: 1, name: "Giáo viên" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Lương" })).toHaveCount(0);
    await expect(page.getByText("180.000 đ")).toHaveCount(0);

    const search = page.getByRole("searchbox");
    await search.fill(teacher.displayName);
    await search.press("Enter");
    await page.locator(`a[href="/quan-tri/giao-vien/${teacherId}"]`).click();
    await expect(page.getByRole("heading", { level: 1, name: teacher.displayName })).toBeVisible();
    await expect(page.getByRole("region", { name: "Thông tin" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Mức lương" })).toHaveCount(0);
    await expect(page.getByText("180.000 đ")).toHaveCount(0);
  });

  test("GV xem hồ sơ của mình kèm mức lương", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto("/tai-khoan");
    await page.getByRole("link", { name: "Xem hồ sơ đầy đủ" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Hồ sơ giáo viên" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Mức lương" })).toContainText("180.000 đ");
    // [VI] GV không vào được danh sách GV. / [EN] Teachers cannot open the teacher list.
    await page.goto("/quan-tri/giao-vien");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
