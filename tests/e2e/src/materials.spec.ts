/**
 * [VI] E2E tài liệu học tập (3H, 9, G2-08): GV tải file PDF lên lớp mình, số điện thoại trong tên bị che; HV của lớp
 *      vào từ "Lớp của tôi", bấm Mở thì nhận link tạm có chữ ký và mở được đúng file; bỏ chữ ký đi thì kho file từ chối
 *      ("Không có link tạm thì không tải được"); HV ngoài lớp mở trang tài liệu của lớp gặp 404; Giáo vụ thấy thẻ Tài liệu
 *      trong trang lớp; GV xóa tài liệu thì link cũ cũng hết dùng được.
 * [EN] Learning materials E2E (3H, 9, G2-08): the teacher uploads a PDF to their class and the phone number in the title
 *      is masked; a class student comes from "My classes", clicks Open and gets a signed temporary link serving the
 *      same file; without the signature the store refuses ("no temporary link, no download"); a student outside the
 *      class gets a 404 on the class materials page; staff see the Materials card on the class page; when the teacher
 *      deletes the material the old link stops working too.
 * @req 3H, 6.1, 9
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

// [VI] Các bước nối tiếp nhau trên cùng một tài liệu. / [EN] Steps build on the same material.
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;
const PHONE = "0912345678";
const MASKED_PHONE = "091********78";

/** [VI] Hộp thoại đang mở. / [EN] The open dialog. */
const dialogOf = (page: Page) => page.getByRole("dialog").filter({ visible: true });

/**
 * [VI] Bấm "Mở" rồi bắt link tạm mà tab mới đi tới. / [EN] Clicks "Open" and captures the temporary link the new tab loads.
 */
async function openAndCaptureLink(page: Page, title: string): Promise<string> {
  const request = page
    .context()
    .waitForEvent("request", (item) => item.url().includes("X-Amz-Signature="));
  await page.getByRole("button", { name: `Mở ${title}` }).click();
  return (await request).url();
}

