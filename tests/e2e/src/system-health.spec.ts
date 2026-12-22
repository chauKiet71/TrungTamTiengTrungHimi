/**
 * [VI] E2E tình trạng hệ thống (G1-15, mục 9.1): Chủ TT thấy ô "Tình trạng hệ thống" trên trang chủ (mức chung có chữ,
 *      không chỉ màu), mở trang chi tiết thấy đủ 11 mục (G2-04 thêm "Sự kiện xử lý lỗi"),
 *      nhóm lỗi và bảng ngưỡng, và có mục "Hệ thống" trong menu.
 *      Giáo vụ không thấy ô, không có mục menu, vào thẳng đường dẫn thì nhận trang 404.
 * [EN] System health E2E (G1-15, section 9.1): the owner sees the "System health" tile on the home page (the overall
 *      level as text, not colour alone), opens the detail page with all 11 items (G2-04 added dead-letters),
 *      error groups and the threshold table,
 *      and has a "System" menu item. Staff see no tile and no menu item, and get a 404 when opening the URL directly.
 * @req 9.1, 7
 */
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createAdminAccount, testDb, type TwoFactorAccount } from "./support/accounts";
import { signInFully } from "./support/ui";

const LEVEL_TEXT = /^(Ổn|Cần chú ý|Có sự cố)$/;

test.describe("tình trạng hệ thống / system health", () => {
  let owner: TwoFactorAccount;
  let staff: TwoFactorAccount;

  test.beforeAll(async () => {
    owner = await createAdminAccount(test.info().project.name, "health-owner", "OWNER");
    staff = await createAdminAccount(test.info().project.name, "health-staff");
  });

  test("Chủ TT thấy ô trên trang chủ và mở được trang chi tiết", async ({ page }) => {
    await signInFully(page, owner);
    const tile = page.getByRole("region", { name: "Tình trạng hệ thống" });
    await expect(tile).toBeVisible();
    await expect(tile.getByText(LEVEL_TEXT).first()).toBeVisible();
    await expect(tile).toContainText("Kiểm tra lúc");

    await tile.getByRole("link", { name: "Xem chi tiết" }).click();
    await expect(page).toHaveURL(/\/quan-tri\/he-thong$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Tình trạng hệ thống" }),
    ).toBeVisible();

    const items = page.getByRole("region", { name: "Các mục theo dõi" }).getByRole("listitem");
    await expect(items).toHaveCount(14);
    for (const label of [
      "Sao lưu đêm qua",
      "Chứng chỉ HTTPS",
      "Ổ đĩa",
      "Nhật ký thao tác (audit)",
      "Sự kiện xử lý lỗi",
      "Nhắc học phí",
      "Chuyển khoản SePay",
      "Hóa đơn điện tử",
    ]) {
      await expect(items.filter({ hasText: label })).toHaveCount(1);
    }
    await expect(page.getByRole("region", { name: /Lỗi ứng dụng 30 ngày qua/ })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Khi nào chuyển vàng, chuyển đỏ" }).getByRole("row"),
    ).toHaveCount(13);

    // [VI] Menu của Chủ TT có "Hệ thống". Trên điện thoại Chủ TT có 6 mục nên mục này nằm trong nút "Thêm" (G2-02).
    // [EN] The owner's menu has "System". On phones the owner has 6 items, so it sits behind "More" (G2-02).
    const more = page.getByRole("button", { name: "Thêm", exact: true });
    if (await more.isVisible()) await more.click();
    await expect(page.getByRole("link", { name: "Hệ thống" }).first()).toBeVisible();
  });

  // [VI] G2-04: sự kiện vào dead-letter quá 24 giờ thì mục "Sự kiện xử lý lỗi" đỏ và nói rõ việc cần làm.
  // [EN] G2-04: a dead-letter older than 24 hours turns the "failed events" item red, saying what to do.
  test("Chủ TT thấy sự kiện xử lý lỗi quá 24 giờ chuyển đỏ", async ({ page }) => {
    const db = testDb();
    const letter = await db.deadLetter.create({
      data: {
        eventId: randomUUID(),
        consumer: "e2e.healthCheck",
        attempts: 9,
        errorCode: "RetryableError",
        errorMessage: "e2e",
        firstFailedAt: new Date(Date.now() - 25 * 3600_000),
        lastFailedAt: new Date(Date.now() - 3600_000),
      },
    });
    try {
      await signInFully(page, owner);
      await page.goto("/quan-tri/he-thong");
      const item = page
        .getByRole("region", { name: "Các mục theo dõi" })
        .getByRole("listitem")
        .filter({ hasText: "Sự kiện xử lý lỗi" });
      await expect(item).toContainText("Có sự cố");
      await expect(item).toContainText(/sự kiện không xử lý được, có cái đã tồn/);
      await expect(item).toContainText("Báo người kỹ thuật phát lại.");
    } finally {
      await db.deadLetter.delete({ where: { id: letter.id } });
    }
  });

  test("Giáo vụ không thấy ô và không mở được trang", async ({ page }) => {
    await signInFully(page, staff);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(staff.displayName);
    await expect(page.getByRole("region", { name: "Tình trạng hệ thống" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Hệ thống" })).toHaveCount(0);

    // [VI] Trang phát trực tiếp (streaming) nên mã HTTP vẫn là 200; nội dung là trang 404.
    // [EN] The page streams, so the HTTP status stays 200; the content is the 404 page.
    await page.goto("/quan-tri/he-thong");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tình trạng hệ thống" })).toHaveCount(0);
  });
});
