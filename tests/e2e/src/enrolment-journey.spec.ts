/**
 * [VI] E2E trọn hành trình tuyển sinh (mục Q, G2B-08): Giáo vụ thêm lead qua form, gắn lead vào buổi học thử sắp tới;
 *      tới giờ học, GV ghi nhận xét (lead tự sang "Đã test/học thử"); Giáo vụ đăng ký học, xếp lớp, nhận mã HV và mật
 *      khẩu tạm; tác vụ nền sinh khoản học phí; HV mới đăng nhập lần đầu bằng mật khẩu tạm, đặt mật khẩu mới, đồng ý
 *      điều khoản và thấy khoản cần đóng ở trang Học phí.
 * [EN] Full enrolment journey E2E (section Q, G2B-08): staff add a lead through the form and book it into an upcoming
 *      trial lesson; at lesson time the teacher writes feedback (the lead moves to "Tested/trial" on its own); staff
 *      enrol it into a class and get the student code and temporary password; the background job bills the tuition;
 *      the new student signs in for the first time with the temporary password, sets a new one, accepts the terms and
 *      sees the amount due on the Tuition page.
 * @req Q, 13, I.3
 */
import { expect, test } from "@playwright/test";
import { createChargeConsumer } from "@ttt/domain/tuition";
import { randomInt } from "node:crypto";
import {
  createAdminAccount,
  createTestAccount,
  testDb,
  testPassword,
  testUsername,
  type TestAccount,
  type TwoFactorAccount,
} from "./support/accounts";
import { signInFully, submitAndSettle, submitSignIn } from "./support/ui";

test.describe.configure({ mode: "serial" });

const HOUR = 3_600_000;

