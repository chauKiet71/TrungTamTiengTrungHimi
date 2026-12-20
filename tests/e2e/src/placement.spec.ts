/**
 * [VI] E2E test xếp lớp (mục Q, G2B-03): Giáo vụ mở trang lead, lưu khi chưa nhập điểm thì báo lỗi dưới ô; nhập điểm
 *      Nghe/Nói thì trình độ gợi ý hiện ngay và được chọn sẵn; lưu xong lead sang "Đã test/học thử", kết quả hiện điểm
 *      từng kỹ năng, danh sách "Lớp HSK 3 còn chỗ" có lớp đúng trình độ kèm số chỗ, bấm vào mở trang lớp.
 * [EN] Placement test E2E (section Q, G2B-03): staff open a lead; saving without scores shows a field error; typing
 *      listening/speaking scores shows and preselects the suggested level; after saving the lead is "tried", the result
 *      shows per-skill scores, and "HSK 3 classes with seats" lists the matching class with its seats, linking to the
 *      class page.
 * @req Q, 10
 */
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { createAdminAccount, testDb, type TwoFactorAccount } from "./support/accounts";
import { signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

const DAY = 24 * 3_600_000;

test.describe("test xếp lớp / placement test", () => {
  let staff: TwoFactorAccount;
  let leadId = "";
  const suffix = String(randomInt(1000, 9999));
  const className = `Lớp HSK3 tối ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "xl-staff");
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const course = await db.course.create({
      data: {
        code: `XL-${project === "phone" ? "P" : "D"}${suffix}`,
        name: `Khóa HSK 3 xếp lớp ${suffix}`,
        level: "HSK3",
        sessionCount: 24,
        sessionMinutes: 90,
        createdById: staff.userId,
      },
    });
    await db.class.create({
      data: {
        branchId: branch.id,
        courseId: course.id,
        name: className,
        mode: "ONLINE",
        startsOn: new Date(Date.now() + 10 * DAY),
        endsOn: new Date(Date.now() + 100 * DAY),
        minStudents: 1,
        maxStudents: 3,
        enrolledCount: 1,
        tuitionVnd: 3_600_000,
        createdById: staff.userId,
        slots: { create: [{ weekday: 2, startMinute: 18 * 60 + 30, durationMinutes: 90 }] },
      },
    });
    const now = new Date();
    leadId = (
      await db.lead.create({
        data: {
          fullName: `Hà Xếp Lớp ${suffix}`,
          email: `xep.lop.${suffix}@example.com`,
          source: "FACEBOOK",
          need: "HSK",
          consentAt: now,
          consentMethod: "PHONE",
          lastContactAt: now,
          createdById: staff.userId,
        },
      })
    ).id;
  });

  test("Ghi điểm, nhận trình độ gợi ý và lớp phù hợp còn chỗ", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/tuyen-sinh/${leadId}`);
    const block = page.getByRole("region", { name: "Test xếp lớp" });
    await expect(block.getByText("Chưa có kết quả test.", { exact: false })).toBeVisible();

    await block.getByRole("button", { name: "Lưu kết quả test" }).click();
    await expect(block.getByText("Nhập điểm ít nhất một kỹ năng.")).toBeVisible();

    await block.getByLabel("Điểm nghe").fill("45");
    await block.getByLabel("Điểm nói").fill("40");
    await expect(block.getByText("Hệ thống gợi ý HSK 3 theo điểm trung bình.")).toBeVisible();
    await expect(block.getByLabel("Trình độ đề xuất")).toHaveValue("HSK3");
    await block.getByLabel("Nhận xét").fill("Nghe khá, thanh điệu cần luyện");
    await block.getByRole("button", { name: "Lưu kết quả test" }).click();

    await expect(page).toHaveURL(/\?xong=da-test-chuyen#lop-goi-y$/);
    await expect(page.getByText(/^Đã ghi kết quả test và chuyển lead sang/)).toBeVisible();
    await expect(block.getByText("45/100")).toBeVisible();
    await expect(block.getByText("Không test").first()).toBeVisible();
    const lead = await testDb().lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("TRIED");

    await expect(block.getByRole("heading", { name: "Lớp HSK 3 còn chỗ" })).toBeVisible();
    const row = block.getByRole("listitem").filter({ hasText: className });
    await expect(row).toContainText("Còn 2 chỗ");
    await expect(row).toContainText("18:30–20:00");
    await row.getByRole("link", { name: className }).click();
    await expect(page.getByRole("heading", { level: 1, name: className })).toBeVisible();
  });
});
