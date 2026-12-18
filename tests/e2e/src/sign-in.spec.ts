/**
 * [VI] E2E đăng nhập (3A): chưa đăng nhập thì bị đưa về trang đăng nhập và quay lại đúng trang sau khi vào; sai mật
 *      khẩu giữ tên, xóa mật khẩu và báo lỗi chung (không lộ tên có tồn tại không); đăng xuất thì phiên hết hẳn.
 * [EN] Sign-in E2E (3A): signed-out visitors go to the sign-in page and come back to the page they wanted; a wrong
 *      password keeps the username, clears the password and shows a generic error (never revealing whether the name
 *      exists); signing out really ends the session.
 * @req 3A, 13
 */
import { expect, test } from "@playwright/test";
import { createTestAccount, testPassword, type TestAccount } from "./support/accounts";
import { alertIn, expectHome, signOutFromMePage, submitSignIn } from "./support/ui";

test.describe("đăng nhập / sign-in", () => {
  let teacher: TestAccount;

  test.beforeAll(async () => {
    teacher = await createTestAccount({
      project: test.info().project.name,
      name: "signin",
      role: "TEACHER",
      onboarded: true,
    });
  });

  test("chưa đăng nhập thì về trang đăng nhập, vào xong quay lại đúng trang", async ({ page }) => {
    await page.goto("/tai-khoan");
    await expect(page).toHaveURL(/\/dang-nhap\?tiep=(%2F|\/)tai-khoan/);
    await expect(page.getByRole("heading", { name: "Đăng nhập", level: 1 })).toBeVisible();

    await submitSignIn(page, teacher.username, teacher.password);
    await expect(page).toHaveURL(/\/tai-khoan$/);
    await expect(page.getByRole("main")).toContainText(teacher.username);
  });

  test("sai mật khẩu: báo lỗi chung, giữ tên, xóa mật khẩu; đúng thì vào trang chủ", async ({
    page,
  }) => {
    await page.goto("/dang-nhap");
    await submitSignIn(page, teacher.username, testPassword());

    await expect(alertIn(page)).toContainText("Tên đăng nhập hoặc mật khẩu không đúng.");
    await expect(page.getByLabel("Tên đăng nhập")).toHaveValue(teacher.username);
    const password = page.getByLabel("Mật khẩu", { exact: true });
    await expect(password).toHaveValue("");
    await expect(password).toBeFocused();

    // [VI] Tên không tồn tại nhận đúng câu báo lỗi như sai mật khẩu. / [EN] An unknown name gets the same message.
    await submitSignIn(page, `${teacher.username}x`, teacher.password);
    await expect(alertIn(page)).toContainText("Tên đăng nhập hoặc mật khẩu không đúng.");

    await submitSignIn(page, teacher.username, teacher.password);
    await expectHome(page, teacher);
  });

  test("đăng xuất thì phiên hết, vào lại trang trong app phải đăng nhập", async ({ page }) => {
    await submitSignIn(page, teacher.username, teacher.password);
    await expectHome(page, teacher);

    await signOutFromMePage(page);
    await expect(page.getByRole("main").getByRole("status")).toContainText(/đăng xuất/i);

    await page.goto("/");
    await expect(page).toHaveURL(/\/dang-nhap/);
  });
});
