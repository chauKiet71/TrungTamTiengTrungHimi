/**
 * [VI] G2-23: "mỗi vai trò làm được 5 việc chính không cần hỏi". Mỗi việc bắt đầu ở trang chủ và chỉ bấm theo nhãn
 *      nhìn thấy (menu chính, lối tắt, nút trên trang), không gõ địa chỉ, tối đa 2 chạm tới màn hình làm việc đó.
 *      Chạy cả máy tính và điện thoại (menu điện thoại có nút "Thêm"). Thay cho buổi thử với người thật (chưa có).
 * [EN] G2-23: "each role does its 5 main tasks without asking". Each task starts on the home page and only clicks
 *      visible labels (main menu, shortcuts, page buttons), never typing a URL, at most 2 taps to the task's screen.
 *      Runs on desktop and phone (the phone menu has a "More" button). Stands in for real-user sessions (none yet).
 * @req 10, 13
 * @see implementation-plan G2-23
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
import { openFromMenu, signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

/** [VI] Một bước bấm. / [EN] One tap. */
type Tap = { menu: string } | { shortcut: string } | { link: string } | { button: string };

/** [VI] Bấm một bước theo nhãn nhìn thấy. / [EN] Taps one step by its visible label. */
async function tap(page: Page, step: Tap): Promise<void> {
  if ("menu" in step) return openFromMenu(page, step.menu);
  if ("shortcut" in step) {
    return page
      .getByRole("navigation", { name: "Lối tắt" })
      .getByRole("link", { name: step.shortcut, exact: true })
      .click();
  }
  if ("link" in step) {
    return page.getByRole("main").getByRole("link", { name: step.link }).first().click();
  }
  return page.getByRole("main").getByRole("button", { name: step.button }).first().click();
}

/**
 * [VI] Làm một việc: về trang chủ, bấm tối đa 2 bước, thấy tiêu đề trang đích.
 * [EN] Does one task: back home, at most 2 taps, then the target page title shows.
 */
async function doTask(page: Page, taps: readonly Tap[], heading: string | RegExp): Promise<void> {
  expect(taps.length).toBeLessThanOrEqual(2);
  await page.goto("/");
  for (const step of taps) await tap(page, step);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

test.describe("5 việc chính mỗi vai trò / 5 main tasks per role", () => {
  let owner: TwoFactorAccount;
  let staff: TwoFactorAccount;
  let teacher: TestAccount;
  let learner: TestAccount;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const suffix = String(randomInt(1000, 9999));
    owner = await createAdminAccount(project, "ux-owner", "OWNER");
    staff = await createAdminAccount(project, "ux-staff");
    teacher = await createTestAccount({ project, name: "ux-gv", role: "TEACHER", onboarded: true });
    learner = await createTestAccount({ project, name: "ux-hv", role: "STUDENT", onboarded: true });
    const db = testDb();
    // [VI] GV thật luôn có hồ sơ (G2-02); thiếu hồ sơ thì trang Lịch dạy rơi về câu chữ của HV.
    // [EN] Real teachers always have a profile (G2-02); without one the timetable falls back to student wording.
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    await db.teacher.create({
      data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Lan ${tag}${suffix}` },
    });
    await db.student.create({
      data: {
        userId: learner.userId,
        code: `UX${tag}${suffix}`,
        fullName: `Đỗ Thu Hà ${tag}${suffix}`,
        dateOfBirth: new Date(Date.UTC(2000, 4, 6)),
        status: "STUDYING",
      },
    });
  });

  test("Giáo vụ: thêm HV, tạo lớp, học phí, nghỉ lễ, học vụ", async ({ page }) => {
    await signInFully(page, staff);
    await doTask(page, [{ menu: "Học viên" }, { link: "Thêm học viên" }], "Tạo tài khoản");
    await doTask(page, [{ menu: "Lớp học" }, { link: "Tạo lớp" }], /Tạo lớp|Khóa học/);
    await doTask(page, [{ menu: "Học phí" }], "Học phí");
    await doTask(page, [{ shortcut: "Ngày nghỉ lễ" }], "Ngày nghỉ");
    await doTask(page, [{ shortcut: "Học vụ" }], "Học vụ");
    // [VI] Thêm: học bù, xác nhận buổi, nhập Excel cũng ở lối tắt. / [EN] Also: make-ups, confirmations, imports.
    await doTask(page, [{ shortcut: "Học bù" }], "Học bù");
    await doTask(page, [{ shortcut: "Xác nhận buổi dạy" }], "Xác nhận buổi dạy");
    await doTask(page, [{ shortcut: "Nhập từ Excel" }], "Nhập dữ liệu từ Excel");
  });

  test("Chủ TT: cài đặt học phí, hệ thống, tạo tài khoản, quy định học vụ, lớp học", async ({
    page,
  }) => {
    await signInFully(page, owner);
    await doTask(page, [{ menu: "Học phí" }, { link: "Cài đặt học phí" }], "Cài đặt học phí");
    await doTask(page, [{ menu: "Hệ thống" }], "Tình trạng hệ thống");
    await doTask(page, [{ menu: "Tài khoản" }, { link: "Tạo tài khoản" }], "Tạo tài khoản");
    await doTask(page, [{ shortcut: "Quy định học vụ" }], "Quy định học vụ");
    await doTask(page, [{ menu: "Lớp học" }], "Lớp học");
  });

  test("GV: lịch dạy, lớp của tôi, tài liệu, thông báo, bảo mật", async ({ page }) => {
    await signInFully(page, teacher);
    await doTask(page, [{ menu: "Lịch dạy" }], "Lịch dạy");
    await doTask(page, [{ menu: "Lớp của tôi" }], "Lớp của tôi");
    await doTask(page, [{ menu: "Tài liệu" }], "Tài liệu");
    await page.goto("/");
    await page
      .getByRole("link", { name: /^Thông báo/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Thông báo" })).toBeVisible();
    await doTask(page, [{ menu: "Tôi" }, { link: "Bảo mật tài khoản" }], /Bảo mật/);
  });

  test("HV: lịch học, lớp của tôi, học phí, thông báo, bảo mật", async ({ page }) => {
    await signInFully(page, learner);
    await doTask(page, [{ menu: "Lịch học" }], "Lịch học");
    await doTask(page, [{ menu: "Lớp của tôi" }], "Lớp của tôi");
    await doTask(page, [{ menu: "Học phí" }], "Học phí");
    await page.goto("/");
    await page
      .getByRole("link", { name: /^Thông báo/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Thông báo" })).toBeVisible();
    await doTask(page, [{ menu: "Tôi" }, { link: "Bảo mật tài khoản" }], /Bảo mật/);
  });
});
