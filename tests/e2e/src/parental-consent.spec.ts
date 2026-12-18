/**
 * [VI] E2E đồng ý của phụ huynh (3A, G1-10, G1-11): Giáo vụ tạo tài khoản HV 15 tuổi qua form; HV chưa đăng nhập được;
 *      Giáo vụ ghi nhận đồng ý bằng mã SMS (đọc mã từ hộp thư SMS giả lập, mã sai bị báo) hoặc bằng phiếu giấy scan
 *      (file mở lại được qua link tạm); xong thì tài khoản mở ngay và HV đăng nhập được.
 * [EN] Parental consent E2E (3A, G1-10, G1-11): staff create a 15-year-old student account through the form; the student
 *      cannot sign in yet; staff record consent with an SMS code (read from the fake SMS inbox, a wrong code is reported)
 *      or a scanned paper form (the file opens again through a temporary link); the account opens at once and the
 *      student can sign in.
 * @req 3A, 13
 */
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createAdminAccount, type TwoFactorAccount } from "./support/accounts";
import {
  alertIn,
  createMinorViaForm,
  signInFully,
  submitAndSettle,
  submitSignIn,
  type CreatedMinor,
} from "./support/ui";

const CONSENT_PAGE = "/quan-tri/dong-y-phu-huynh";

/**
 * [VI] Thẻ của một HV trong hàng chờ. / [EN] One student's card in the queue.
 */
function consentCard(page: Page, minor: CreatedMinor): Locator {
  return page.getByRole("article", { name: minor.fullName });
}

/**
 * [VI] HV thử đăng nhập trong một trình duyệt riêng (phiên riêng). / [EN] The student signs in from a separate browser session.
 */
async function studentSignIn(browser: Browser, minor: CreatedMinor): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await submitSignIn(page, minor.username, minor.temporaryPassword);
  return page;
}

/**
 * [VI] Kiểm lời báo thành công và tài khoản đã mở. / [EN] Checks the success banner and that the account is open.
 */
async function expectRecorded(page: Page): Promise<void> {
  await expect(page).toHaveURL(/xong=HV\d+&kich-hoat=1/);
  const banner = page.getByRole("main").getByRole("status");
  await expect(banner).toContainText("Đã ghi nhận đồng ý cho HV");
  await expect(banner).toContainText("Tài khoản đã mở, HV đăng nhập được ngay.");
}

test.describe("đồng ý của phụ huynh / parental consent", () => {
  let staff: TwoFactorAccount;

  test.beforeAll(async () => {
    staff = await createAdminAccount(test.info().project.name, "consent");
  });

  test("bằng mã SMS: HV bị chặn trước, mã sai bị báo, mã đúng thì HV vào được", async ({
    page,
    browser,
  }) => {
    await signInFully(page, staff);
    const minor = await createMinorViaForm(page, test.info().project.name, "sms");

    const before = await studentSignIn(browser, minor);
    await expect(alertIn(before)).toContainText("Tài khoản chưa được kích hoạt.");

    await page.getByRole("link", { name: "Ghi nhận đồng ý ngay" }).click();
    await expect(page).toHaveURL(new RegExp(CONSENT_PAGE));
    const card = consentCard(page, minor);
    await expect(card).toContainText("Chờ đồng ý, chưa đăng nhập được");
    await expect(card).toContainText(minor.guardianName);

    await card.getByRole("button", { name: "Mã SMS" }).click();
    await submitAndSettle(page, () => card.getByRole("button", { name: /^Gửi mã tới/ }).click());
    await expect(card).toContainText("Đã gửi mã tới");

    // [VI] Phụ huynh "đọc" mã: lấy từ hộp thư SMS giả lập. / [EN] The guardian "reads" the code: taken from the fake inbox.
    const inbox = await page.context().newPage();
    await inbox.goto("/dev/sms");
    const text = await inbox
      .getByRole("listitem")
      .filter({ hasText: minor.guardianPhone })
      .first()
      .innerText();
    await inbox.close();
    const code = /Ma (\d{6}):/.exec(text)?.[1];
    expect(code, "SMS phải có mã 6 số / the SMS must carry a 6-digit code").toBeDefined();
    const sent = code ?? "";
    const wrong = `${String((Number(sent[0]) + 1) % 10)}${sent.slice(1)}`;

    const codeField = card.getByLabel("Mã phụ huynh đọc");
    await submitAndSettle(page, () => codeField.fill(wrong));
    await expect(card.getByRole("alert")).toContainText("Mã không đúng.");

    await submitAndSettle(page, () => codeField.fill(sent));
    await expectRecorded(page);
    await expect(consentCard(page, minor)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Ghi nhận gần đây" })).toContainText(
      minor.fullName,
    );

    const after = await studentSignIn(browser, minor);
    await expect(after).toHaveURL(/\/bat-dau/);
    await after.context().close();
    await before.context().close();
  });

  test("bằng phiếu giấy: tải scan, tài khoản mở, phiếu xem lại được qua link tạm", async ({
    page,
    browser,
  }) => {
    await signInFully(page, staff);
    const minor = await createMinorViaForm(page, test.info().project.name, "paper");

    await page.goto(CONSENT_PAGE);
    const card = consentCard(page, minor);
    await expect(card.getByRole("button", { name: "Phiếu giấy" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await card.getByLabel("Scan hoặc ảnh chụp phiếu đã ký").setInputFiles({
      name: "phieu-dong-y.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7\n% phieu dong y thu nghiem\n"),
    });
    await expect(card).toContainText("phieu-dong-y.pdf");
    await submitAndSettle(page, () =>
      card.getByRole("button", { name: "Lưu phiếu và ghi nhận đồng ý" }).click(),
    );
    await expectRecorded(page);

    // [VI] Link "Xem phiếu" chuyển tới link tạm của kho file, mở ra đúng file PDF.
    // [EN] The "View form" link redirects to the store's temporary link, which serves the same PDF.
    const view = page.getByRole("link", { name: `Xem phiếu của ${minor.fullName}` });
    const href = await view.getAttribute("href");
    expect(href).toMatch(/^\/quan-tri\/dong-y-phu-huynh\/phieu\//);
    const redirect = await page.request.get(href ?? "", { maxRedirects: 0 });
    expect(redirect.status()).toBe(302);
    const file = await page.request.get(redirect.headers().location ?? "");
    expect(file.ok()).toBe(true);
    expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");

    const student = await studentSignIn(browser, minor);
    await expect(student).toHaveURL(/\/bat-dau/);
    await student.context().close();
  });
});
