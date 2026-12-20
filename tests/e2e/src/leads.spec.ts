/**
 * [VI] E2E tuyển sinh (mục Q, G2B-01): Giáo vụ mở "Tuyển sinh", thêm lead (bỏ trống thì thấy lỗi dưới ô, bắt buộc chọn
 *      cách lead đồng ý lưu thông tin), thấy bằng chứng đồng ý và hạn tự xóa; thêm lead khác trùng SĐT thì được cảnh
 *      báo kèm lối mở lead cũ; đổi trạng thái (chọn "Không đăng ký" phải có lý do); tìm lead theo SĐT trong danh sách;
 *      nhật ký không chứa SĐT. GV vào trang Tuyển sinh gặp 404.
 * [EN] Enrolment E2E (section Q, G2B-01): staff open "Enrolment", add a lead (empty fields show errors, the consent method
 *      is required), see the consent evidence and purge date; a second lead with the same phone gets a duplicate warning
 *      with a link to the first; status changes ("lost" needs a reason); searching the list by phone finds it; the
 *      audit log holds no phone number. Teachers get a 404.
 * @req Q, 8.1, 7, 10
 */
import { expect, test } from "@playwright/test";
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

test.describe("tuyển sinh / leads", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const phone = `09${String(randomInt(10_000_000, 99_999_999))}`;
  const leadName = `Lan Tư Vấn ${suffix}`;
  let leadUrl = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    staff = await createAdminAccount(project, "ts-staff");
    teacher = await createTestAccount({ project, name: "ts-gv", role: "TEACHER", onboarded: true });
  });

  test("Giáo vụ thêm lead kèm cách đồng ý lưu thông tin", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/tuyen-sinh");
    await expect(page.getByRole("heading", { level: 1, name: "Tuyển sinh" })).toBeVisible();
    await page.getByRole("link", { name: "Thêm lead" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Thêm lead" })).toBeVisible();

    // [VI] Bỏ trống thì lỗi hiện dưới ô. / [EN] Empty fields show errors under them.
    await page.getByRole("button", { name: "Thêm lead" }).click();
    await expect(page.getByText("Chưa điền họ và tên.")).toBeVisible();
    await expect(page.getByText("Cần số điện thoại hoặc email để liên hệ lại.")).toBeVisible();
    await expect(page.getByText("Chọn cách lead đã đồng ý cho lưu thông tin.")).toBeVisible();

    await page.getByLabel("Họ và tên", { exact: true }).fill(leadName);
    await page.getByLabel("Số điện thoại", { exact: true }).fill(phone);
    await page.getByLabel("Biết trung tâm qua").selectOption({ label: "Facebook" });
    await page.getByLabel("Muốn học để").selectOption({ label: "Thi HSK" });
    await page.getByLabel("Khung giờ mong muốn").fill("Tối T3, T5");
    await page.getByLabel("Đồng ý qua điện thoại").check();
    await page.getByRole("button", { name: "Thêm lead" }).click();

    await expect(page).toHaveURL(/\/quan-tri\/tuyen-sinh\/[0-9a-f-]{36}\?xong=da-them$/);
    leadUrl = page.url().replace(/\?.*$/, "");
    await expect(page.getByRole("heading", { level: 1, name: leadName })).toBeVisible();
    await expect(page.getByText(/^Đã thêm lead\./)).toBeVisible();
    const consent = page.getByRole("region", { name: "Bằng chứng đồng ý" });
    await expect(consent).toContainText("Đồng ý qua điện thoại, ghi nhận lúc");
    await expect(consent).toContainText("Tự xóa ngày");

    const lead = await testDb().lead.findFirstOrThrow({ where: { phone } });
    expect(lead).toMatchObject({ status: "NEW", consentMethod: "PHONE", source: "FACEBOOK" });
    // [VI] Nhật ký chỉ có mã danh mục, không có SĐT hay tên. / [EN] The audit holds codes only, no phone or name.
    const audit = await testDb().auditLog.findFirstOrThrow({
      where: { action: "lead.created", resourceId: lead.id },
    });
    expect(JSON.stringify(audit.metadata)).not.toContain(phone);
    expect(JSON.stringify(audit.metadata)).not.toContain(leadName);
  });

  test("Lead trùng SĐT được cảnh báo kèm lối mở lead cũ", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/tuyen-sinh/moi");
    await page.getByLabel("Họ và tên", { exact: true }).fill(`Người Khác ${suffix}`);
    await page.getByLabel("Số điện thoại", { exact: true }).fill(phone);
    await page.getByLabel("Biết trung tâm qua").selectOption({ label: "Zalo" });
    await page.getByLabel("Muốn học để").selectOption({ label: "Giao tiếp" });
    await page.getByLabel("Đồng ý trực tiếp tại trung tâm").check();
    await page.getByRole("button", { name: "Thêm lead" }).click();

    await expect(page.getByText(/^Đã có lead cùng SĐT hoặc email: TS-\d{6}/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Vẫn lưu" })).toBeVisible();
    await page.getByRole("link", { name: /^Mở TS-\d{6}$/ }).click();
    await expect(page).toHaveURL(leadUrl);
    await expect(page.getByRole("heading", { level: 1, name: leadName })).toBeVisible();
    expect(await testDb().lead.count({ where: { phone } })).toBe(1);
  });

  test("Đổi trạng thái: hẹn học thử, rồi không đăng ký phải có lý do", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(leadUrl);
    const status = page.getByRole("region", { name: "Trạng thái tư vấn" });
    await status.getByLabel("Bước tư vấn").selectOption({ label: "Hẹn test/học thử" });
    await status.getByRole("button", { name: "Chuyển sang “Hẹn test/học thử”" }).click();
    await expect(page).toHaveURL(/\?xong=da-doi$/);
    await expect(page.getByText("Đã cập nhật trạng thái và ghi lần liên hệ.")).toBeVisible();

    await status.getByLabel("Bước tư vấn").selectOption({ label: "Không đăng ký" });
    await status.getByRole("button", { name: "Chuyển sang “Không đăng ký”" }).click();
    await expect(status.getByText("Chọn một lý do.")).toBeVisible();
    await status.getByLabel("Lý do không đăng ký").selectOption({ label: "Không hợp giờ học" });
    await status.getByRole("button", { name: "Chuyển sang “Không đăng ký”" }).click();
    await expect(page.getByText("Đã cập nhật trạng thái và ghi lần liên hệ.")).toBeVisible();
    await expect(
      page.getByRole("definition").filter({ hasText: "Không hợp giờ học" }),
    ).toBeVisible();

    const lead = await testDb().lead.findFirstOrThrow({ where: { phone } });
    expect(lead).toMatchObject({ status: "LOST", lostReason: "SCHEDULE" });
  });

  test("Tìm lead theo SĐT trong danh sách", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/tuyen-sinh");
    await page.getByLabel("Tìm theo họ tên, số điện thoại, email hoặc mã lead").fill(phone);
    await page.getByLabel("Tìm theo họ tên, số điện thoại, email hoặc mã lead").press("Enter");
    await expect(page).toHaveURL(new RegExp(`q=${phone}`));
    const row = page.getByRole("listitem").filter({ hasText: leadName });
    await expect(row).toContainText("Không đăng ký");
    await row.getByRole("link", { name: leadName }).click();
    await expect(page).toHaveURL(leadUrl);
  });

  test("GV không mở được trang Tuyển sinh", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto("/quan-tri/tuyen-sinh");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
