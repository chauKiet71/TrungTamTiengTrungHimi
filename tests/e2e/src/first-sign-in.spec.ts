/**
 * [VI] E2E lần đăng nhập đầu và đổi mật khẩu (3A): tài khoản mới bị giữ ở trang "Bắt đầu" cho tới khi đặt mật khẩu
 *      riêng và đồng ý điều khoản; nhập sai mật khẩu tạm bị báo lỗi; danh sách kiểm tra mật khẩu báo chưa đạt khi quá
 *      ngắn; sau khi đổi, mật khẩu cũ hết dùng được và lần sau vào thẳng trang chủ.
 * [EN] First sign-in and password change E2E (3A): a new account is held on the "Get started" page until it sets its own
 *      password and accepts the terms; a wrong temporary password is reported; the password checklist flags a too-short
 *      password; afterwards the old password stops working and later sign-ins go straight home.
 * @req 3A, 13
 */
import { expect, test } from "@playwright/test";
import { TERMS } from "@ttt/domain/accounts";
import { createTestAccount, testPassword, type TestAccount } from "./support/accounts";
import {
  alertIn,
  expectHome,
  signOutFromMePage,
  submitAndSettle,
  submitSignIn,
} from "./support/ui";

test.describe("lần đăng nhập đầu / first sign-in", () => {
  let student: TestAccount;

  test.beforeAll(async () => {
    student = await createTestAccount({
      project: test.info().project.name,
      name: "first",
      role: "STUDENT",
    });
  });

  test("đặt mật khẩu mới, đồng ý điều khoản, rồi mật khẩu cũ hết dùng được", async ({ page }) => {
    await submitSignIn(page, student.username, student.password);
    await expect(page).toHaveURL(/\/bat-dau/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(student.displayName);
    const steps = page.getByRole("list", { name: "Các bước thiết lập" });
    await expect(steps.getByRole("listitem")).toHaveCount(2);
    await expect(steps.locator('[aria-current="step"]')).toContainText("Đặt mật khẩu mới");

    // [VI] Trang trong app vẫn đưa về "Bắt đầu" khi chưa xong. / [EN] In-app pages still send back to "Get started".
    await page.goto("/tai-khoan");
    await expect(page).toHaveURL(/\/bat-dau/);

    const newPassword = testPassword();
    const current = page.getByLabel("Mật khẩu tạm", { exact: true });
    const fresh = page.getByLabel("Mật khẩu mới", { exact: true });
    const confirm = page.getByLabel("Nhập lại mật khẩu mới", { exact: true });
    const save = page.getByRole("button", { name: "Lưu mật khẩu mới" });

    // [VI] Danh sách kiểm tra báo "chưa đạt" ngay khi gõ. / [EN] The checklist reports "not met" while typing.
    await fresh.fill("ngắn");
    await expect(page.getByRole("list", { name: "Yêu cầu cho mật khẩu mới" })).toContainText(
      "chưa đạt",
    );

    await current.fill(testPassword());
    await fresh.fill(newPassword);
    await confirm.fill(newPassword);
    await submitAndSettle(page, () => save.click());
    await expect(alertIn(page)).toContainText("Mật khẩu tạm không đúng.");
    await expect(current).toHaveValue("");
    await expect(current).toBeFocused();

    await current.fill(student.password);
    await submitAndSettle(page, () => save.click());

    await expect(page.getByRole("heading", { name: TERMS.title })).toBeVisible();
    await expect(steps.locator('[aria-current="step"]')).toContainText("Đồng ý điều khoản");
    const agree = page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ });
    await expect(agree).not.toBeChecked();
    await agree.check();
    await submitAndSettle(page, () =>
      page.getByRole("button", { name: "Đồng ý và bắt đầu" }).click(),
    );
    await expectHome(page, student);

    await signOutFromMePage(page);
    await submitSignIn(page, student.username, student.password);
    await expect(alertIn(page)).toContainText("Tên đăng nhập hoặc mật khẩu không đúng.");

    await submitSignIn(page, student.username, newPassword);
    await expectHome(page, student);
  });
});
