/**
 * [VI] E2E điểm danh (3F, G2-06): GV thấy buổi dạy hôm nay trên trang chủ kèm nút "Điểm danh"; điểm danh buổi hôm qua
 *      (mặc định có mặt, chỉ chạm người vắng/muộn, thanh dưới đếm "x/N có mặt"); Giáo vụ thấy buổi đó trong "Xác nhận
 *      buổi dạy", buổi GV chưa điểm danh không chọn được; xác nhận xong thì GV không sửa được nữa; Giáo vụ bỏ xác nhận
 *      thì GV sửa lại được. HV thấy trạng thái của mình ở trang buổi, tỷ lệ chuyên cần ở "Lớp của tôi", và gặp 404 ở
 *      trang điểm danh cả lớp.
 * [EN] Attendance E2E (3F, G2-06): teachers see today's session on the home page with an "Attendance" button; they
 *      mark yesterday's session (present by default, tap only absent/late students, the bar counts "x/N present");
 *      staff see it under "Confirm sessions", while a session without attendance cannot be picked; once confirmed the
 *      teacher can no longer edit; unconfirming lets the teacher edit again. Students see their own mark on the session
 *      page, their rate under "My classes", and get a 404 on the class attendance page.
 * @req 3F, 3J, 7
 */
import { expect, test, type Page } from "@playwright/test";
import { randomInt } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully, submitAndSettle } from "./support/ui";

// [VI] Các bước nối tiếp nhau trên cùng một lớp. / [EN] Steps build on the same class.
test.describe.configure({ mode: "serial" });

const HOUR = 3_600_000;

/** [VI] Nửa đêm hôm nay theo giờ VN (dạng UTC). / [EN] Today's Vietnam midnight (as UTC). */
function vnMidnight(now: Date): Date {
  const local = new Date(now.getTime() + 7 * HOUR);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 7 * HOUR,
  );
}

/** [VI] Nhóm nút điểm danh của một HV. / [EN] A student's attendance radio group. */
const marksOf = (page: Page, name: string) =>
  page.getByRole("group", { name: `Điểm danh ${name}` });

/**
 * [VI] Chọn trạng thái cho một HV: cuộn dòng ra giữa màn hình (khỏi bị thanh "Lưu" che) rồi chạm vào nút.
 * [EN] Picks a student's mark: scrolls the row to the middle (clear of the sticky "Save" bar), then taps the button.
 */
async function mark(page: Page, name: string, label: string) {
  const group = marksOf(page, name);
  await group.evaluate((node) => {
    node.scrollIntoView({ block: "center" });
  });
  await group.locator("label", { has: page.getByRole("radio", { name: label }) }).click();
}

