/**
 * [VI] E2E lịch nghỉ lễ (mục S, G2-19): Giáo vụ thêm ngày nghỉ riêng trùng một buổi học, thấy buổi đó ở "Buổi học rơi
 *      vào ngày nghỉ" kèm giờ đề xuất nối cuối khóa và thẻ việc trên trang chủ; bấm "Dời theo đề xuất" thì buổi đổi
 *      giờ, sự kiện `session.rescheduled` có cause `holiday`; xóa ngày nghỉ qua hộp hỏi lại. GV gặp 404.
 * [EN] Holiday E2E (section S, G2-19): staff add a custom day off on a session day, see the session under "Sessions on
 *      days off" with an append-to-the-end suggestion and a home task card; "Move as suggested" moves it and emits
 *      `session.rescheduled` with cause `holiday`; removing the day off goes through a confirmation. Teachers get 404.
 * @req S, 3E, 7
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

/** [VI] "YYYY-MM-DD" theo giờ VN của một thời điểm. / [EN] The Vietnam-time "YYYY-MM-DD" of an instant. */
const vnIso = (at: number) => new Date(at + 7 * HOUR).toISOString().slice(0, 10);
/** [VI] 18:30 giờ VN của ngày "YYYY-MM-DD". / [EN] 18:30 Vietnam time on a day. */
const evening = (iso: string) => Date.parse(`${iso}T00:00:00Z`) - 7 * HOUR + 18.5 * HOUR;

test.describe("lịch nghỉ lễ / holidays", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const className = `Nghỉ lễ ${suffix}`;
  const holidayName = `Nghỉ thử ${suffix}`;
  let offDay = "";
  let sessionId = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "nghi-staff");
    teacher = await createTestAccount({
      project,
      name: "nghi-gv",
      role: "TEACHER",
      onboarded: true,
    });
    // [VI] Mỗi dự án một ngày riêng (cách 40–90 ngày), tránh ngày đã là ngày nghỉ.
    // [EN] One day per project (40–90 days out), skipping days that are already off.
    const base = Date.now() + (project === "phone" ? 61 : 40) * DAY;
    for (let step = 0; step < 20 && !offDay; step += 1) {
      const candidate = vnIso(base + step * DAY);
      const taken = await db.holiday.findUnique({
        where: { day: new Date(`${candidate}T00:00:00Z`) },
      });
      if (!taken) offDay = candidate;
    }
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Nghỉ ${suffix}` },
      })
    ).id;
    const courseId = (
      await db.course.create({
        data: {
          code: `NL-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa nghỉ lễ ${suffix}`,
          sessionCount: 3,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(`${offDay}T00:00:00Z`);
    const room = `P.NL${suffix}`;
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "OFFLINE",
          room,
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 60 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 0,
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
    // [VI] 3 buổi hằng tuần, buổi 1 đúng ngày nghỉ. / [EN] 3 weekly sessions, the first on the day off.
    for (const lessonNo of [1, 2, 3]) {
      const startsAt = evening(offDay) + (lessonNo - 1) * 7 * DAY;
      const row = await db.classSession.create({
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
      if (lessonNo === 1) sessionId = row.id;
    }
  });

  test("Giáo vụ thêm ngày nghỉ, thấy buổi bị ảnh hưởng và dời theo đề xuất", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/ngay-nghi");
    await expect(page.getByRole("heading", { level: 1, name: "Ngày nghỉ" })).toBeVisible();
    await expect(page.getByTestId("holiday-suggestions")).toBeVisible();

    const form = page.getByRole("form", { name: "Thêm ngày nghỉ riêng" });
    await form.getByLabel("Ngày", { exact: true }).fill(offDay);
    await form.getByLabel("Tên ngày nghỉ").fill(holidayName);
    await form.getByRole("button", { name: "Thêm ngày nghỉ" }).click();
    await expect(page).toHaveURL(/xong=them/);
    await expect(page.getByText(/^Đã thêm ngày nghỉ\./)).toBeVisible();

    const impacts = page.getByTestId("holiday-impacts");
    const row = impacts.getByRole("listitem").filter({ hasText: className });
    await expect(row).toContainText(holidayName);
    // [VI] Buổi cuối ở tuần thứ 3, nên đề xuất là tuần thứ 4 cùng giờ. / [EN] Last is week 3, so week 4, same time.
    const expected = vnIso(evening(offDay) + 21 * DAY);
    await expect(row).toContainText(
      `${expected.slice(8, 10)}/${expected.slice(5, 7)}/${expected.slice(0, 4)} · 18:30–20:00`,
    );

    // [VI] Trang chủ có thẻ việc dẫn tới trang ngày nghỉ. / [EN] The home page has a task card to the page.
    await page.goto("/");
    const today = page.getByTestId("home-today");
    await expect(today).toContainText("Buổi rơi vào ngày nghỉ");
    await expect(today.getByRole("link", { name: /^Dời buổi/ })).toHaveAttribute(
      "href",
      "/quan-tri/ngay-nghi",
    );

    await page.goto("/quan-tri/ngay-nghi");
    await page
      .getByTestId("holiday-impacts")
      .getByRole("button", { name: new RegExp(`^Dời theo đề xuất: ${className}`) })
      .click();
    await expect(page).toHaveURL(/xong=doi/);
    await expect(page.getByText(/^Đã dời buổi học\./)).toBeVisible();
    await expect(page.getByTestId("holiday-impacts").getByText(className)).toHaveCount(0);

    const db = testDb();
    const moved = await db.classSession.findUniqueOrThrow({ where: { id: sessionId } });
    expect(moved.startsAt.getTime()).toBe(evening(offDay) + 21 * DAY);
    expect(moved.movedFrom?.getTime()).toBe(evening(offDay));
    const event = await db.outbox.findFirstOrThrow({
      where: { aggregateId: moved.classId, type: "session.rescheduled" },
    });
    expect(event.payload).toMatchObject({ sessionId, cause: "holiday" });
  });

  test("Giáo vụ xóa ngày nghỉ qua hộp hỏi lại", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/ngay-nghi?nam=${offDay.slice(0, 4)}`);
    const item = page
      .getByTestId("holiday-list")
      .getByRole("listitem")
      .filter({ hasText: holidayName });
    await item.getByRole("button", { name: new RegExp(`^Xóa ngày nghỉ ${holidayName}`) }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Xóa ngày nghỉ" }).click();
    await expect(page).toHaveURL(/xong=xoa/);
    await expect(page.getByText(/^Đã xóa ngày nghỉ\./)).toBeVisible();
    expect(
      await testDb().holiday.findUnique({ where: { day: new Date(`${offDay}T00:00:00Z`) } }),
    ).toBeNull();
  });

  test("GV không mở được trang ngày nghỉ", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto("/quan-tri/ngay-nghi");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
