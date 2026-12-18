/**
 * [VI] E2E xác thực hai lớp (3A, G1-09): Giáo vụ mới phải qua 3 bước, bước 3 bật 2FA bằng khóa nhập tay (test tính mã
 *      6 số từ khóa như ứng dụng xác thực thật); mã sai bị báo; 10 mã dự phòng phải đánh dấu "đã lưu" mới vào được;
 *      từ đó mỗi lần đăng nhập cần mã; mã đã dùng bị từ chối; mã dự phòng dùng được đúng một lần.
 * [EN] Two-factor E2E (3A, G1-09): a new staff member goes through 3 steps; step 3 turns on 2FA with the manually typed
 *      key (the test computes 6-digit codes from it like a real authenticator); a wrong code is reported; the 10
 *      recovery codes must be ticked "saved" before entering; from then on every sign-in needs a code; a used code is
 *      refused; a recovery code works exactly once.
 * @req 3A, 13
 */
import { expect, test, type Page } from "@playwright/test";
import { createTestAccount, testPassword, type TestAccount } from "./support/accounts";
import { TotpDevice } from "./support/totp";
import {
  alertIn,
  enterAppCode,
  expectHome,
  signOutFromMePage,
  submitAndSettle,
  submitSignIn,
} from "./support/ui";

/**
 * [VI] Làm bước đổi mật khẩu và đồng ý điều khoản của tài khoản quản trị mới. / [EN] Does a new admin's password and terms steps.
 */
async function passPasswordAndTerms(page: Page, account: TestAccount): Promise<string> {
  const newPassword = testPassword();
  await page.getByLabel("Mật khẩu tạm", { exact: true }).fill(account.password);
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill(newPassword);
  await page.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill(newPassword);
  await submitAndSettle(page, () => page.getByRole("button", { name: "Lưu mật khẩu mới" }).click());
  await page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ }).check();
  await submitAndSettle(page, () =>
    page.getByRole("button", { name: "Đồng ý và tiếp tục" }).click(),
  );
  return newPassword;
}

test.describe("xác thực hai lớp / two-factor sign-in", () => {
  let staff: TestAccount;

  test.beforeAll(async () => {
    staff = await createTestAccount({
      project: test.info().project.name,
      name: "twofa",
      role: "STAFF",
    });
  });

  test("bật 2FA ở lần đầu, rồi đăng nhập bằng mã, chặn mã cũ, mã dự phòng dùng một lần", async ({
    page,
  }) => {
    // [VI] Có thể phải chờ sang chu kỳ 30 giây mới để có mã chưa dùng. / [EN] May wait for a fresh 30-second period.
    test.setTimeout(300_000);

    await submitSignIn(page, staff.username, staff.password);
    await expect(page).toHaveURL(/\/bat-dau/);
    const steps = page.getByRole("list", { name: "Các bước thiết lập" });
    await expect(steps.getByRole("listitem")).toHaveCount(3);
    staff = { ...staff, password: await passPasswordAndTerms(page, staff) };

    // [VI] Bước 3: mã QR và khóa nhập tay. / [EN] Step 3: QR code and the manual key.
    await expect(page.getByRole("heading", { name: "Bật xác thực hai lớp" })).toBeVisible();
    await expect(steps.locator('[aria-current="step"]')).toContainText("Bật xác thực hai lớp");
    await expect(page.getByRole("img", { name: /Mã QR thêm tài khoản/ })).toBeVisible();
    await page.getByText("Không quét được? Nhập khóa bằng tay").click();
    const grouped = await page
      .locator("details")
      .getByText(/^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/)
      .innerText();
    const device = new TotpDevice(grouped.replace(/\s/g, ""));

    const codeField = page.getByLabel("Mã 6 số");
    await submitAndSettle(page, () => codeField.fill(device.wrongCode()));
    await expect(alertIn(page)).toContainText("Mã không đúng.");
    await expect(codeField).toHaveValue("");

    await submitAndSettle(page, async () => codeField.fill(await device.nextCode()));
    const codes = page.getByRole("list", { name: "Mã dự phòng" }).getByRole("listitem");
    await expect(codes).toHaveCount(10);
    const recoveryCode = (await codes.first().innerText()).trim();
    const enter = page.getByRole("button", { name: "Vào ứng dụng" });
    await expect(enter).toBeDisabled();
    await page.getByRole("checkbox", { name: /Tôi đã lưu các mã này/ }).check();
    await enter.click();
    await expectHome(page, staff);

    // [VI] Lần sau: mật khẩu rồi mã 6 số. / [EN] Next time: password, then the 6-digit code.
    await signOutFromMePage(page);
    await submitSignIn(page, staff.username, staff.password);
    const usedCode = await device.nextCode();
    await enterAppCode(page, usedCode);
    await expectHome(page, staff);

    // [VI] Mã đã dùng bị từ chối; mã dự phòng vào được. / [EN] A used code is refused; a recovery code gets in.
    await signOutFromMePage(page);
    await submitSignIn(page, staff.username, staff.password);
    await enterAppCode(page, usedCode);
    await expect(alertIn(page)).toContainText("Mã không đúng.");
    await page.getByRole("button", { name: "Không có điện thoại? Dùng mã dự phòng" }).click();
    await page.getByLabel("Mã dự phòng").fill(recoveryCode);
    await submitAndSettle(page, () => page.getByRole("button", { name: "Xác nhận" }).click());
    await expectHome(page, staff);

    // [VI] Mã dự phòng chỉ dùng một lần. / [EN] A recovery code works only once.
    await signOutFromMePage(page);
    await submitSignIn(page, staff.username, staff.password);
    await page.getByRole("button", { name: "Không có điện thoại? Dùng mã dự phòng" }).click();
    await page.getByLabel("Mã dự phòng").fill(recoveryCode);
    await submitAndSettle(page, () => page.getByRole("button", { name: "Xác nhận" }).click());
    await expect(alertIn(page)).toContainText("Mã dự phòng không đúng hoặc đã dùng rồi.");

    await page.getByRole("button", { name: "Dùng mã từ ứng dụng" }).click();
    await enterAppCode(page, await device.nextCode());
    await expectHome(page, staff);
  });
});
