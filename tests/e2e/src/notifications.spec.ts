/**
 * [VI] E2E thông báo trong tài khoản (3K, I.4, G2-13): HV có thông báo thì thấy dòng nhắc ở trang chủ và số trên
 *      chuông; mở danh sách chỉ thấy thông báo của mình; bấm nhắc học phí thì sang trang Học phí và số chưa đọc giảm;
 *      "Đánh dấu đã đọc tất cả" xóa số và dòng nhắc. HV khác không thấy thông báo của HV này.
 * [EN] In-app notifications E2E (3K, I.4, G2-13): a student with notifications sees the home reminder line and the bell
 *      count; the list shows only their own; opening a tuition reminder goes to the Tuition page and lowers the unread
 *      count; "Mark all as read" clears the count and the line. Another student never sees these notifications.
 * @req 3K, I.4, 9
 */
import { expect, test } from "@playwright/test";
import { createTestAccount, testDb, type TestAccount } from "./support/accounts";
import { signInFully, submitAndSettle } from "./support/ui";

// [VI] Hai bước nối tiếp trên cùng một HV. / [EN] Two steps on the same student.
test.describe.configure({ mode: "serial" });

const REMINDER = "Sắp đến hạn học phí đợt 1";
const GENERAL = "Lịch nghỉ Tết của trung tâm";
const SECRET = "Thông báo riêng của HV khác";

test.describe("thông báo / notifications", () => {
  let learner: TestAccount;
  let other: TestAccount;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    learner = await createTestAccount({
      project,
      name: "tb-hv1",
      role: "STUDENT",
      onboarded: true,
    });
    other = await createTestAccount({ project, name: "tb-hv2", role: "STUDENT", onboarded: true });
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    await testDb().notification.createMany({
      data: [
        {
          userId: learner.userId,
          kind: "GENERAL",
          title: GENERAL,
          body: "Trung tâm nghỉ từ 28 Tết đến hết mùng 6.",
          createdAt: hourAgo,
        },
        {
          userId: learner.userId,
          kind: "TUITION_REMINDER",
          title: REMINDER,
          body: "Đợt 1 còn 1.500.000đ, hạn 20/12.",
          href: "/hoc-phi",
        },
        { userId: other.userId, kind: "GENERAL", title: SECRET, body: "Chỉ HV khác thấy." },
      ],
    });
  });

  test("HV thấy chuông và dòng nhắc, mở nhắc học phí thì sang trang Học phí", async ({ page }) => {
    await signInFully(page, learner);
    const notices = page.getByTestId("home-notices");
    await expect(notices).toContainText("Bạn có 2 thông báo chưa đọc");
    await expect(notices).toContainText(REMINDER);
    const bell = page.getByRole("link", { name: "Thông báo, 2 chưa đọc" });
    await expect(bell).toBeVisible();

    await bell.click();
    await expect(page.getByRole("heading", { level: 1, name: "Thông báo" })).toBeVisible();
    const rows = page.getByTestId("notification-row");
    await expect(rows).toHaveCount(2);
    // [VI] Mới trước. / [EN] Newest first.
    await expect(rows.first()).toContainText(REMINDER);
    await expect(rows.first()).toHaveAttribute("data-read", "false");
    await expect(page.getByText(SECRET)).toHaveCount(0);

    await submitAndSettle(page, () => rows.first().click());
    await expect(page).toHaveURL(/\/hoc-phi$/);
    await expect(page.getByRole("link", { name: "Thông báo, 1 chưa đọc" })).toBeVisible();
    const stored = await testDb().notification.findFirstOrThrow({
      where: { userId: learner.userId, title: REMINDER },
    });
    expect(stored.readAt).not.toBeNull();
  });

  test("Đánh dấu đã đọc tất cả xóa số trên chuông và dòng nhắc", async ({ page }) => {
    await signInFully(page, learner);
    await page.goto("/thong-bao");
    await expect(page.getByText("Bạn có 1 thông báo chưa đọc.")).toBeVisible();
    await submitAndSettle(page, () =>
      page.getByRole("button", { name: "Đánh dấu đã đọc tất cả" }).click(),
    );
    await expect(
      page.getByText("Đã đánh dấu đọc tất cả thông báo.").filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByText("Bạn đã đọc hết thông báo.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Thông báo", exact: true })).toBeVisible();
    await expect(page.getByTestId("notification-row").first()).toHaveAttribute("data-read", "true");

    await page.goto("/");
    await expect(page.getByTestId("home-notices")).toHaveCount(0);
  });
});