test.describe("tài liệu học tập / learning materials", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let learner: TestAccount;
  let outsider: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const className = `Tài liệu ${suffix}`;
  const title = `Bài 3 từ vựng gia đình ${suffix}, hỏi cô ${PHONE}`;
  const shownTitle = `Bài 3 từ vựng gia đình ${suffix}, hỏi cô ${MASKED_PHONE}`;
  let classId = "";
  let fileLink = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const db = testDb();
    staff = await createAdminAccount(project, "tl-staff");
    teacher = await createTestAccount({ project, name: "tl-gv", role: "TEACHER", onboarded: true });
    learner = await createTestAccount({
      project,
      name: "tl-hv1",
      role: "STUDENT",
      onboarded: true,
    });
    outsider = await createTestAccount({
      project,
      name: "tl-hv2",
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Tài liệu ${suffix}` },
      })
    ).id;
    const studentId = (
      await db.student.create({
        data: {
          userId: learner.userId,
          code: `TL${tag}${suffix}1`,
          fullName: `Ngô Bảo Ngọc ${suffix}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      })
    ).id;
    await db.student.create({
      data: {
        userId: outsider.userId,
        code: `TL${tag}${suffix}2`,
        fullName: `Hồ Gia Huy ${suffix}`,
        dateOfBirth: new Date(Date.UTC(2001, 0, 15)),
        status: "STUDYING",
      },
    });
    const courseId = (
      await db.course.create({
        data: {
          code: `TL-${tag}${suffix}`,
          name: `Khóa tài liệu ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const startDay = new Date(Date.now() - 10 * DAY);
    startDay.setUTCHours(0, 0, 0, 0);
    classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "OFFLINE",
          room: `P.TL${suffix}`,
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 1,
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
    await db.enrollment.create({ data: { classId, studentId, joinedOn: startDay } });
  });

  test("GV tải PDF lên lớp mình, số điện thoại trong tên bị che", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto("/tai-lieu");
    await expect(page.getByRole("heading", { level: 1, name: "Tài liệu" })).toBeVisible();
    await page.getByRole("link", { name: new RegExp(className) }).click();
    await expect(page.getByRole("heading", { level: 1, name: className })).toBeVisible();
    await expect(page.getByText("Lớp chưa có tài liệu.").filter({ visible: true })).toBeVisible();

    await page.getByRole("button", { name: "Tải tài liệu lên" }).click();
    const dialog = dialogOf(page);
    await dialog.getByLabel("File tài liệu").setInputFiles({
      name: "bai_3_tu_vung.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7\n% bai 3 tu vung gia dinh\n"),
    });
    await expect(dialog).toContainText("bai_3_tu_vung.pdf");
    // [VI] Tên tự điền từ tên file. / [EN] The title is prefilled from the file name.
    await expect(dialog.getByLabel("Tên tài liệu")).toHaveValue("bai 3 tu vung");
    await dialog.getByLabel("Tên tài liệu").fill(title);
    await dialog.getByLabel("Mô tả").fill("Học trước buổi thứ Năm, làm bài 1 đến 5.");
    await submitAndSettle(page, () => dialog.getByRole("button", { name: "Tải lên" }).click());

    await expect(
      page
        .getByText(
          "Đã tải lên. Số điện thoại, email hoặc link liên lạc trong tên, mô tả đã được che.",
        )
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: shownTitle })).toBeVisible();
    await expect(page.getByText(PHONE)).toHaveCount(0);

    const stored = await testDb().material.findFirstOrThrow({ where: { classId } });
    expect(stored.title).toBe(shownTitle);
    expect(stored.contentType).toBe("application/pdf");
  });

  test("HV của lớp mở tài liệu qua link tạm; bỏ chữ ký thì không tải được", async ({ page }) => {
    await signInFully(page, learner);
    await page.goto("/lop-cua-toi");
    await page.getByRole("link", { name: "Tài liệu của lớp" }).click();
    await expect(page.getByRole("heading", { level: 1, name: className })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: shownTitle })).toBeVisible();
    // [VI] HV không có nút tải lên hay xóa. / [EN] Students get no upload or delete buttons.
    await expect(page.getByRole("button", { name: "Tải tài liệu lên" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Xóa ${shownTitle}` })).toHaveCount(0);

    fileLink = await openAndCaptureLink(page, shownTitle);
    expect(fileLink).toMatch(/X-Amz-Expires=300/);
    const file = await page.request.get(fileLink);
    expect(file.ok()).toBe(true);
    expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");

    const bare = await page.request.get(fileLink.split("?")[0] ?? "");
    expect(bare.status()).toBe(403);
  });

  test("HV ngoài lớp không thấy lớp và gặp 404 khi mở thẳng", async ({ page }) => {
    await signInFully(page, outsider);
    await page.goto("/tai-lieu");
    await expect(page.getByText("Chưa có lớp nào.").filter({ visible: true })).toBeVisible();
    await page.goto(`/tai-lieu/${classId}`);
    await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
    await expect(page.getByText(shownTitle)).toHaveCount(0);
  });

  test("Giáo vụ thấy thẻ Tài liệu trong trang lớp", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/lop-hoc/${classId}`);
    const card = page.getByRole("region", { name: "Tài liệu" });
    await expect(card).toContainText(shownTitle);
    // [VI] Tên dài không làm trang tràn ngang trên điện thoại. / [EN] Long titles do not overflow phones sideways.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await card.getByRole("link", { name: "Xem cả 1" }).click();
    await expect(page.getByRole("heading", { level: 1, name: className })).toBeVisible();
    await expect(page.getByRole("button", { name: `Xóa ${shownTitle}` })).toBeVisible();
  });

  test("GV xóa tài liệu thì link cũ cũng hết dùng được", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto(`/tai-lieu/${classId}`);
    await page.getByRole("button", { name: `Xóa ${shownTitle}` }).click();
    const confirm = dialogOf(page);
    await submitAndSettle(page, () =>
      confirm.getByRole("button", { name: "Xóa tài liệu" }).click(),
    );
    await expect(page.getByText("Đã xóa tài liệu.").filter({ visible: true })).toBeVisible();
    await expect(page.getByText("Lớp chưa có tài liệu.").filter({ visible: true })).toBeVisible();
    expect(await testDb().material.count({ where: { classId } })).toBe(0);
    const gone = await page.request.get(fileLink);
    expect(gone.ok()).toBe(false);
  });
});
