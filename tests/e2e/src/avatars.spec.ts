/**
 * [VI] E2E ảnh đại diện (6.1, G2-09, G5-04): HV gửi ảnh PNG thì thấy "đang được kiểm tra tự động", ảnh chưa vào trang
 *      Duyệt ảnh; HV khác mở thẳng link ảnh chờ gặp 404. Bộ quét gắn cờ (test ghi thẳng kết quả quét vào DB, vì e2e không
 *      chạy worker; đường quét thật có test tích hợp) thì HV thấy "cần Giáo vụ xem lại", Giáo vụ thấy ảnh kèm loại phát
 *      hiện và duyệt, ảnh thành ảnh đại diện và HV khác mở được (chuyển tới link tạm); HV gửi ảnh khác, bị gắn cờ, Giáo
 *      vụ từ chối kèm lý do, HV thấy lý do và ảnh cũ vẫn giữ.
 * [EN] Avatar E2E (6.1, G2-09, G5-04): a student submits a PNG and sees "being checked automatically", and it is not on
 *      the review page yet; another student opening the pending link directly gets a 404. When the scanner flags it (the
 *      test writes the scan result straight to the DB since e2e runs no worker; the real scan path has integration
 *      tests) the student sees "needs a staff look", staff see it with its finding kinds and approve it, it becomes the
 *      avatar and others can open it (redirect to a temporary link); the student submits another, it is flagged, staff
 *      reject it with a reason, the student sees the reason and the old photo stays.
 * @req 6.1, 6.3.6
 */
import { expect, test, type Page } from "@playwright/test";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully, submitAndSettle } from "./support/ui";

// [VI] Các bước nối tiếp nhau trên cùng một HV. / [EN] Steps build on the same student.
test.describe.configure({ mode: "serial" });

/** [VI] Ảnh PNG 1×1 hợp lệ. / [EN] A valid 1×1 PNG. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const REASON = "Không nhìn rõ mặt";

/** [VI] Chọn ảnh rồi gửi ở trang Tài khoản. / [EN] Picks a photo and submits it on the account page. */
async function sendPhoto(page: Page, name: string): Promise<void> {
  await page.goto("/tai-khoan");
  const card = page.locator("#anh-dai-dien");
  await card.getByLabel("Chọn ảnh mới").setInputFiles({
    name,
    mimeType: "image/png",
    buffer: PNG,
  });
  await submitAndSettle(page, () => card.getByRole("button", { name: "Gửi ảnh để duyệt" }).click());
}

/**
 * [VI] Giả kết quả bộ quét: thấy số điện thoại. / [EN] Fakes the scanner's outcome: a phone number was found.
 */
async function flagByScanner(photoId: string): Promise<void> {
  await testDb().profilePhoto.update({
    where: { id: photoId },
    data: { scanStatus: "HIT", scanFindings: ["phone"] },
  });
}

/**
 * [VI] Thẻ của đúng một ảnh trong hàng chờ (máy tính và điện thoại chạy song song, tên HV trùng nhau).
 * [EN] The queue card for one photo (desktop and phone run in parallel with the same student names).
 */
const cardOf = (page: Page, id: string) =>
  page.getByRole("listitem").filter({ has: page.locator(`img[src="/anh-dai-dien/${id}"]`) });

