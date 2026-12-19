/**
 * [VI] E2E thời khóa biểu (3E, G2-05): Giáo vụ tạo lớp thì lớp tự có buổi học; tạo lớp thứ hai cùng phòng cùng giờ thì
 *      thấy cảnh báo trùng và chỉ lưu khi bấm "Vẫn lưu dù trùng"; thời khóa biểu báo số buổi trùng, lọc theo lớp; báo
 *      nghỉ (lý do quá ngắn bị chặn), xếp dạy bù với giờ đề xuất điền sẵn, dời buổi bù; outbox có `session.cancelled` và
 *      `session.rescheduled`. GV thấy "Lịch dạy" chỉ gồm buổi mình dạy; HV thấy "Lịch học" của lớp mình và gặp 404 ở buổi
 *      của lớp khác.
 * [EN] Timetable E2E (3E, G2-05): creating a class gives it sessions; a second class in the same room at the same time
 *      shows a clash warning and saves only via "Save anyway"; the timetable counts clashing sessions and filters by
 *      class; cancel (a too-short reason is refused), schedule a make-up with the suggested time prefilled, move the
 *      make-up; the outbox has `session.cancelled` and `session.rescheduled`. Teachers see "Teaching schedule" with only
 *      their sessions; students see their class and get a 404 on another class's session.
 * @req 3E, 7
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
import { openFromMenu, signInFully, submitAndSettle } from "./support/ui";

// [VI] Các bước nối tiếp nhau trên cùng hai lớp. / [EN] Steps build on the same two classes.
test.describe.configure({ mode: "serial" });

/** [VI] Cộng ngày cho chuỗi "YYYY-MM-DD". / [EN] Adds days to a "YYYY-MM-DD" string. */
const plusDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** [VI] Link buổi học đang hiện (lịch máy tính và điện thoại cùng có link). / [EN] The visible session link. */
const sessionLink = (page: Page, className: string) =>
  page
    .getByRole("link", { name: new RegExp(className) })
    .filter({ visible: true })
    .first();

