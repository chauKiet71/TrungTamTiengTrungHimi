/**
 * [VI] E2E lương GV (3J, G6-02): Chủ TT mở "Lương" của một tháng đã qua, thấy GV với 2 buổi đã xác nhận (90 phút,
 *      200.000 đ/giờ → 600.000 đ), bấm tên để xem từng buổi, chốt lương (hỏi lại) rồi thấy "Đã chốt"; GV thấy
 *      "Lương đã chốt" đúng số của mình; Chủ TT mở lại; HV mở hai trang lương đều gặp "Không tìm thấy trang".
 * [EN] Teacher pay E2E (3J, G6-02): the owner opens "Pay" for a past month, sees the teacher with 2 confirmed sessions
 *      (90 minutes, 200,000 VND/hour → 600,000 VND), taps the name for each session, closes payroll (asked again) and
 *      sees "Closed"; the teacher sees their own frozen amount; the owner reopens; a student gets "page not found"
 *      on both pay pages.
 * @req 3J, 7, 10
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

// [VI] Các bước nối tiếp nhau trên cùng một tháng. / [EN] Steps build on the same month.
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;
const MINUTE = 60_000;

test.describe("lương giáo viên / teacher pay", () => {
  let owner: TwoFactorAccount;
  let teacher: TestAccount;
  let student: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const teacherName = `Cô Lương ${suffix}`;
  const className = `Lớp lương ${suffix}`;
  // [VI] Tháng cũ ngẫu nhiên để không đụng dữ liệu khác; trang chỉ nhận từ năm 2000.
  // [EN] A random old month so no other data is touched; the page only accepts 2000 onwards.
  const year = 2000 + randomInt(0, 20);
  const monthNo = randomInt(1, 13);
  const monthStart = new Date(Date.UTC(year, monthNo - 1, 1));
  const key = `${String(year)}-${String(monthNo).padStart(2, "0")}`;
  const label = `tháng ${String(monthNo)}/${String(year)}`;
  const page1 = `/quan-tri/luong?thang=${key}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const db = testDb();
    owner = await createAdminAccount(project, `lgown${suffix}`, "OWNER");
    teacher = await createTestAccount({
      project,
      name: `lggv${suffix}`,
      role: "TEACHER",
      onboarded: true,
    });
    student = await createTestAccount({
      project,
      name: `lghv${suffix}`,
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: teacherName },
      })
    ).id;
    await db.teacherPayRate.create({
      data: {
        teacherId,
        unit: "HOUR",
        amountVnd: 200_000,
        effectiveFrom: new Date(Date.UTC(1980, 0, 1)),
      },
    });
    const courseId = (
      await db.course.create({
        data: {
          code: `LG-${tag}${suffix}`,
          name: `Khóa lương ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: owner.userId,
        },
      })
    ).id;
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "OFFLINE",
          room: `P.LG${suffix}`,
          startsOn: monthStart,
          endsOn: new Date(monthStart.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 0,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          openedOn: monthStart,
          createdById: owner.userId,
        },
      })
    ).id;
    for (const lessonNo of [1, 2]) {
      // [VI] 8h sáng giờ VN (1h UTC) các ngày 5 và 12. / [EN] 8am VN time (1am UTC) on the 5th and 12th.
      const startsAt = new Date(monthStart.getTime() + (lessonNo * 7 - 3) * DAY + 60 * MINUTE);
      const session = await db.classSession.create({
        data: {
          classId,
          lessonNo,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 90 * MINUTE),
          teacherId,
          online: true,
        },
      });
      await db.attendanceSheet.create({
        data: {
          sessionId: session.id,
          takenById: teacher.userId,
          takenAt: startsAt,
          savedById: teacher.userId,
          savedAt: startsAt,
          teacherId,
          confirmedAt: new Date(startsAt.getTime() + DAY),
          confirmedById: owner.userId,
        },
      });
    }
  });

  test.afterAll(async () => {
    // [VI] Bỏ bản chốt của tháng thử (dòng lương xóa theo). / [EN] Drop the test month's close (lines cascade).
    await testDb().payrollRun.deleteMany({ where: { month: monthStart } });
  });

  test("Chủ TT xem bảng lương, xem từng buổi và chốt lương", async ({ page }) => {
    await signInFully(page, owner);
    await page.goto(page1);
    await expect(page.getByRole("heading", { level: 1, name: "Lương giáo viên" })).toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(teacherName) });
    await expect(row).toContainText("600.000 đ");
    await expect(row).toContainText("3 giờ");
    await row.getByRole("link", { name: teacherName }).click();
    const detail = page.getByRole("region", { name: `Chi tiết: ${teacherName}` });
    await expect(detail.getByText(className)).toHaveCount(2);
    await expect(detail.getByText("200.000 đ/giờ").first()).toBeVisible();

    await page.getByRole("button", { name: `Chốt lương ${label}` }).click();
    const dialog = page.getByRole("dialog", { name: `Chốt lương ${label}?` });
    await dialog.getByRole("button", { name: "Chốt lương" }).click();
    await expect(page.getByText("Đã chốt lương.", { exact: false })).toBeVisible();
    await expect(page.getByText(/^Đã chốt \d/)).toBeVisible();
    await expect(page.getByRole("button", { name: `Mở lại ${label}` })).toBeVisible();
  });

  test("GV thấy lương đã chốt của mình", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto(`/tai-khoan/luong?thang=${key}`);
    await expect(page.getByRole("heading", { level: 1, name: "Lương của tôi" })).toBeVisible();
    await expect(page.getByText("Lương đã chốt")).toBeVisible();
    await expect(page.getByText("600.000 đ").first()).toBeVisible();
    await expect(page.getByText(className)).toHaveCount(2);
  });

  test("Chủ TT mở lại tháng đã chốt", async ({ page }) => {
    await signInFully(page, owner);
    await page.goto(page1);
    await page.getByRole("button", { name: `Mở lại ${label}` }).click();
    const dialog = page.getByRole("dialog", { name: `Mở lại ${label}?` });
    await dialog.getByRole("button", { name: "Mở lại" }).click();
    await expect(page.getByText("Đã mở lại.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: `Chốt lương ${label}` })).toBeVisible();
  });

  test("HV không mở được trang lương", async ({ page }) => {
    await signInFully(page, student);
    for (const path of [page1, `/tai-khoan/luong?thang=${key}`]) {
      await page.goto(path);
      await expect(
        page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
      ).toBeVisible();
    }
  });
});
