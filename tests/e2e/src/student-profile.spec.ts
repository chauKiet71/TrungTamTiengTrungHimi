/**
 * [VI] E2E hồ sơ HV (3B, 3M, G2-01): Giáo vụ tạo HV 15 tuổi, mở mục "Học viên" trong menu, tìm không dấu, mở hồ sơ.
 *      Liên lạc ẩn cho tới khi bấm "Xem liên lạc", và lần xem đó nằm trong nhật ký. Sửa hồ sơ (báo lỗi ngay dưới ô, giữ
 *      dữ liệu), đổi sang "Bảo lưu" kèm lý do. Tìm HV bằng `Ctrl+K` gõ không dấu. GV không có mục menu và vào thẳng thì
 *      nhận trang 404.
 * [EN] Student profile E2E (3B, 3M, G2-01): staff create a 15-year-old student, open "Students" from the menu, search
 *      without accents, open the profile. Contacts stay hidden until "Show contacts" is pressed, and that view lands in
 *      the audit log. Edit the profile (errors under the field, data kept), move to "Reserved" with a reason. Find the
 *      student with `Ctrl+K` typed without accents. Teachers have no menu item and get the 404 page on the URL.
 * @req 3B, 3M, 7
 */
import { expect, test } from "@playwright/test";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import {
  createMinorViaForm,
  openFromMenu,
  signInFully,
  submitAndSettle,
  type CreatedMinor,
} from "./support/ui";

/** [VI] Bỏ dấu tiếng Việt như người dùng gõ không dấu. / [EN] Drops Vietnamese accents, as a user typing without them. */
const stripAccents = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d").replaceAll("Đ", "D");

/** [VI] "0912345678" → "0912 345 678" như trên màn hình. / [EN] Formats a phone as shown on screen. */
const shownPhone = (phone: string) => `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`;

