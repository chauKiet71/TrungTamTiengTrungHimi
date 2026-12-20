/**
 * [VI] E2E báo cáo tuyển sinh (mục Q, G2B-06): Giáo vụ mở "Báo cáo" từ trang Tuyển sinh, thấy khối "Của bạn" chỉ có
 *      chính mình, số khớp lead mình phụ trách và không thấy tên Giáo vụ khác; Chủ TT thấy "Theo người phụ trách" có cả
 *      hai Giáo vụ với tỷ lệ đúng và lý do không đăng ký; GV mở đường dẫn thì 404.
 * [EN] Enrolment report E2E (section Q, G2B-06): staff open "Report" from the Enrolment page, see a "Yours" block with
 *      only themselves, figures matching their leads and no other staff name; the owner sees "By assignee" with both
 *      staff at the right rates and the lost reasons; a teacher opening the link gets a 404.
 * @req Q, 7, 10
 */
import { expect, test } from "@playwright/test";
import { randomInt, randomUUID } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

test.describe("báo cáo tuyển sinh / enrolment report", () => {
  let owner: TwoFactorAccount;
  let staffA: TwoFactorAccount;
  let staffB: TwoFactorAccount;
  let teacher: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  let nameA = "";
  let nameB = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    owner = await createAdminAccount(project, "bc-owner", "OWNER");
    const tag = `${project.charAt(0)}${suffix}`;
    staffA = await createAdminAccount(project, `bc-a${tag}`);
    staffB = await createAdminAccount(project, `bc-b${tag}`);
    teacher = await createTestAccount({ project, name: "bc-gv", role: "TEACHER", onboarded: true });
    nameA = staffA.displayName;
    nameB = staffB.displayName;
    let seq = 0;
    const lead = async (
      who: TwoFactorAccount,
      source: "FACEBOOK" | "ZALO" | "WALK_IN",
      status: "ENROLLED" | "LOST" | "CONTACTED",
    ) => {
      seq += 1;
      const now = new Date();
      await db.lead.create({
        data: {
          fullName: `Lead BC ${suffix} ${String(seq)}`,
          email: `bc.${suffix}.${String(seq)}@example.com`,
          source,
          need: "HSK",
          status,
          lostReason: status === "LOST" ? "SCHEDULE" : null,
          studentId: status === "ENROLLED" ? randomUUID() : null,
          consentAt: now,
          consentMethod: "PHONE",
          lastContactAt: now,
          assigneeId: who.userId,
          createdById: who.userId,
        },
      });
    };
    // [VI] A: 3 lead (1 đăng ký) → 33%. B: 2 lead (2 đăng ký) → 100%.
    // [EN] A: 3 leads (1 enrolled) → 33%. B: 2 leads (2 enrolled) → 100%.
    await lead(staffA, "FACEBOOK", "ENROLLED");
    await lead(staffA, "FACEBOOK", "LOST");
    await lead(staffA, "ZALO", "CONTACTED");
    await lead(staffB, "WALK_IN", "ENROLLED");
    await lead(staffB, "WALK_IN", "ENROLLED");
  });

  test("Giáo vụ chỉ thấy số của lead mình phụ trách", async ({ page }) => {
    await signInFully(page, staffA);
    await page.goto("/quan-tri/tuyen-sinh");
    await page.getByRole("link", { name: "Báo cáo", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Báo cáo tuyển sinh" })).toBeVisible();
    await expect(page.getByText("Chỉ các lead bạn phụ trách", { exact: false })).toBeVisible();
    const figures = page.locator("dl").first();
    await expect(figures.getByText("Lead mới").locator("..")).toContainText("3");
    await expect(figures.getByText("Tỷ lệ chuyển đổi").locator("..")).toContainText("33%");
    const mine = page.getByRole("region", { name: "Của bạn" });
    await expect(mine.getByRole("rowheader", { name: nameA })).toBeVisible();
    await expect(mine.getByRole("rowheader")).toHaveCount(1);
    // [VI] Chỉ xét phần đang hiện: Next giữ trang danh sách lead (có tên mọi người phụ trách) ẩn trong bộ nhớ.
    // [EN] Visible content only: Next keeps the lead list page (with every assignee's name) hidden in memory.
    await expect(page.getByRole("rowheader", { name: nameB })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Theo người phụ trách" })).toHaveCount(0);
    const reasons = page.getByRole("region", { name: "Lý do không đăng ký" });
    await expect(reasons.getByText("1 · 100%")).toBeVisible();
  });

  test("Chủ TT thấy mọi người phụ trách", async ({ page }) => {
    await signInFully(page, owner);
    await page.goto("/quan-tri/tuyen-sinh/bao-cao?khoang=30d");
    await expect(page.getByText("Toàn trung tâm", { exact: false })).toBeVisible();
    const people = page.getByRole("region", { name: "Theo người phụ trách" });
    const rowA = people
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: nameA }) });
    const rowB = people
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: nameB }) });
    await expect(rowA).toContainText("33%");
    await expect(rowB).toContainText("100%");
  });

  test("GV không mở được báo cáo", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto("/quan-tri/tuyen-sinh/bao-cao");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