test.describe("điểm danh / attendance", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let learner: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const className = `Điểm danh ${suffix}`;
  const names = [`Vũ Thị An ${suffix}`, `Lê Văn Bình ${suffix}`, `Phạm Chi ${suffix}`];
  let yesterday = "";
  let today = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "dd-staff");
    teacher = await createTestAccount({ project, name: "dd-gv", role: "TEACHER", onboarded: true });
    const students = [
      await createTestAccount({ project, name: "dd-hv1", role: "STUDENT", onboarded: true }),
      await createTestAccount({ project, name: "dd-hv2", role: "STUDENT", onboarded: true }),
      await createTestAccount({ project, name: "dd-hv3", role: "STUDENT", onboarded: true }),
    ];
    learner = students[0] as TestAccount;
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Điểm danh ${suffix}` },
      })
    ).id;
    const studentIds = [];
    for (const [index, account] of students.entries()) {
      studentIds.push(
        (
          await db.student.create({
            data: {
              userId: account.userId,
              code: `DD${suffix}${String(index)}`,
              fullName: names[index] ?? "HV",
              dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
              status: "STUDYING",
            },
          })
        ).id,
      );
    }
    const courseId = (
      await db.course.create({
        data: {
          code: `DD-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa điểm danh ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const midnight = vnMidnight(new Date());
    const startDay = new Date(midnight.getTime() + 7 * HOUR - 10 * 24 * HOUR);
    const room = `P.DD${suffix}`;
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "OFFLINE",
          room,
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * 24 * HOUR),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 3,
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
    for (const studentId of studentIds) {
      await db.enrollment.create({ data: { classId, studentId, joinedOn: startDay } });
    }
    // [VI] Buổi 2 ngày trước (chưa điểm danh), hôm qua 18:30 (đã kết thúc), hôm nay vừa bắt đầu.
    // [EN] A session 2 days ago (no attendance), yesterday 18:30 (ended), and one that just started today.
    const session = (lessonNo: number, startsAt: number) =>
      db.classSession.create({
        data: {
          classId,
          lessonNo,
          startsAt: new Date(startsAt),
          endsAt: new Date(startsAt + 90 * 60_000),
          teacherId,
          online: false,
          room,
          roomKey: room.toLowerCase(),
          createdById: staff.userId,
        },
      });
    await session(1, midnight.getTime() - 2 * 24 * HOUR + 18.5 * HOUR);
    yesterday = (await session(2, midnight.getTime() - 24 * HOUR + 18.5 * HOUR)).id;
    today = (await session(3, Math.max(Date.now() - 10 * 60_000, midnight.getTime() + 60_000))).id;
  });

  test("GV thấy buổi hôm nay và điểm danh buổi hôm qua", async ({ page }) => {
    await signInFully(page, teacher);
    const todayBox = page.getByRole("region", { name: "Buổi dạy hôm nay" });
    await expect(todayBox).toContainText(className);
    await expect(todayBox.getByRole("link", { name: "Điểm danh" })).toHaveAttribute(
      "href",
      `/lich-hoc/${today}/diem-danh`,
    );

    await page.goto(`/lich-hoc/${yesterday}/diem-danh`);
    await expect(page.getByRole("heading", { level: 1, name: "Điểm danh" })).toBeVisible();
    await expect(page.getByText("3/3 có mặt")).toBeVisible();
    await mark(page, names[0] ?? "", "Đi muộn");
    await mark(page, names[1] ?? "", "Vắng không phép");
    await expect(page.getByText("2/3 có mặt")).toBeVisible();
    await expect(page.getByText("1 muộn · 1 vắng")).toBeVisible();
    await page.getByRole("button", { name: "Lưu điểm danh" }).click();
    await expect(page.getByText("Đã lưu điểm danh.")).toBeVisible();
    await expect(
      marksOf(page, names[1] ?? "").getByRole("radio", { name: "Vắng không phép" }),
    ).toBeChecked();

    const records = await testDb().attendanceRecord.findMany({
      where: { sessionId: yesterday },
      select: { status: true },
    });
    expect(records.map((r) => r.status).sort()).toEqual(["ABSENT", "LATE", "PRESENT"]);
  });

  test("Giáo vụ xác nhận buổi đã điểm danh; buổi chưa điểm danh không chọn được", async ({
    page,
  }) => {
    await signInFully(page, staff);
    // [VI] G2-10: trang chủ có thẻ việc "Xác nhận buổi dạy" với nút đi thẳng tới hàng chờ.
    // [EN] G2-10: the home page has a "Confirm sessions" task card whose button goes to the queue.
    const today = page.getByTestId("home-today");
    await expect(today).toContainText("Xác nhận buổi dạy");
    await expect(today.getByRole("link", { name: /^Xác nhận/ })).toHaveAttribute(
      "href",
      "/quan-tri/xac-nhan-buoi",
    );
    await page.goto("/quan-tri/xac-nhan-buoi");
    await expect(page.getByRole("heading", { level: 1, name: "Xác nhận buổi dạy" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: `Chọn ${className} bài 2` })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: `Chọn ${className} bài 1` })).toBeDisabled();
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: className })
        .filter({ hasText: "GV chưa điểm danh" }),
    ).toHaveCount(1);

    // [VI] Chỉ xác nhận buổi của lớp này (bỏ chọn buổi của dữ liệu khác nếu có). / [EN] Only this class's session.
    for (const box of await page.locator('input[name="sessionId"]').all()) {
      if ((await box.getAttribute("value")) !== yesterday && (await box.isChecked())) {
        await box.uncheck();
      }
    }
    const confirm = page.getByRole("button", { name: "Xác nhận 1 buổi" });
    await expect(confirm).toBeEnabled();
    await submitAndSettle(page, () => confirm.click());
    await expect(page.getByText("Đã xác nhận 1 buổi.")).toBeVisible();
    const sheet = await testDb().attendanceSheet.findUniqueOrThrow({
      where: { sessionId: yesterday },
    });
    expect(sheet.confirmedAt).not.toBeNull();
    expect(sheet.teacherId).not.toBeNull();

    await page.getByRole("link", { name: /Đã xác nhận \(30 ngày\)/ }).click();
    await expect(
      page.getByRole("listitem").filter({ hasText: className }).filter({ hasText: "Bài 2" }),
    ).toBeVisible();
  });

  test("đã xác nhận thì GV không sửa được; bỏ xác nhận thì sửa lại được", async ({ browser }) => {
    const teacherPage = await (await browser.newContext()).newPage();
    await signInFully(teacherPage, teacher);
    await teacherPage.goto(`/lich-hoc/${yesterday}/diem-danh`);
    await expect(teacherPage.getByText(/^Đã xác nhận lúc/)).toBeVisible();
    await expect(teacherPage.getByRole("button", { name: "Lưu điểm danh" })).toHaveCount(0);
    await expect(teacherPage.getByText("Vắng không phép")).toBeVisible();

    const staffPage = await (await browser.newContext()).newPage();
    await signInFully(staffPage, staff);
    await staffPage.goto(`/lich-hoc/${yesterday}/diem-danh`);
    await staffPage.getByRole("button", { name: "Bỏ xác nhận" }).click();
    await staffPage.getByRole("dialog").getByRole("button", { name: "Bỏ xác nhận" }).click();
    await expect(staffPage.getByText(/^Đã bỏ xác nhận/)).toBeVisible();

    await teacherPage.reload();
    await expect(teacherPage.getByRole("button", { name: "Lưu điểm danh" })).toBeVisible();
  });

  test("HV thấy điểm danh và chuyên cần của mình, không xem được cả lớp", async ({ page }) => {
    await signInFully(page, learner);
    await page.goto(`/lich-hoc/${yesterday}`);
    await expect(page.getByRole("region", { name: "Điểm danh của bạn" })).toContainText("Đi muộn");

    await page.goto("/lop-cua-toi");
    const rate = page.getByRole("region", { name: "Chuyên cần của bạn" });
    await expect(rate).toContainText("100%");
    await expect(rate).toContainText("1/1 buổi có mặt · 1 muộn");

    await page.goto(`/lich-hoc/${yesterday}/diem-danh`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