test.describe("hồ sơ học viên / student profiles", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;

  test.beforeAll(async () => {
    staff = await createAdminAccount(test.info().project.name, "profile-staff");
    teacher = await createTestAccount({
      project: test.info().project.name,
      name: "profile-teacher",
      role: "TEACHER",
      onboarded: true,
    });
  });

  test("Giáo vụ tìm, xem liên lạc, sửa hồ sơ và bảo lưu HV", async ({ page }) => {
    await signInFully(page, staff);
    const minor: CreatedMinor = await createMinorViaForm(page, test.info().project.name, "hoso");

    await page.goto("/");
    // [VI] G2-05: trên điện thoại "Học viên" nằm trong nút "Thêm". / [EN] G2-05: on phones "Students" sits under "More".
    await openFromMenu(page, "Học viên");
    await expect(page.getByRole("heading", { level: 1, name: "Học viên" })).toBeVisible();

    // [VI] Gõ không dấu, chữ hoa lẫn thường vẫn ra. / [EN] Accent-free, mixed-case search still matches.
    const search = page.getByRole("searchbox", { name: "Tìm theo họ tên hoặc mã HV" });
    await search.fill(stripAccents(minor.fullName).toUpperCase());
    await search.press("Enter");
    await expect(page).toHaveURL(/q=/);
    await page.getByRole("link", { name: minor.fullName }).click();
    await expect(page.getByRole("heading", { level: 1, name: minor.fullName })).toBeVisible();
    const studentId = new URL(page.url()).pathname.split("/").pop() ?? "";

    // [VI] Liên lạc ẩn tới khi bấm xem; bấm thì có số phụ huynh và có dòng nhật ký.
    // [EN] Contacts stay hidden until shown; showing them reveals the guardian number and writes an audit row.
    const contact = page.getByRole("region", { name: "Liên lạc" });
    await expect(contact.getByText(shownPhone(minor.guardianPhone))).toHaveCount(0);
    await contact.getByRole("button", { name: "Xem liên lạc" }).click();
    await expect(contact.getByText(shownPhone(minor.guardianPhone))).toBeVisible();
    await expect(contact.getByText(minor.guardianName)).toBeVisible();
    const views = await testDb().auditLog.findMany({
      where: { action: "student.contactViewed", resourceId: studentId, actorId: staff.userId },
      select: { metadata: true },
    });
    expect(views.map((row) => (row.metadata as { purpose: string }).purpose)).toEqual(["view"]);

    // [VI] Sửa hồ sơ: SĐT sai thì báo ngay dưới ô, dữ liệu vẫn giữ. / [EN] Edit: a bad phone errors under the field.
    await page.getByRole("link", { name: "Sửa hồ sơ" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Sửa hồ sơ" })).toBeVisible();
    // [VI] Next giữ trang trước ở dạng ẩn, nên tìm ô theo vai trò trong đúng vùng (vai trò bỏ qua phần ẩn).
    // [EN] Next keeps the previous page hidden, so fields are found by role inside their section (roles skip hidden nodes).
    const general = page.getByRole("region", { name: "Thông tin chung" });
    const contactForm = page.getByRole("region", { name: "Liên lạc" });
    const phone = contactForm.getByRole("textbox", { name: /^Số điện thoại/ });
    const address = contactForm.getByRole("textbox", { name: /^Địa chỉ/ });
    await general.getByRole("combobox", { name: /^Trình độ/ }).selectOption("HSK2");
    await phone.fill("12345");
    await address.fill("12 Lê Lợi, Huế");
    await submitAndSettle(page, () => page.getByRole("button", { name: "Lưu hồ sơ" }).click());
    await expect(page.getByText("Còn 1 ô cần sửa.")).toBeVisible();
    await expect(contactForm.getByText("Số di động Việt Nam 10 số")).toBeVisible();
    await expect(address).toHaveValue("12 Lê Lợi, Huế");
    await phone.fill("0987 654 321");
    await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(page.getByText("Đã lưu hồ sơ.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Thông tin" })).toContainText("HSK 2");

    // [VI] Bảo lưu kèm lý do, lịch sử ghi lý do. / [EN] Reserve with a reason; the history shows it.
    await page.getByRole("button", { name: "Đổi trạng thái" }).click();
    const dialog = page.getByRole("dialog", { name: "Đổi trạng thái học" });
    await dialog.getByRole("radio", { name: /Bảo lưu/ }).check();
    await dialog.getByLabel("Lý do").fill("Ôn thi học kỳ");
    await dialog.getByRole("button", { name: "Chuyển sang “Bảo lưu”" }).click();
    await expect(page.getByText("Đã chuyển sang “Bảo lưu”.")).toBeVisible();
    const history = page.getByRole("region", { name: "Lịch sử trạng thái" });
    await expect(history).toContainText("Đang học → Bảo lưu");
    await expect(history).toContainText("Lý do: Ôn thi học kỳ");
  });

  test("Ctrl+K tìm HV không dấu và mở hồ sơ", async ({ page }) => {
    await signInFully(page, staff);
    const minor = await createMinorViaForm(page, test.info().project.name, "timnhanh");
    await page.goto("/");
    const box = page.getByRole("combobox", { name: "Tìm kiếm" });
    // [VI] Phím tắt chỉ chạy khi trang đã nạp xong JavaScript: thử lại tới khi hộp tìm mở.
    // [EN] The shortcut only works once the page has hydrated: retry until the search box opens.
    await expect(async () => {
      if (!(await box.isVisible())) await page.keyboard.press("Control+k");
      await expect(box).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await box.fill(stripAccents(minor.fullName).toLowerCase());
    const group = page.getByRole("group", { name: "Học viên" });
    await group.getByRole("option", { name: new RegExp(minor.fullName) }).click();
    await expect(page.getByRole("heading", { level: 1, name: minor.fullName })).toBeVisible();
  });

  test("GV không có mục Học viên và không mở được trang", async ({ page }) => {
    await signInFully(page, teacher);
    await expect(page.getByRole("link", { name: "Học viên", exact: true })).toHaveCount(0);
    await page.goto("/quan-tri/hoc-vien");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