test.describe("hành trình tuyển sinh / enrolment journey", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let sessionId = "";
  let leadId = "";
  let studentUsername = "";
  let temporaryPassword = "";
  const suffix = String(randomInt(1000, 9999));
  const leadName = `Trịnh Hành Trình ${suffix}`;
  const phone = `09${String(randomInt(10_000_000, 99_999_999))}`;
  const className = `Lớp hành trình ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "hj-staff");
    teacher = await createTestAccount({ project, name: "hj-gv", role: "TEACHER", onboarded: true });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: {
          userId: teacher.userId,
          branchId: branch.id,
          fullName: `Thầy Hành trình ${suffix}`,
        },
      })
    ).id;
    const courseId = (
      await db.course.create({
        data: {
          code: `HJ-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa hành trình ${suffix}`,
          level: "HSK2",
          sessionCount: 24,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(
      `${new Date(Date.now() - 14 * 24 * HOUR).toISOString().slice(0, 10)}T00:00:00Z`,
    );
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
    const startsAt = Date.now() + 2 * 24 * HOUR;
    sessionId = (
      await db.classSession.create({
        data: {
          classId,
          lessonNo: 5,
          startsAt: new Date(startsAt),
          endsAt: new Date(startsAt + 90 * 60_000),
          teacherId,
          online: true,
          createdById: staff.userId,
        },
      })
    ).id;
  });

  test("Giáo vụ thêm lead và gắn buổi học thử", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/tuyen-sinh");
    await page.getByRole("link", { name: "Thêm lead" }).click();
    await page.getByLabel("Họ và tên", { exact: true }).fill(leadName);
    await page.getByLabel("Số điện thoại", { exact: true }).fill(phone);
    await page.getByLabel("Biết trung tâm qua").selectOption({ label: "Facebook" });
    await page.getByLabel("Muốn học để").selectOption({ label: "Thi HSK" });
    await page.getByLabel("Đồng ý qua điện thoại").check();
    await page.getByRole("button", { name: "Thêm lead" }).click();
    await expect(page).toHaveURL(/\/quan-tri\/tuyen-sinh\/[0-9a-f-]{36}\?xong=da-them$/);
    leadId = /tuyen-sinh\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? "";

    const trial = page.getByRole("region", { name: "Học thử" });
    const select = trial.getByLabel("Buổi học thử");
    const option = select.locator("option", { hasText: `${className} · Bài 5` });
    await select.selectOption({ value: (await option.getAttribute("value")) ?? "" });
    await trial.getByRole("button", { name: "Gắn học thử" }).click();
    await expect(trial.getByText("Đã hẹn học thử")).toBeVisible();
  });

  test("Tới giờ học, GV ghi nhận xét người học thử", async ({ page }) => {
    // [VI] Giả lập thời gian trôi: buổi đã hẹn bắt đầu cách đây 20 phút (chỉ gắn được buổi chưa bắt đầu, chỉ ghi được
    //      nhận xét từ giờ vào lớp).
    // [EN] Simulate time passing: the booked lesson started 20 minutes ago (only future lessons can be booked, and
    //      feedback opens at lesson time).
    const startsAt = Date.now() - 20 * 60_000;
    await testDb().classSession.update({
      where: { id: sessionId },
      data: { startsAt: new Date(startsAt), endsAt: new Date(startsAt + 90 * 60_000) },
    });
    await signInFully(page, teacher);
    await page.goto(`/lich-hoc/${sessionId}/diem-danh`);
    const block = page.getByRole("region", { name: "Người học thử (1)" });
    await expect(block.getByText(leadName)).toBeVisible();
    await block.getByRole("textbox", { name: "Nhận xét" }).fill("Nghe tốt, nên vào lớp HSK 2.");
    await block.getByRole("button", { name: "Lưu nhận xét" }).click();
    await expect(block.getByText("Có đến học thử")).toBeVisible();
    const lead = await testDb().lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("TRIED");
  });

  test("Giáo vụ đăng ký học và tác vụ nền sinh khoản học phí", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/tuyen-sinh/${leadId}`);
    await expect(
      page.getByRole("region", { name: "Học thử" }).getByText("Nghe tốt, nên vào lớp HSK 2."),
    ).toBeVisible();
    const block = page.getByRole("region", { name: "Đăng ký học" });
    await block.getByLabel("Ngày sinh").fill("1999-03-14");
    studentUsername = testUsername(test.info().project.name, "hj-moi");
    await block.getByLabel("Tên đăng nhập").fill(studentUsername);
    const select = block.getByLabel("Xếp vào lớp");
    const option = select.locator("option", { hasText: className });
    await select.selectOption({ value: (await option.getAttribute("value")) ?? "" });
    await block.getByRole("button", { name: "Đăng ký học" }).click();
    await expect(block.getByRole("heading", { name: /^Đã đăng ký học · Mã HV / })).toBeVisible();
    temporaryPassword = (
      (await block
        .getByText("Mật khẩu tạm", { exact: true })
        .locator("xpath=following-sibling::dd")
        .textContent()) ?? ""
    ).trim();
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(8);

    // [VI] E2E không chạy worker: phát đúng sự kiện "HV vào lớp" cho consumer học phí như worker làm.
    // [EN] E2E runs no worker: hand the "joined class" event to the tuition consumer, as the worker would.
    const db = testDb();
    const student = await db.student.findFirstOrThrow({
      where: { user: { username: studentUsername } },
      include: { enrollments: true },
    });
    const enrollmentId = student.enrollments[0]?.id ?? "";
    const row = await db.outbox.findFirstOrThrow({
      where: { type: "enrollment.added", aggregateId: enrollmentId },
    });
    const event = {
      eventId: row.eventId,
      type: "enrollment.added",
      version: row.version,
      aggregateId: row.aggregateId,
      occurredAt: row.occurredAt.toISOString(),
      actor: { kind: row.actorKind, id: row.actorId },
      correlationId: row.correlationId,
      payload: row.payload,
    } as unknown as Parameters<typeof createChargeConsumer.handle>[1];
    await db.$transaction((tx) => createChargeConsumer.handle(tx, event));
    const charge = await db.charge.findFirstOrThrow({ where: { enrollmentId } });
    expect(charge.amountVnd).toBeGreaterThan(0);
  });

  test("HV mới đăng nhập lần đầu và thấy học phí cần đóng", async ({ page }) => {
    await submitSignIn(page, studentUsername, temporaryPassword);
    await expect(page).toHaveURL(/\/bat-dau/);
    const newPassword = testPassword();
    await page.getByLabel("Mật khẩu tạm", { exact: true }).fill(temporaryPassword);
    await page.getByLabel("Mật khẩu mới", { exact: true }).fill(newPassword);
    await page.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill(newPassword);
    await submitAndSettle(page, () =>
      page.getByRole("button", { name: "Lưu mật khẩu mới" }).click(),
    );
    await page.getByRole("checkbox", { name: /Tôi đã đọc và đồng ý/ }).check();
    await submitAndSettle(page, () =>
      page.getByRole("button", { name: "Đồng ý và bắt đầu" }).click(),
    );
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/hoc-phi");
    const due = page.getByRole("region", { name: "Cần đóng" });
    await expect(due.getByText("Cần đóng")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Các khoản theo lớp" })).toBeVisible();
    await expect(page.getByText(className).first()).toBeVisible();
  });
});
