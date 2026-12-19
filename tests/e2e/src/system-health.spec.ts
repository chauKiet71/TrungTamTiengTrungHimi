/**
 * [VI] E2E tình trạng hệ thống (G1-15, mục 9.1): Chủ TT thấy ô "Tình trạng hệ thống" trên trang chủ (mức chung có chữ,
 *      không chỉ màu), mở trang chi tiết thấy đủ 10 mục, nhóm lỗi và bảng ngưỡng, và có mục "Hệ thống" trong menu.
 *      Giáo vụ không thấy ô, không có mục menu, vào thẳng đường dẫn thì nhận trang 404.
 * [EN] System health E2E (G1-15, section 9.1): the owner sees the "System health" tile on the home page (the overall
 *      level as text, not colour alone), opens the detail page with all 10 items, error groups and the threshold table,
 *      and has a "System" menu item. Staff see no tile and no menu item, and get a 404 when opening the URL directly.
 * @req 9.1, 7
 */
import { expect, test } from "@playwright/test";
import { createAdminAccount, type TwoFactorAccount } from "./support/accounts";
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
    await expect(items).toHaveCount(10);
    for (const label of [
      "Sao lưu đêm qua",
      "Chứng chỉ HTTPS",
      "Ổ đĩa",
      "Nhật ký thao tác (audit)",
    ]) {
      await expect(items.filter({ hasText: label })).toHaveCount(1);
    }
    await expect(page.getByRole("region", { name: /Lỗi ứng dụng 30 ngày qua/ })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Khi nào chuyển vàng, chuyển đỏ" }).getByRole("row"),
    ).toHaveCount(10);

    // [VI] Menu của Chủ TT có "Hệ thống". Trên điện thoại Chủ TT có 6 mục nên mục này nằm trong nút "Thêm" (G2-02).
    // [EN] The owner's menu has "System". On phones the owner has 6 items, so it sits behind "More" (G2-02).
    const more = page.getByRole("button", { name: "Thêm", exact: true });
    if (await more.isVisible()) await more.click();
    await expect(page.getByRole("link", { name: "Hệ thống" }).first()).toBeVisible();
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
