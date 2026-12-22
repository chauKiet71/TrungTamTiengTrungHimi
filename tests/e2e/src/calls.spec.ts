/**
 * [VI] E2E gọi video (4P, G4-02..05) với LiveKit thật và camera/mic giả của Chrome: HV không tự mở được phòng; GV mở phòng
 *      trong khung giờ, HV vào; hai bên thấy hình của nhau đang chạy; chat trong phòng che số điện thoại; GV tắt mic HV;
 *      webhook của LiveKit ghi giờ vào; GV kết thúc thì HV bị đưa ra. Buổi ngoài khung giờ thì không mở được. Webhook chỉ
 *      tới khi WEB_PORT trong Compose trùng cổng web đang chạy.
 * [EN] Video call E2E (4P, G4-02..05) against a real LiveKit with Chrome's fake camera/mic: students cannot open the
 *      room; the teacher opens it within the window and the student joins; each sees the other's moving video; in-room
 *      chat masks phone numbers; the teacher mutes the student; the LiveKit webhook logs joins; ending the class puts
 *      the student out. A session outside its window cannot be opened. Webhooks only arrive when Compose's WEB_PORT
 *      matches the running web port.
 * @req 4P, 6, 7
 * @see implementation-plan G4-02, G4-03, G4-04, G4-05
 */
import { expect, test, type Page } from "@playwright/test";
import { randomInt } from "node:crypto";
import { createTestAccount, testDb, type TestAccount } from "./support/accounts";
import { signInFully } from "./support/ui";

// [VI] Camera và mic giả, tự cho phép. / [EN] Fake camera and mic, permission granted automatically.
test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
});

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** [VI] Ô của một người trong lưới phòng học. / [EN] One person's tile in the room grid. */
const tileOf = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Người trong phòng" })
    .getByRole("listitem")
    .filter({ hasText: name });

/** [VI] Chờ hình của một người thật sự chạy (có kích thước, thời gian tăng). / [EN] Waits until a person's video really plays. */
async function expectMovingVideo(page: Page, name: string): Promise<void> {
  const video = tileOf(page, name).locator("video");
  await expect(video).toBeVisible();
  const clock = () =>
    video.evaluate((node: HTMLVideoElement) => (node.videoWidth > 0 ? node.currentTime : 0));
  await expect.poll(clock).toBeGreaterThan(0);
  const before = await clock();
  await expect.poll(clock).toBeGreaterThan(before);
}