test.describe("thời khóa biểu / timetable", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let student: TestAccount;
  let teacherName = "";
  let studentId = "";
  let courseId = "";
  let classA = "";
  let classB = "";
  let monday = "";
  const suffix = String(randomInt(1000, 9999));
  const nameA = `Lịch A ${suffix}`;
  const nameB = `Lịch B ${suffix}`;
  const room = `P.L${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    // [VI] Mỗi dự án một tuần riêng để không lẫn buổi của nhau. / [EN] One week per project so sessions never mix.
    monday = project === "phone" ? "2027-09-06" : "2027-08-02";
    const db = testDb();
    staff = await createAdminAccount(project, "lich-staff");
    teacher = await createTestAccount({
      project,
      name: "lich-gv",
      role: "TEACHER",
      onboarded: true,
    });
    student = await createTestAccount({
      project,
      name: "lich-hv",
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    teacherName = `Cô Lịch ${suffix}`;
    await db.teacher.create({
      data: { userId: teacher.userId, branchId: branch.id, fullName: teacherName },
    });
    studentId = (
      await db.student.create({
        data: {
          userId: student.userId,
          code: `L${suffix}`,
          fullName: `HV Lịch ${suffix}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      })
    ).id;
    courseId = (
      await db.course.create({
        data: {
          code: `LICH-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa lịch ${suffix}`,
          sessionCount: 4,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
  });

  /** [VI] Điền form tạo lớp (lịch mặc định: thứ Hai 18:00). / [EN] Fills the create form (default slot: Monday 18:00). */
  async function fillClass(page: Page, name: string, withTeacher: boolean) {
    await page.goto(`/quan-tri/lop-hoc/tao-moi?khoa=${courseId}`);
    await expect(page.getByRole("heading", { level: 1, name: "Tạo lớp" })).toBeVisible();
    await page.getByLabel("Tên lớp", { exact: true }).fill(name);
    await page.getByLabel("Phòng học", { exact: true }).fill(room);
    await page.getByLabel("Ngày bắt đầu", { exact: true }).fill(monday);
    await page.getByLabel("Ngày kết thúc (dự kiến)", { exact: true }).fill(plusDays(monday, 60));
    await page.getByLabel("Sĩ số tối thiểu để mở lớp", { exact: true }).fill("1");
    await page.getByLabel("Sĩ số tối đa", { exact: true }).fill("10");
    await page.getByLabel(/^Học phí cả khóa/).fill("3000000");
    if (withTeacher) {
      await page.getByLabel(/^GV phụ trách/).selectOption({ label: teacherName });
    }
  }

  test("tạo lớp sinh buổi học; lớp trùng phòng chỉ lưu khi bấm Vẫn lưu", async ({ page }) => {
    await signInFully(page, staff);

    await fillClass(page, nameA, true);
    await page.getByRole("button", { name: "Tạo lớp" }).click();
    await expect(page.getByRole("heading", { level: 1, name: nameA })).toBeVisible();
    classA = new URL(page.url()).pathname.split("/").pop() ?? "";
    const scheduleCard = page.getByRole("region", { name: "Lịch học" });
    await expect(scheduleCard).toContainText("4/4");
    await expect(scheduleCard.getByRole("link").filter({ hasText: "Bài 1" })).toBeVisible();

    // [VI] Lớp B cùng phòng, cùng giờ: cảnh báo, chưa lưu. / [EN] Class B, same room and time: warned, not saved.
    await fillClass(page, nameB, false);
    await submitAndSettle(page, () => page.getByRole("button", { name: "Tạo lớp" }).click());
    await expect(page.getByText("Lịch này trùng với lớp khác.")).toBeVisible();
    const clashes = page.getByRole("list", { name: "Các buổi bị trùng" });
    await expect(clashes).toContainText(`trùng phòng với lớp “${nameA}”`);
    await expect(page.getByRole("heading", { level: 1, name: "Tạo lớp" })).toBeVisible();
    await page.getByRole("button", { name: "Vẫn lưu dù trùng" }).click();
    await expect(page.getByRole("heading", { level: 1, name: nameB })).toBeVisible();
    classB = new URL(page.url()).pathname.split("/").pop() ?? "";

    // [VI] Thời khóa biểu tuần: báo trùng, lọc theo lớp A. / [EN] Week timetable: clash notice, filter by class A.
    await page.goto(`/lich-hoc?xem=tuan&ngay=${monday}`);
    await expect(page.getByRole("heading", { level: 1, name: "Thời khóa biểu" })).toBeVisible();
    await expect(page.getByText(/\d+ buổi trùng lịch trong tuần này\./)).toBeVisible();
    await expect(sessionLink(page, nameB)).toContainText("Trùng phòng");
    await page.getByLabel("Lớp", { exact: true }).selectOption({ label: nameA });
    await expect(page).toHaveURL(new RegExp(`lop=${classA}`));
    await expect(sessionLink(page, nameA)).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(nameB) })).toHaveCount(0);
  });

  test("báo nghỉ, xếp dạy bù theo giờ đề xuất rồi dời buổi bù", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/lich-hoc?xem=tuan&ngay=${monday}&lop=${classA}`);
    await sessionLink(page, nameA).click();
    await expect(page.getByRole("heading", { level: 1, name: nameA })).toBeVisible();
    await expect(page.getByText("Sắp diễn ra").filter({ visible: true })).toBeVisible();

    await page.getByRole("button", { name: "Báo nghỉ" }).click();
    const cancel = page.getByRole("dialog", { name: "Báo nghỉ buổi học" });
    await cancel.getByLabel("Lý do", { exact: true }).fill("ố");
    await submitAndSettle(page, () => cancel.getByRole("button", { name: "Báo nghỉ" }).click());
    await expect(cancel.getByText("Lý do quá ngắn (ít nhất 3 ký tự).")).toBeVisible();
    await cancel.getByLabel("Lý do", { exact: true }).fill("GV ốm đột xuất");
    await cancel.getByRole("button", { name: "Báo nghỉ" }).click();
    await expect(page.getByText("Đã báo nghỉ buổi này.", { exact: false })).toBeVisible();
    await expect(page.getByText("Lý do: GV ốm đột xuất")).toBeVisible();

    // [VI] Đề xuất "nối cuối khóa": sau 4 buổi thứ Hai là thứ Hai tuần thứ 5. / [EN] After 4 Mondays comes the 5th.
    await page.getByRole("button", { name: "Xếp dạy bù" }).click();
    const makeup = page.getByRole("dialog", { name: "Xếp buổi dạy bù" });
    await expect(makeup.getByLabel("Ngày", { exact: true })).toHaveValue(plusDays(monday, 28));
    await expect(makeup.getByLabel("Giờ bắt đầu", { exact: true })).toHaveValue("18:00");
    await expect(makeup.getByLabel("Phòng", { exact: true })).toHaveValue(room);
    await makeup.getByRole("button", { name: "Xếp dạy bù" }).click();
    await expect(page.getByText("Đã xếp buổi dạy bù.")).toBeVisible();
    await expect(
      page.getByText("Buổi dạy bù", { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByText("Học bù cho buổi", { exact: false })).toBeVisible();

    await page.getByRole("button", { name: "Dời buổi" }).click();
    const move = page.getByRole("dialog", { name: "Dời buổi sang giờ khác" });
    await move.getByLabel("Ngày", { exact: true }).fill(plusDays(monday, 29));
    await move.getByRole("button", { name: "Dời buổi" }).click();
    await expect(page.getByText("Đã dời buổi học.")).toBeVisible();
    await expect(
      page.getByText("Đã dời giờ", { exact: true }).filter({ visible: true }),
    ).toBeVisible();

    const events = await testDb().outbox.findMany({
      where: { aggregateId: classA, type: { startsWith: "session." } },
      select: { type: true, payload: true },
    });
    expect(events.map((event) => event.type).sort()).toEqual([
      "session.cancelled",
      "session.rescheduled",
    ]);
    expect(JSON.stringify(events)).not.toContain("ốm");
  });

  test("GV chỉ thấy buổi mình dạy trong Lịch dạy", async ({ page }) => {
    await signInFully(page, teacher);
    await openFromMenu(page, "Lịch dạy");
    await expect(page.getByRole("heading", { level: 1, name: "Lịch dạy" })).toBeVisible();
    await page.goto(`/lich-hoc?xem=tuan&ngay=${monday}`);
    await expect(sessionLink(page, nameA)).toContainText("Đã nghỉ");
    await expect(page.getByRole("link", { name: new RegExp(nameB) })).toHaveCount(0);
    await expect(page.getByText(/buổi trùng lịch/)).toHaveCount(0);
  });

  test("HV thấy lịch lớp mình, đổi sang xem tháng, không mở được buổi lớp khác", async ({
    page,
  }) => {
    await testDb().enrollment.create({
      data: { classId: classA, studentId, joinedOn: new Date(`${monday}T00:00:00Z`) },
    });
    const otherSession = await testDb().classSession.findFirstOrThrow({
      where: { classId: classB },
      select: { id: true },
    });
    await signInFully(page, student);
    await openFromMenu(page, "Lịch học");
    await expect(page.getByRole("heading", { level: 1, name: "Lịch học" })).toBeVisible();
    await page.goto(`/lich-hoc?xem=tuan&ngay=${plusDays(monday, 7)}`);
    await expect(sessionLink(page, nameA)).toContainText(`GV ${teacherName}`);
    await expect(page.getByRole("link", { name: new RegExp(nameB) })).toHaveCount(0);

    await page.getByRole("radio", { name: "Tháng" }).click();
    await expect(page).toHaveURL(/xem=thang/);
    await expect(page.getByRole("table")).toBeVisible();

    await page.goto(`/lich-hoc/${otherSession.id}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });
});
