/**
 * [VI] E2E điểm số (3G, G6-01): GV mở "Chấm điểm", chọn lớp, thêm bài giữa kỳ, gõ điểm vượt thang thì ô báo lỗi và
 *      nút lưu bị khóa, sửa lại rồi lưu kèm nhận xét có số điện thoại; HV thấy điểm và mức của mình, nhận xét đã che số,
 *      không thấy điểm bạn cùng lớp; HV còn lại thấy điểm thấp với mức "Cần cố gắng".
 * [EN] Grades E2E (3G, G6-01): a teacher opens "Grading", picks the class, adds a midterm, types a score above the
 *      scale (the cell flags it and saving is disabled), fixes it and saves with a comment holding a phone number; the
 *      student sees their own score and band with the number masked and never a classmate's score; the other student
 *      sees a low score marked "Needs work".
 * @req 3G, 6.1, 7
 */
import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { createTestAccount, testDb, type TestAccount } from "./support/accounts";
import { signInFully } from "./support/ui";

// [VI] Các bước nối tiếp nhau trên cùng một lớp. / [EN] Steps build on the same class.
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;
const PHONE = "0912345678";

test.describe("điểm số / grades", () => {
  let teacher: TestAccount;
  let alice: TestAccount;
  let bob: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const className = `Lớp điểm ${suffix}`;
  const aliceName = `Học viên điểm ${suffix} A`;
  const bobName = `Học viên điểm ${suffix} B`;
  const title = `Giữa kỳ từ vựng ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const db = testDb();
    teacher = await createTestAccount({
      project,
      name: `gdgv${suffix}`,
      role: "TEACHER",
      onboarded: true,
    });
    alice = await createTestAccount({
      project,
      name: `gda${suffix}`,
      role: "STUDENT",
      onboarded: true,
    });
    bob = await createTestAccount({
      project,
      name: `gdb${suffix}`,
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Thầy Điểm ${suffix}` },
      })
    ).id;
    const studentIds: string[] = [];
    for (const [index, [account, fullName]] of (
      [
        [alice, aliceName],
        [bob, bobName],
      ] as const
    ).entries()) {
      const created = await db.student.create({
        data: {
          userId: account.userId,
          code: `GD${tag}${suffix}${String(index)}`,
          fullName,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      });
      studentIds.push(created.id);
    }
    const courseId = (
      await db.course.create({
        data: {
          code: `GD-${tag}${suffix}`,
          name: `Khóa điểm ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: teacher.userId,
        },
      })
    ).id;
    const startDay = new Date(Date.now() - 10 * DAY);
    startDay.setUTCHours(0, 0, 0, 0);
    const classId = (
      await db.class.create({
        data: {
          branchId: branch.id,
          courseId,
          name: className,
          mode: "OFFLINE",
          room: `P.GD${suffix}`,
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 2,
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
    for (const studentId of studentIds) {
      await db.enrollment.create({ data: { classId, studentId, joinedOn: startDay } });
    }
  });

  test("GV thêm bài, ô điểm báo lỗi khi vượt thang, lưu điểm và nhận xét", async ({ page }) => {
    await signInFully(page, teacher);
    await page.goto("/diem");
    await expect(page.getByRole("heading", { level: 1, name: "Chấm điểm" })).toBeVisible();
    await page.getByRole("link", { name: new RegExp(className) }).click();
    await expect(page.getByRole("heading", { level: 1, name: className })).toBeVisible();

    await page.getByRole("button", { name: "Thêm bài" }).click();
    const dialog = page.getByRole("dialog", { name: "Thêm bài kiểm tra" });
    await dialog.getByText("Giữa kỳ", { exact: true }).click();
    await dialog.getByLabel("Tên bài").fill(title);
    await expect(dialog.getByLabel("Thang điểm")).toHaveValue("10");
    await dialog.getByRole("button", { name: "Tạo bài" }).click();
    await expect(page.getByText("Đã tạo bài.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();

    await page.getByLabel(`Điểm của ${aliceName}`).fill("8,5");
    await page.getByLabel(`Nhận xét cho ${aliceName}`).fill(`Tiến bộ tốt, gọi ${PHONE} nếu cần`);
    await page.getByLabel(`Điểm của ${bobName}`).fill("11");
    await expect(page.getByText("Điểm tối đa là 10.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Lưu điểm" })).toBeDisabled();
    await page.getByLabel(`Điểm của ${bobName}`).fill("4");
    await expect(page.getByText("2/2 có điểm")).toBeVisible();
    await page.getByRole("button", { name: "Lưu điểm" }).click();
    await expect(page.getByText("Đã lưu điểm.", { exact: false })).toBeVisible();
    await expect(page.getByLabel(`Điểm của ${aliceName}`)).toHaveValue("8,5");
    await expect(page.getByLabel(`Nhận xét cho ${aliceName}`)).not.toHaveValue(new RegExp(PHONE));
    await expect(page.getByRole("table")).toContainText("8,5");
  });

  test("HV thấy điểm và nhận xét của mình (đã che số), không thấy điểm bạn", async ({ page }) => {
    await signInFully(page, alice);
    await page.goto("/diem");
    await expect(page.getByRole("heading", { level: 1, name: "Điểm của tôi" })).toBeVisible();
    const card = page.getByRole("region", { name: className });
    await expect(card.getByText(title)).toBeVisible();
    await expect(card.getByText("8,5/10")).toBeVisible();
    await expect(card.getByText("Tốt", { exact: true }).first()).toBeVisible();
    await expect(card.getByText(/Tiến bộ tốt/)).toBeVisible();
    await expect(page.getByText(PHONE)).toHaveCount(0);
    await expect(page.getByText("4/10")).toHaveCount(0);
    await expect(page.getByText(bobName)).toHaveCount(0);
  });

  test("HV điểm thấp thấy mức Cần cố gắng; HV không mở được bảng điểm lớp", async ({ page }) => {
    await signInFully(page, bob);
    await page.goto("/diem");
    const card = page.getByRole("region", { name: className });
    await expect(card.getByText("4/10")).toBeVisible();
    await expect(card.getByText("Cần cố gắng").first()).toBeVisible();
    const classId = (await testDb().class.findFirstOrThrow({ where: { name: className } })).id;
    await page.goto(`/diem/${classId}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    await expect(page.getByText(aliceName)).toHaveCount(0);
  });
});
