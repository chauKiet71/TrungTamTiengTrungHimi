/**
 * [VI] E2E lớp học (3D, Q, G2-03): Giáo vụ thêm khóa học, tạo lớp theo khóa, chọn GV phụ trách, thêm HV từ hộp tìm
 *      kiếm, rồi mở lớp (sinh sự kiện `class.opened`). GV và HV thấy lớp trong "Lớp của tôi"; GV mở trang quản trị lớp
 *      thì gặp 404.
 * [EN] Class E2E (3D, Q, G2-03): staff add a course, create a class from it, pick the teacher, add a student from the
 *      search dialog, then open the class (emitting `class.opened`). The teacher and the student see the class under
 *      "My classes"; the teacher gets a 404 on the class admin page.
 * @req 3D, Q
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
import { signInFully, submitAndSettle } from "./support/ui";

// [VI] Các bước nối tiếp nhau trên cùng một lớp. / [EN] Steps build on the same class.
test.describe.configure({ mode: "serial" });

test.describe("lớp học / classes", () => {
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let student: TestAccount;
  let teacherName = "";
  let studentName = "";
  let studentCode = "";
  let classId = "";
  const suffix = String(randomInt(1000, 9999));
  const className = `Lớp E2E tối ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "lop-staff");
    teacher = await createTestAccount({
      project,
      name: "lop-gv",
      role: "TEACHER",
      onboarded: true,
    });
    student = await createTestAccount({
      project,
      name: "lop-hv",
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    teacherName = `Cô Lớp ${suffix}`;
    await db.teacher.create({
      data: { userId: teacher.userId, branchId: branch.id, fullName: teacherName },
    });
    studentName = `HV Lớp ${suffix}`;
    studentCode = `E${suffix}`;
    await db.student.create({
      data: {
        userId: student.userId,
        code: studentCode,
        fullName: studentName,
        dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
        status: "STUDYING",
      },
    });
  });

  test("Giáo vụ thêm khóa, tạo lớp, xếp GV và HV rồi mở lớp", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/lop-hoc");
    await expect(page.getByRole("heading", { level: 1, name: "Lớp học" })).toBeVisible();

    // [VI] Thêm khóa học trong hộp thoại. / [EN] Add a course in the dialog.
    await page.getByRole("link", { name: "Khóa học" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Khóa học" })).toBeVisible();
    await page.getByRole("button", { name: "Thêm khóa học" }).first().click();
    const courseDialog = page.getByRole("dialog", { name: "Thêm khóa học" });
    const code = `E2E-${suffix}`;
    await courseDialog.getByLabel("Mã khóa", { exact: true }).fill(code);
    await courseDialog.getByLabel("Tên khóa học", { exact: true }).fill(`HSK 2 buổi tối ${suffix}`);
    await courseDialog.getByLabel("Số buổi", { exact: true }).fill("24");
    await courseDialog.getByLabel("Phút mỗi buổi", { exact: true }).fill("90");
    await courseDialog.getByRole("button", { name: "Thêm khóa học" }).click();
    await expect(page.getByText("Đã thêm khóa học.")).toBeVisible();

    // [VI] "Tạo lớp" theo khóa: form chọn sẵn khóa. / [EN] "Create class" from the course preselects it.
    await page.getByRole("link", { name: `Tạo lớp theo khóa ${code}` }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Tạo lớp" })).toBeVisible();
    await page.getByLabel("Tên lớp", { exact: true }).fill(className);
    await page.getByLabel("Ngày bắt đầu", { exact: true }).fill("2027-01-04");
    await page.getByLabel("Ngày kết thúc (dự kiến)", { exact: true }).fill("2027-04-30");
    await page.getByLabel("Sĩ số tối thiểu để mở lớp", { exact: true }).fill("1");
    await page.getByLabel("Sĩ số tối đa", { exact: true }).fill("12");
    await page.getByLabel(/^Học phí cả khóa/).fill("4500000");
    // [VI] Quên phòng học: báo lỗi dưới ô, các ô khác (kể cả ô chọn khóa) giữ nguyên giá trị.
    // [EN] Room forgotten: the error shows under the field and every other field (the course select too) keeps its value.
    await submitAndSettle(page, () => page.getByRole("button", { name: "Tạo lớp" }).click());
    await expect(page.getByText("Lớp học tại trung tâm cần ghi phòng học.")).toBeVisible();
    await expect(page.getByLabel("Khóa học", { exact: true })).toHaveValue(/.+/);
    await expect(page.getByLabel("Tên lớp", { exact: true })).toHaveValue(className);
    // [VI] Phòng riêng mỗi lượt chạy để không bị cảnh báo trùng phòng (G2-05). / [EN] A room per run, so no clash (G2-05).
    await page.getByLabel("Phòng học", { exact: true }).fill(`P.201-${suffix}`);
    await page.getByRole("button", { name: "Tạo lớp" }).click();
    await expect(page.getByRole("heading", { level: 1, name: className })).toBeVisible();
    await expect(page.getByText("Đã tạo lớp.", { exact: false })).toBeVisible();
    classId = new URL(page.url()).pathname.split("/").pop() ?? "";
    await expect(page.getByRole("heading", { name: "Việc cần làm để mở lớp" })).toBeVisible();

    // [VI] Chọn GV phụ trách. / [EN] Pick the teacher.
    const teacherCard = page.getByRole("region", { name: "GV phụ trách" });
    await teacherCard.getByRole("button", { name: "Chọn GV" }).click();
    const teacherDialog = page.getByRole("dialog", { name: "Chọn GV phụ trách" });
    await teacherDialog.getByRole("radio", { name: new RegExp(teacherName) }).check();
    await teacherDialog.getByRole("button", { name: "Lưu GV phụ trách" }).click();
    await expect(page.getByText("Đã cập nhật GV phụ trách.")).toBeVisible();
    await expect(teacherCard).toContainText(teacherName);

    // [VI] Thêm HV: tìm theo mã, bấm "Thêm", hộp vẫn mở để thêm tiếp. / [EN] Search by code, add, the dialog stays open.
    const studentsCard = page.getByRole("region", { name: /^Học viên/ });
    await studentsCard.getByRole("button", { name: "Thêm HV" }).click();
    const addDialog = page.getByRole("dialog", { name: "Thêm HV vào lớp" });
    await addDialog.getByLabel("Tìm HV theo tên hoặc mã", { exact: true }).fill(studentCode);
    await submitAndSettle(page, () =>
      addDialog.getByRole("button", { name: `Thêm ${studentName} vào lớp` }).click(),
    );
    await expect(addDialog.getByText("Đã thêm 1 HV.")).toBeVisible();
    await expect(addDialog.getByText("Trong lớp")).toBeVisible();
    await addDialog.getByRole("button", { name: "Xong" }).click();
    await expect(studentsCard).toContainText(studentName);
    await expect(page.getByRole("heading", { name: "Sẵn sàng mở lớp" })).toBeVisible();

    // [VI] Mở lớp: lớp sang "Đang học" và outbox có `class.opened`. / [EN] Opening moves the class and emits the event.
    await page.getByRole("button", { name: "Mở lớp" }).first().click();
    const openDialog = page.getByRole("dialog", { name: "Mở lớp, bắt đầu học" });
    await openDialog.getByRole("button", { name: "Mở lớp" }).click();
    await expect(page.getByText("Lớp đã chuyển sang “Đang học”.")).toBeVisible();
    const events = await testDb().outbox.findMany({
      where: { aggregateId: classId },
      select: { type: true },
    });
    expect(events.map((event) => event.type)).toEqual(
      expect.arrayContaining(["class.created", "class.teacherAssigned", "class.opened"]),
    );
  });

  test("GV thấy lớp trong Lớp của tôi nhưng không vào được trang quản trị lớp", async ({
    page,
  }) => {
    await signInFully(page, teacher);
    await page.goto("/lop-cua-toi");
    await expect(page.getByRole("heading", { level: 1, name: "Lớp của tôi" })).toBeVisible();
    await expect(page.getByRole("heading", { name: className })).toBeVisible();
    await page.goto("/quan-tri/lop-hoc");
    await expect(
      page.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
  });

  test("HV thấy lớp mình học kèm tên GV", async ({ page }) => {
    await signInFully(page, student);
    await page.goto("/lop-cua-toi");
    const card = page.getByRole("listitem").filter({ hasText: className });
    await expect(card).toContainText(teacherName);
  });
});
