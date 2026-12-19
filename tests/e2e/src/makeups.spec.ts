/**
 * [VI] E2E học bù (mục R, G2-20): HV lớp A vắng có phép hôm qua; Giáo vụ mở "Học bù", thấy lượt vắng kèm buổi cùng bài
 *      của lớp B, bấm "Xếp vào buổi này" (1 chạm) thì lượt bù được ghi, HV thành khách của buổi; HV mở buổi đó thấy
 *      "Bạn học bù buổi này"; phiếu điểm danh lớp B có HV kèm "Học bù". Chủ TT sửa được "Quy định học vụ", Giáo vụ chỉ
 *      xem, GV gặp 404.
 * [EN] Make-up E2E (section R, G2-20): a class-A student was excused yesterday; staff open "Make-ups", see the absence
 *      with class B's same lesson, tap "Book this session" and the booking is written with the student as a guest;
 *      the student opens that session and sees "You make up this session"; class B's sheet lists them as a make-up.
 *      The owner can edit "Academic policy", staff read it only, teachers get a 404.
 * @req R, 3E, 3F, 7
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
const DAY = 24 * HOUR;

/** [VI] 18:30 giờ VN, cách hôm nay `days` ngày. / [EN] 18:30 Vietnam time, `days` from today. */
function evening(days: number): number {
  const vnToday = new Date(Date.now() + 7 * HOUR).toISOString().slice(0, 10);
  return Date.parse(`${vnToday}T00:00:00Z`) - 7 * HOUR + 18.5 * HOUR + days * DAY;
}

test.describe("học bù / make-ups", () => {
  let staff: TwoFactorAccount;
  let owner: TwoFactorAccount;
  let teacher: TestAccount;
  let learner: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const studentName = `Phạm Học Bù ${suffix}`;
  const classA = `Bù A ${suffix}`;
  const classB = `Bù B ${suffix}`;
  let studentId = "";
  let targetId = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "bu-staff");
    owner = await createAdminAccount(project, "bu-owner", "OWNER");
    teacher = await createTestAccount({ project, name: "bu-gv", role: "TEACHER", onboarded: true });
    learner = await createTestAccount({ project, name: "bu-hv", role: "STUDENT", onboarded: true });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Thầy Bù ${suffix}` },
      })
    ).id;
    studentId = (
      await db.student.create({
        data: {
          userId: learner.userId,
          code: `HB${suffix}`,
          fullName: studentName,
          dateOfBirth: new Date(Date.UTC(2001, 4, 20)),
          status: "STUDYING",
        },
      })
    ).id;
    const courseId = (
      await db.course.create({
        data: {
          code: `HB-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa học bù ${suffix}`,
          sessionCount: 4,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(new Date(evening(-1) + 7 * HOUR).toISOString().slice(0, 10));
    const makeClass = async (name: string, room: string) =>
      (
        await db.class.create({
          data: {
            branchId: branch.id,
            courseId,
            name,
            mode: "OFFLINE",
            room,
            startsOn: startDay,
            endsOn: new Date(startDay.getTime() + 60 * DAY),
            minStudents: 1,
            maxStudents: 10,
            enrolledCount: name === classA ? 1 : 0,
            tuitionVnd: 2_000_000,
            status: "ACTIVE",
            openedOn: startDay,
            createdById: staff.userId,
          },
        })
      ).id;
    const roomA = `P.BA${suffix}`;
    const roomB = `P.BB${suffix}`;
    const a = await makeClass(classA, roomA);
    const b = await makeClass(classB, roomB);
    await db.enrollment.create({ data: { classId: a, studentId, joinedOn: startDay } });
    const session = (classId: string, room: string, lessonNo: number, startsAt: number) =>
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
    // [VI] Lớp A bài 1 hôm qua (HV vắng có phép); lớp B bài 1 sau 3 ngày. / [EN] A lesson 1 yesterday; B lesson 1 in 3 days.
    const absent = await session(a, roomA, 1, evening(-1));
    targetId = (await session(b, roomB, 1, evening(3))).id;
    await session(b, roomB, 2, evening(5));
    await db.attendanceRecord.create({
      data: {
        sessionId: absent.id,
        studentId,
        status: "EXCUSED",
        recordedById: staff.userId,
        recordedAt: new Date(),
      },
    });
  });

  test("Giáo vụ xếp học bù 1 chạm; HV thấy buổi bù, phiếu điểm danh lớp kia có HV", async ({
    page,
  }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/hoc-bu");
    await expect(page.getByRole("heading", { level: 1, name: "Học bù" })).toBeVisible();
    const row = page
      .getByTestId("makeup-queue")
      .getByRole("listitem")
      .filter({ hasText: studentName })
      .first();
    await expect(row).toContainText("Vắng có phép");
    await expect(row).toContainText(classB);
    await row
      .getByRole("button", { name: new RegExp(`^Xếp học bù: ${studentName} vào ${classB}`) })
      .click();
    await expect(page).toHaveURL(/xong=xep/);
    await expect(page.getByText(/^Đã xếp học bù\./)).toBeVisible();
    await expect(page.getByTestId("makeup-booked")).toContainText(studentName);

    const db = testDb();
    const booking = await db.makeupBooking.findFirstOrThrow({
      where: { studentId, status: "SCHEDULED" },
    });
    expect(booking.targetSessionId).toBe(targetId);
    expect(await db.sessionGuest.count({ where: { sessionId: targetId, studentId } })).toBe(1);

    await page.goto(`/lich-hoc/${targetId}/diem-danh`);
    await expect(page.getByText(studentName)).toBeVisible();
    await expect(page.getByText(/· Học bù/)).toBeVisible();
  });

  test("HV mở buổi học bù và thấy nhãn", async ({ page }) => {
    await signInFully(page, learner);
    await page.goto(`/lich-hoc/${targetId}`);
    await expect(page.getByText("Bạn học bù buổi này")).toBeVisible();
    await expect(page.getByText(classB).first()).toBeVisible();
  });

  test("Chủ TT sửa được quy định học vụ, Giáo vụ chỉ xem, GV gặp 404", async ({ browser }) => {
    const ownerPage = await browser.newPage();
    await signInFully(ownerPage, owner);
    await ownerPage.goto("/quan-tri/quy-dinh-hoc-vu");
    await expect(
      ownerPage.getByRole("heading", { level: 1, name: "Quy định học vụ" }),
    ).toBeVisible();
    await expect(ownerPage.getByRole("button", { name: "Lưu quy định" })).toBeVisible();
    await expect(ownerPage.getByLabel("Số buổi học bù tối đa mỗi lớp")).toBeEnabled();
    await ownerPage.close();

    const staffPage = await browser.newPage();
    await signInFully(staffPage, staff);
    await staffPage.goto("/quan-tri/quy-dinh-hoc-vu");
    await expect(staffPage.getByLabel("Số buổi học bù tối đa mỗi lớp")).toBeDisabled();
    await expect(staffPage.getByRole("button", { name: "Lưu quy định" })).toHaveCount(0);
    await staffPage.close();

    const teacherPage = await browser.newPage();
    await signInFully(teacherPage, teacher);
    await teacherPage.goto("/quan-tri/hoc-bu");
    await expect(
      teacherPage.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    await teacherPage.close();
  });
});