test.describe("ảnh đại diện / profile photos", () => {
  let staff: TwoFactorAccount;
  let learner: TestAccount;
  let other: TestAccount;
  let photoId = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    staff = await createAdminAccount(project, "ad-staff");
    learner = await createTestAccount({
      project,
      name: "ad-hv1",
      role: "STUDENT",
      onboarded: true,
    });
    other = await createTestAccount({ project, name: "ad-hv2", role: "STUDENT", onboarded: true });
  });

  test("HV gửi ảnh thì chờ kiểm tra; HV khác không mở được ảnh chờ", async ({ page, browser }) => {
    await signInFully(page, learner);
    await sendPhoto(page, "anh-the.png");
    await expect(
      page.getByText(/^Đã gửi ảnh\. Hệ thống kiểm tra tự động xong/).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/Ảnh mới đang được kiểm tra tự động/).filter({ visible: true }),
    ).toBeVisible();

    const stored = await testDb().profilePhoto.findFirstOrThrow({
      where: { userId: learner.userId },
    });
    expect(stored.status).toBe("PENDING");
    expect(stored.scanStatus).toBe("PENDING");
    expect(stored.contentType).toBe("image/png");
    photoId = stored.id;

    // [VI] Chủ ảnh mở được ảnh chờ duyệt của mình. / [EN] The owner can open their own pending photo.
    const own = await page.request.get(`/anh-dai-dien/${photoId}`, { maxRedirects: 0 });
    expect(own.status()).toBe(302);

    const otherContext = await browser.newContext();
    const otherPage = await otherContext.newPage();
    await signInFully(otherPage, other);
    const denied = await otherPage.request.get(`/anh-dai-dien/${photoId}`, { maxRedirects: 0 });
    expect(denied.status()).toBe(404);
    await otherContext.close();
  });

  test("bộ quét gắn cờ thì Giáo vụ thấy loại phát hiện và duyệt; sau đó HV khác mở được", async ({
    page,
    browser,
  }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/duyet-anh");
    await expect(page.getByRole("heading", { level: 1, name: "Duyệt ảnh đại diện" })).toBeVisible();
    // [VI] Đang quét thì chưa vào hàng duyệt. / [EN] Not in the queue while being scanned.
    await expect(cardOf(page, photoId)).toHaveCount(0);
    await flagByScanner(photoId);
    await page.reload();
    const card = cardOf(page, photoId);
    await expect(
      card.getByRole("img", { name: `Ảnh mới của ${learner.displayName}` }),
    ).toBeVisible();
    await expect(card.getByText("Bộ quét thấy thông tin liên lạc")).toBeVisible();
    await expect(
      card.getByRole("list", { name: "Bộ quét thấy" }).getByText("Số điện thoại"),
    ).toBeVisible();
    await submitAndSettle(page, () =>
      card.getByRole("button", { name: `Duyệt ảnh của ${learner.displayName}` }).click(),
    );
    await expect(page.getByText("Đã duyệt ảnh.").filter({ visible: true })).toBeVisible();
    await expect(cardOf(page, photoId)).toHaveCount(0);

    const user = await testDb().user.findUniqueOrThrow({ where: { id: learner.userId } });
    expect(user.avatarPhotoId).toBe(photoId);

    const otherContext = await browser.newContext();
    const otherPage = await otherContext.newPage();
    await signInFully(otherPage, other);
    const shown = await otherPage.request.get(`/anh-dai-dien/${photoId}`, { maxRedirects: 0 });
    expect(shown.status()).toBe(302);
    expect(shown.headers()["location"] ?? "").toContain("X-Amz-Signature=");
    await otherContext.close();
  });

  test("Giáo vụ từ chối ảnh mới kèm lý do; HV thấy lý do, ảnh cũ vẫn giữ", async ({
    page,
    browser,
  }) => {
    await signInFully(page, learner);
    await sendPhoto(page, "anh-moi.png");
    const pendingId = (
      await testDb().profilePhoto.findFirstOrThrow({
        where: { userId: learner.userId, status: "PENDING" },
      })
    ).id;
    await flagByScanner(pendingId);
    await page.reload();
    await expect(
      page.getByText(/Ảnh mới cần Giáo vụ xem lại/).filter({ visible: true }),
    ).toBeVisible();

    const staffContext = await browser.newContext();
    const staffPage = await staffContext.newPage();
    await signInFully(staffPage, staff);
    await staffPage.goto("/quan-tri/duyet-anh");
    await cardOf(staffPage, pendingId)
      .getByRole("button", { name: `Từ chối ảnh của ${learner.displayName}` })
      .click();
    const dialog = staffPage.getByRole("dialog").filter({ visible: true });
    await dialog.getByRole("button", { name: REASON }).click();
    await expect(dialog.getByRole("textbox", { name: "Lý do" })).toHaveValue(REASON);
    await submitAndSettle(staffPage, () =>
      dialog.getByRole("button", { name: "Từ chối ảnh" }).click(),
    );
    await expect(
      staffPage.getByText("Đã từ chối ảnh. Người gửi sẽ thấy lý do.").filter({ visible: true }),
    ).toBeVisible();
    await staffContext.close();

    await page.goto("/tai-khoan");
    await expect(
      page.getByText("Ảnh gần nhất chưa được duyệt.").filter({ visible: true }),
    ).toBeVisible();
    await expect(page.locator("#anh-dai-dien").getByText(REASON)).toBeVisible();
    const user = await testDb().user.findUniqueOrThrow({ where: { id: learner.userId } });
    expect(user.avatarPhotoId).toBe(photoId);
  });
});
