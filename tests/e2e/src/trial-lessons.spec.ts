/**
 * [VI] E2E học thử (mục Q, G2B-04): Giáo vụ gắn lead vào buổi sắp tới ở trang lead (lead sang "Hẹn test/học thử");
 *      GV mở trang buổi thấy "Buổi này có 1 người học thử", ở trang điểm danh thấy TÊN người học thử nhưng không thấy
 *      số điện thoại hay email; lưu "có đến" mà chưa viết nhận xét thì báo lỗi dưới ô; viết nhận xét rồi lưu được; Giáo
 *      vụ thấy nhận xét trên trang lead và lead sang "Đã test/học thử".
 * [EN] Trial lesson E2E (section Q, G2B-04): staff attach a lead to an upcoming session from the lead page (the lead
 *      becomes "scheduled"); the teacher sees "This session has 1 trial guest" on the session page and the guest's
 *      NAME on the attendance page, but no phone or email; saving "attended" without a comment shows a field error;
 *      with a comment it saves; staff see the comment on the lead page and the lead becomes "tried".
 * @req Q, 7, 10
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

const HOUR = 3_600_000;

test.describe("học thử / trial lessons", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let leadId = "";
  let upcoming = "";
  let running = "";
  const suffix = String(randomInt(1000, 9999));
  const leadName = `Đỗ Học Thử ${suffix}`;
  const phone = `09${String(randomInt(10_000_000, 99_999_999))}`;
  const className = `Lớp học thử ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "ht-staff");
    teacher = await createTestAccount({ project, name: "ht-gv", role: "TEACHER", onboarded: true });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Học thử ${suffix}` },
      })
    ).id;
    const courseId = (
      await db.course.create({
        data: {
          code: `HT-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa học thử ${suffix}`,
          level: "HSK2",
          sessionCount: 24,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(Date.now() - 14 * 24 * HOUR);
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "ONLINE",
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * 24 * HOUR),
          minStudents: 1,
          maxStudents: 10,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          openedOn: startDay,
          createdById: staff.userId,
        },
      })
    ).id;
    await db.classTeacher.create({
      data: { classId, teacherId, assignedAt: startDay, assignedById: staff.userId },
    });
    const session = async (lessonNo: number, startsAt: number) =>
      (
        await db.classSession.create({
          data: {
            classId,
            lessonNo,
            startsAt: new Date(startsAt),
            endsAt: new Date(startsAt + 90 * 60_000),
            teacherId,
            online: true,
            createdById: staff.userId,
          },
        })
      ).id;
    running = await session(4, Date.now() - 20 * 60_000);
    upcoming = await session(5, Date.now() + 2 * 24 * HOUR);
    const now = new Date();
    leadId = (
      await db.lead.create({
        data: {
          fullName: leadName,
          phone,
          email: `hoc.thu.${suffix}@example.com`,
          source: "FACEBOOK",
          need: "HSK",
          status: "CONTACTED",
          consentAt: now,
          consentMethod: "PHONE",
          lastContactAt: now,
          assigneeId: staff.userId,
          createdById: staff.userId,
        },
      })
    ).id;
  });

  test("Giáo vụ gắn lead vào buổi học sắp tới", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/tuyen-sinh/${leadId}`);
    const block = page.getByRole("region", { name: "Học thử" });
    await expect(block.getByText("Chưa có buổi học thử.", { exact: false })).toBeVisible();
    const select = block.getByLabel("Buổi học thử");
    const option = select.locator("option", { hasText: `${className} · Bài 5` });
    await select.selectOption({ value: (await option.getAttribute("value")) ?? "" });
    await block.getByRole("button", { name: "Gắn học thử" }).click();
    await expect(
      page.getByText("Đã gắn buổi học thử và chuyển lead sang “Hẹn test/học thử”.", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(block.getByText("Đã hẹn học thử")).toBeVisible();
    await expect(block.getByRole("button", { name: /^Bỏ học thử: / })).toBeVisible();
  });

  test("GV chỉ thấy tên người học thử và ghi nhận xét", async ({ page }) => {
    // [VI] Buổi đang học: đặt sẵn học thử trong DB (gắn qua giao diện chỉ được buổi chưa bắt đầu).
    // [EN] The running session: the trial is set in the DB (the UI only books sessions not yet started).
    await testDb().trialLesson.create({
      data: { leadId, sessionId: running, createdById: staff.userId },
    });
    await signInFully(page, teacher);
    await page.goto(`/lich-hoc/${upcoming}`);
    await expect(page.getByRole("link", { name: "Buổi này có 1 người học thử" })).toBeVisible();

    await page.goto(`/lich-hoc/${running}/diem-danh`);
    const block = page.getByRole("region", { name: "Người học thử (1)" });
    await expect(block.getByText(leadName)).toBeVisible();
    await expect(block.getByRole("link", { name: "Mở hồ sơ tuyển sinh" })).toHaveCount(0);
    const html = await page.content();
    expect(html).not.toContain(phone);
    expect(html).not.toContain(`hoc.thu.${suffix}@example.com`);

    await block.getByRole("button", { name: "Lưu nhận xét" }).click();
    await expect(block.getByText("Viết vài dòng nhận xét để Giáo vụ tư vấn tiếp.")).toBeVisible();
    await block
      .getByRole("textbox", { name: "Nhận xét" })
      .fill("Phát âm khá, nên vào lớp HSK 2 buổi tối.");
    await block.getByRole("button", { name: "Lưu nhận xét" }).click();
    await expect(page.getByText("Đã lưu nhận xét học thử.", { exact: false })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Người học thử (1)" }).getByText("Có đến học thử"),
    ).toBeVisible();
  });

  test("Giáo vụ đọc nhận xét trên trang lead", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/tuyen-sinh/${leadId}`);
    const block = page.getByRole("region", { name: "Học thử" });
    await expect(block.getByText("Phát âm khá, nên vào lớp HSK 2 buổi tối.")).toBeVisible();
    await expect(block.getByText("Có đến học thử")).toBeVisible();
    await expect(page.getByText("Đã test/học thử").first()).toBeVisible();
  });
});