test.describe("gọi video / video calls", () => {
  let teacher: TestAccount;
  let student: TestAccount;
  let classId = "";
  let now = "";
  let later = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const suffix = String(randomInt(1000, 9999));
    const db = testDb();
    teacher = await createTestAccount({
      project,
      name: "goi-gv",
      role: "TEACHER",
      onboarded: true,
    });
    student = await createTestAccount({
      project,
      name: "goi-hv",
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const { id: teacherId } = await db.teacher.create({
      data: { userId: teacher.userId, branchId: branch.id, fullName: teacher.displayName },
    });
    const { id: studentId } = await db.student.create({
      data: {
        userId: student.userId,
        code: `GV${suffix}`,
        fullName: student.displayName,
        dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
        status: "STUDYING",
      },
    });
    const { id: courseId } = await db.course.create({
      data: {
        code: `GV-${project === "phone" ? "P" : "D"}${suffix}`,
        name: `Khóa gọi video ${suffix}`,
        sessionCount: 10,
        sessionMinutes: 60,
        createdById: teacher.userId,
      },
    });
    const startDay = new Date(Date.now() - 10 * DAY);
    classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: `Gọi video ${suffix}`,
          mode: "ONLINE",
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 1,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          openedOn: startDay,
          createdById: teacher.userId,
        },
      })
    ).id;
    await db.classTeacher.create({
      data: { classId, teacherId, assignedAt: startDay, assignedById: teacher.userId },
    });
    await db.enrollment.create({ data: { classId, studentId, joinedOn: startDay } });
    const session = async (lessonNo: number, startsAt: number) =>
      (
        await db.classSession.create({
          data: {
            classId,
            lessonNo,
            startsAt: new Date(startsAt),
            endsAt: new Date(startsAt + 60 * MINUTE),
            teacherId,
            online: true,
            createdById: teacher.userId,
          },
        })
      ).id;
    now = await session(1, Date.now() - 5 * MINUTE);
    later = await session(2, Date.now() + 3 * 60 * MINUTE);
  });

  // [VI] Phòng gọi không nối khóa ngoại tới lớp nên dọn ở đây. / [EN] Call rooms have no foreign key to classes; clean up here.
  test.afterAll(async () => {
    if (!classId) return;
    const db = testDb();
    const rooms = await db.callRoom.findMany({ where: { classId }, select: { id: true } });
    const roomIds = rooms.map((room) => room.id);
    await db.callParticipantLog.deleteMany({ where: { roomId: { in: roomIds } } });
    await db.outbox.deleteMany({ where: { aggregateId: { in: roomIds } } });
    await db.callRoom.deleteMany({ where: { id: { in: roomIds } } });
  });

  test("GV mở phòng, HV vào, hai bên thấy nhau; chat che số; tắt mic; kết thúc", async ({
    browser,
  }) => {
    const teacherPage = await (await browser.newContext()).newPage();
    const studentPage = await (await browser.newContext()).newPage();
    await signInFully(teacherPage, teacher);
    await signInFully(studentPage, student);

    // [VI] HV chưa vào được khi GV chưa mở phòng. / [EN] The student cannot enter before the teacher opens the room.
    await studentPage.goto(`/lich-hoc/${now}`);
    const studentCard = studentPage.getByRole("region", { name: "Học trực tuyến" });
    await expect(studentCard).toBeVisible();
    await expect(studentCard.getByRole("button", { name: "Mở phòng học" })).toHaveCount(0);
    await expect(studentCard.getByRole("link", { name: "Vào phòng học" })).toHaveCount(0);

    await teacherPage.goto(`/lich-hoc/${now}`);
    await teacherPage.getByRole("button", { name: "Mở phòng học" }).click();
    // [VI] Lần đầu mở, máy chủ dev biên dịch trang phòng học khá lâu. / [EN] The dev server compiles this page on first visit.
    await expect(teacherPage).toHaveURL(/\/phong-hoc$/, { timeout: 90_000 });
    await expect(teacherPage.getByText("1 người trong phòng")).toBeVisible();

    await studentPage.reload();
    await studentCard.getByRole("link", { name: "Vào phòng học" }).click();
    await expect(studentPage.getByText("2 người trong phòng")).toBeVisible();
    await expect(teacherPage.getByText("2 người trong phòng")).toBeVisible();
    await expectMovingVideo(studentPage, teacher.displayName);
    await expectMovingVideo(teacherPage, student.displayName);

    // [VI] HV gửi số điện thoại: GV chỉ thấy bản đã che. / [EN] The student sends a phone number: the teacher sees it masked.
    await studentPage.getByPlaceholder("Nhập tin nhắn…").fill("Gọi em số 0912345678 nhé");
    await studentPage.getByRole("button", { name: "Gửi", exact: true }).click();
    await expect(studentPage.getByText(/Hệ thống đã ẩn thông tin liên lạc/)).toBeVisible();
    const teacherChat = teacherPage.getByRole("log", { name: "Tin nhắn Chat trong lớp" });
    await expect(teacherChat).toContainText("Gọi em số");
    await expect(teacherChat).not.toContainText("0912345678");

    await teacherPage.getByRole("button", { name: `Tắt mic của ${student.displayName}` }).click();
    await expect(
      studentPage
        .getByRole("toolbar", { name: "Điều khiển cuộc gọi" })
        .getByRole("button", { name: "Bật mic" }),
    ).toBeVisible();

    // [VI] LiveKit báo giờ vào của cả hai qua webhook. / [EN] LiveKit reports both joins through the webhook.
    await expect
      .poll(async () => {
        const logs = await testDb().callParticipantLog.findMany({
          where: { room: { classId }, event: "JOINED" },
          select: { userId: true },
        });
        return [...new Set(logs.map((log) => log.userId))].sort();
      })
      .toEqual([teacher.userId, student.userId].sort());

    await teacherPage.getByRole("button", { name: "Kết thúc buổi học" }).click();
    await expect(studentPage.getByText("Phòng học đã đóng.")).toBeVisible();
    await expect(teacherPage).toHaveURL(new RegExp(`/lich-hoc/${now}(\\?|$)`));
  });

  test("buổi chưa tới giờ thì GV không mở được phòng", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto(`/lich-hoc/${later}`);
    await expect(page.getByRole("region", { name: "Học trực tuyến" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mở phòng học" })).toHaveCount(0);
  });
});
