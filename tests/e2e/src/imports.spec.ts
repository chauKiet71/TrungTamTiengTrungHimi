/**
 * [VI] E2E nhập dữ liệu từ Excel (mục I.2, G2-22): Giáo vụ tải file mẫu giáo viên qua route thật, điền một dòng sai email
 *      → trang xem trước báo "Còn 1 dòng lỗi", nút "Xác nhận nhập" bị khóa, chưa có gì được lưu; tải file đã sửa → mọi
 *      dòng hợp lệ → xác nhận qua hộp hỏi lại → GV có trong hệ thống, chưa đăng nhập lần nào; "Hủy lô" qua hộp hỏi lại
 *      → GV bị xóa. GV gặp 404 ở trang và ở file mẫu.
 * [EN] Excel import E2E (section I.2, G2-22): staff download the teacher template through the real route, fill a row
 *      with a bad email → the preview says "1 failing row", "Confirm import" is locked and nothing is saved; upload the
 *      fixed file → all rows valid → confirm through the dialog → the teacher exists and never signed in; "Undo batch"
 *      through the dialog → the teacher is gone. Teachers get a 404 on the page and the template.
 * @req I.2, 3C, 7
 */
import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { randomInt } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

test.describe("nhập dữ liệu từ Excel / excel imports", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const phone = `09${String(randomInt(10_000_000, 99_999_999))}`;
  const fullName = `Cô Nhập Excel ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    staff = await createAdminAccount(project, "nhap-staff");
    teacher = await createTestAccount({
      project,
      name: "nhap-gv",
      role: "TEACHER",
      onboarded: true,
    });
  });

  /** [VI] Tải file mẫu qua route rồi điền dòng. / [EN] Downloads the template through the route and fills rows. */
  async function filledTemplate(page: Page, rows: string[][]): Promise<Buffer> {
    const response = await page.request.get("/quan-tri/nhap-du-lieu/mau/giao-vien");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("spreadsheetml");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await response.body()) as never);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("template has no sheet");
    for (const row of rows) sheet.addRow(row);
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  async function uploadTeachers(page: Page, file: Buffer) {
    await page.goto("/quan-tri/nhap-du-lieu");
    await expect(
      page.getByRole("heading", { level: 1, name: "Nhập dữ liệu từ Excel" }),
    ).toBeVisible();
    await page.getByRole("radio", { name: /Giáo viên/ }).check();
    await page.locator('input[name="file"]').setInputFiles({
      name: `giao-vien-${suffix}.xlsx`,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: file,
    });
    await page.getByRole("button", { name: "Tải lên và xem trước" }).click();
    await expect(page).toHaveURL(/\/quan-tri\/nhap-du-lieu\/[0-9a-f-]{36}$/);
  }

  test("staff preview errors, import, then undo the batch", async ({ page }) => {
    const db = testDb();
    await signInFully(page, staff);

    // [VI] Cột: Họ và tên, SĐT, Email, Chuyên môn, Ngày vào làm. / [EN] Columns of the teacher template.
    await uploadTeachers(
      page,
      await filledTemplate(page, [[fullName, phone, "khong-hop-le", "HSK", "01/03/2024"]]),
    );
    const preview = page.getByTestId("import-preview");
    await expect(preview.getByText("Còn 1 dòng lỗi nên chưa nhập được.")).toBeVisible();
    await expect(page.getByTestId("import-rows").getByText("Email: không hợp lệ")).toBeVisible();
    await expect(preview.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();
    expect(await db.teacher.count({ where: { phone } })).toBe(0);

    await uploadTeachers(
      page,
      await filledTemplate(page, [[fullName, phone, "", "HSK", "01/03/2024"]]),
    );
    await expect(preview.getByText("Mọi dòng đều hợp lệ.")).toBeVisible();
    await expect(page.getByTestId("import-rows").getByText(fullName)).toBeVisible();
    await preview.getByRole("button", { name: "Xác nhận nhập" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Nhập ngay" }).click();
    await expect(page.getByText(/^Đã nhập xong\./)).toBeVisible();
    const imported = await db.teacher.findFirstOrThrow({
      where: { phone },
      select: { fullName: true, user: { select: { lastLoginAt: true } } },
    });
    expect(imported.fullName).toBe(fullName);
    expect(imported.user.lastLoginAt).toBeNull();

    await page.getByRole("button", { name: "Hủy lô" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Hủy lô" }).click();
    await expect(page.getByText(/^Đã hủy lô nhập\./)).toBeVisible();
    expect(await db.teacher.count({ where: { phone } })).toBe(0);

    await page.goto("/quan-tri/nhap-du-lieu");
    await expect(page.getByTestId("import-history").getByText("Đã hủy").first()).toBeVisible();
  });

  test("teachers get a 404", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto("/quan-tri/nhap-du-lieu");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    const template = await page.request.get("/quan-tri/nhap-du-lieu/mau/giao-vien");
    expect(template.status()).toBe(404);
  });
});
