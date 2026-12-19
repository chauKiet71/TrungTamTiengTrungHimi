/**
 * [VI] Các thao tác trên giao diện dùng chung giữa các test: đăng nhập (kèm mã 2FA nếu có), đăng xuất, tạo HV dưới 18
 *      tuổi qua form của Giáo vụ. Tìm phần tử theo nhãn và vai trò (như trình đọc màn hình), không theo class CSS.
 * [EN] UI steps shared by the tests: sign in (plus a 2FA code when needed), sign out, create an under-18 student through
 *      the staff form. Elements are found by label and role (like a screen reader), never by CSS class.
 * @req 13
 * @see implementation-plan G1-14
 */
import { expect, type Locator, type Page } from "@playwright/test";
import { randomInt } from "node:crypto";
import { birthDateForAge, testUsername, type TestAccount, type TwoFactorAccount } from "./accounts";

/**
 * [VI] Hộp báo lỗi/lời nhắn trong phần nội dung chính (bỏ qua ô thông báo chuyển trang của Next, cũng là role=alert).
 * [EN] The alert box inside the main content (skips Next's route announcer, which is also role=alert).
 * @req 13
 */
export function alertIn(page: Page): Locator {
  return page.getByRole("main").getByRole("alert");
}

/**
 * [VI] Làm một thao tác gửi form (bấm nút, hoặc gõ đủ mã để form tự gửi) rồi chờ máy chủ trả lời server action. Không
 *      chờ thì thao tác kế tiếp có thể chen vào lúc form đang gửi, và React xóa ô vừa gõ khi action trả về.
 * [EN] Runs a form-submitting step (a click, or typing a full code that auto-submits) and waits for the server action's
 *      response. Without waiting, the next step can land mid-submit and React clears the field when the action returns.
 * @req 13
 */
export async function submitAndSettle(page: Page, act: () => Promise<void>): Promise<void> {
  const settled = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && !response.request().isNavigationRequest(),
  );
  await act();
  await settled;
}

/**
 * [VI] Điền form đăng nhập và bấm "Đăng nhập" (không chờ kết quả). / [EN] Fills the sign-in form and submits (no waiting).
 * @req 13
 */
export async function submitSignIn(page: Page, username: string, password: string): Promise<void> {
  if (!page.url().includes("/dang-nhap")) await page.goto("/dang-nhap");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await submitAndSettle(page, () =>
    page.getByRole("button", { name: "Đăng nhập", exact: true }).click(),
  );
}

/**
 * [VI] Chờ tới trang chủ trong app (lời chào có tên người dùng). / [EN] Waits for the in-app home (greeting with the name).
 * @req 13
 */
export async function expectHome(page: Page, account: TestAccount): Promise<void> {
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(account.displayName);
}

/**
 * [VI] Nhập mã 6 số ở bước "Nhập mã xác thực"; gõ đủ 6 số là form tự gửi. / [EN] Types the 6-digit code; six digits submit on their own.
 * @req 13
 */
export async function enterAppCode(page: Page, code: string): Promise<void> {
  await expect(page.getByRole("heading", { name: "Nhập mã xác thực" })).toBeVisible();
  await submitAndSettle(page, () => page.getByLabel("Mã 6 số").fill(code));
}

/**
 * [VI] Đăng nhập trọn vẹn: mật khẩu, rồi mã 2FA nếu tài khoản có bật, tới trang chủ.
 * [EN] Full sign-in: password, then the 2FA code when the account has it, ending on the home page.
 * @req 13
 */
export async function signInFully(
  page: Page,
  account: TestAccount | TwoFactorAccount,
): Promise<void> {
  await submitSignIn(page, account.username, account.password);
  if ("device" in account) await enterAppCode(page, await account.device.nextCode());
  await expectHome(page, account);
}

/**
 * [VI] Đăng xuất từ trang "Tôi" và kiểm lời nhắn "đã đăng xuất". / [EN] Signs out from the "Me" page and checks the notice.
 * @req 13
 */
export async function signOutFromMePage(page: Page): Promise<void> {
  await page.goto("/tai-khoan");
  await page.getByRole("main").getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/dang-nhap\?ly-do=da-dang-xuat/);
}

/**
 * [VI] Bấm một mục menu chính. Trên điện thoại mục có thể nằm trong nút "Thêm" ở thanh dưới (tối đa 5 nút), khi đó
 *      mở "Thêm" trước.
 * [EN] Clicks a main menu item. On phones the item may sit under the bottom bar's "More" button (5 buttons at most);
 *      then "More" is opened first.
 * @req 13
 */
export async function openFromMenu(page: Page, label: string): Promise<void> {
  // [VI] Thanh bên (máy tính) và thanh dưới (điện thoại) cùng tên "Menu chính"; chỉ một cái hiện.
  // [EN] The sidebar (desktop) and bottom bar (phone) share the name "Menu chính"; only one is visible.
  const menu = page.getByRole("navigation", { name: "Menu chính" });
  await expect(menu.filter({ visible: true })).toHaveCount(1);
  const link = menu.getByRole("link", { name: label, exact: true }).filter({ visible: true });
  if ((await link.count()) === 0) {
    await menu.getByRole("button", { name: "Thêm", exact: true }).filter({ visible: true }).click();
    await page.getByRole("dialog", { name: "Thêm" }).getByRole("link", { name: label }).click();
    return;
  }
  await link.first().click();
}

/** [VI] HV dưới 18 tuổi vừa tạo qua form. / [EN] An under-18 student just created through the form. */
export interface CreatedMinor {
  username: string;
  fullName: string;
  temporaryPassword: string;
  guardianName: string;
  guardianPhone: string;
}

/**
 * [VI] Giáo vụ (đã đăng nhập) tạo tài khoản HV 15 tuổi có một phụ huynh, qua form "Tạo tài khoản".
 * [EN] A signed-in staff member creates a 15-year-old student account with one guardian through the form.
 * @req 13
 */
export async function createMinorViaForm(
  page: Page,
  project: string,
  name: string,
): Promise<CreatedMinor> {
  const username = testUsername(project, name);
  const fullName = `Bé Thử ${name} ${String(randomInt(1000, 9999))}`;
  const guardianName = `Phụ huynh ${name}`;
  const guardianPhone = `09${String(randomInt(0, 100_000_000)).padStart(8, "0")}`;

  await page.goto("/quan-tri/tai-khoan/tao-moi");
  await page.getByRole("radio", { name: /^Học viên/ }).check();
  await page.getByLabel("Họ tên", { exact: true }).fill(fullName);
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page.getByLabel("Ngày sinh", { exact: true }).fill(birthDateForAge(15));
  await page.getByLabel("Họ tên phụ huynh", { exact: true }).fill(guardianName);
  await page.getByLabel("Quan hệ", { exact: true }).selectOption("Mẹ");
  await page.getByLabel("Số điện thoại", { exact: true }).fill(guardianPhone);
  await submitAndSettle(page, () => page.getByRole("button", { name: "Tạo tài khoản" }).click());

  const result = page.getByRole("region", { name: `Đã tạo tài khoản cho ${fullName}` });
  await expect(result).toBeVisible();
  await expect(result.getByText("tài khoản đang chờ phụ huynh đồng ý")).toBeVisible();
  const temporaryPassword = (
    await result.getByRole("definition").filter({ hasNotText: username }).first().innerText()
  ).trim();
  return { username, fullName, temporaryPassword, guardianName, guardianPhone };
}
