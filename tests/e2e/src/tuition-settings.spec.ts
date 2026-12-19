/**
 * [VI] E2E Cài đặt học phí (I.1, G2-12): Giáo vụ không thấy nút và gặp 404 ở trang cài đặt; Chủ TT vào từ trang Học
 *      phí, đổi số ngày nhắc + giờ gửi rồi lưu; thêm tài khoản nhận tiền khi phiên đã quá 10 phút từ lần nhập mã 2FA:
 *      phải nhập mã, mã sai bị báo, mã đúng thì lưu (tên tự viết hoa không dấu, có sự kiện báo Chủ TT); đặt giá một
 *      khóa theo buổi ở bảng giá. Cài đặt và tài khoản cũ được trả lại sau khi chạy.
 * [EN] Tuition settings E2E (I.1, G2-12): staff see no button and get a 404 on the settings page; the owner comes from
 *      the Tuition page, changes the reminder lead time + hour and saves; adds the receiving account once the session
 *      is more than 10 minutes past its 2FA code: a code is required, a wrong one is reported, a right one saves (the
 *      name is upper-cased without accents, owners get an event); prices one course per session in the price table.
 *      The previous settings and account are restored afterwards.
 * @req I.1, I.4, 3A, 7
 */
import { expect, test, type Page } from "@playwright/test";
import { randomInt } from "node:crypto";
import { createAdminAccount, testDb, type TwoFactorAccount } from "./support/accounts";
import { signInFully, submitAndSettle } from "./support/ui";

// [VI] Các bước dùng chung một dòng cài đặt. / [EN] Steps share the single settings row.
test.describe.configure({ mode: "serial" });

const PAGE = "/quan-tri/hoc-phi/cai-dat";

/** [VI] Hộp thoại đang mở. / [EN] The open dialog. */
const dialogOf = (page: Page) => page.getByRole("dialog").filter({ visible: true });

test.describe("cài đặt học phí / tuition settings", () => {
  let owner: TwoFactorAccount;
  let staff: TwoFactorAccount;
  const suffix = String(randomInt(1000, 9999));
  const courseCode = `CD${suffix}`;
  let courseId = "";
  let settingsBefore: Awaited<
    ReturnType<ReturnType<typeof testDb>["tuitionSettings"]["findUnique"]>
  > = null;
  let bankBefore: Awaited<ReturnType<ReturnType<typeof testDb>["bankAccount"]["findUnique"]>> =
    null;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    owner = await createAdminAccount(project, "cd-owner", "OWNER");
    staff = await createAdminAccount(project, "cd-staff");
    settingsBefore = await db.tuitionSettings.findUnique({ where: { id: 1 } });
    bankBefore = await db.bankAccount.findUnique({ where: { id: 1 } });
    courseId = (
      await db.course.create({
        data: {
          code: `${courseCode}${project === "phone" ? "P" : "D"}`,
          name: `Khóa giá ${suffix}`,
          sessionCount: 20,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
  });

  test.afterAll(async () => {
    const db = testDb();
    if (settingsBefore) {
      const { id: _id, updatedAt: _at, ...rest } = settingsBefore;
      await db.tuitionSettings.update({ where: { id: 1 }, data: rest });
    } else {
      await db.tuitionSettings.deleteMany({ where: { id: 1 } });
    }
    await db.bankAccount.deleteMany({ where: { id: 1 } });
    if (bankBefore) {
      const { updatedAt: _at, ...rest } = bankBefore;
      await db.bankAccount.create({ data: rest });
    }
    await db.outbox.deleteMany({
      where: { type: "bankAccount.changed", aggregateId: owner.userId },
    });
  });

  test("Giáo vụ không có trang cài đặt", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto("/quan-tri/hoc-phi");
    await expect(page.getByRole("heading", { level: 1, name: "Học phí" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Cài đặt học phí" })).toHaveCount(0);
    await page.goto(PAGE);
    await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  });

  test("Chủ TT đổi số ngày nhắc và giờ gửi", async ({ page }) => {
    await signInFully(page, owner);
    await page.goto("/quan-tri/hoc-phi");
    await page.getByRole("link", { name: "Cài đặt học phí" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Cài đặt học phí" })).toBeVisible();

    await page.getByLabel("Nhắc trước hạn", { exact: true }).fill("5");
    await page.getByLabel("Giờ gửi nhắc", { exact: true }).selectOption("9");
    await expect(
      page.getByText("Ví dụ: hạn 20/12 thì HV nhận nhắc lúc 9:00 ngày 15/12.").filter({
        visible: true,
      }),
    ).toBeVisible();
    // [VI] Số ngoài khoảng thì báo ngay dưới ô. / [EN] An out-of-range number is reported under the field.
    await page.getByLabel("Số đợt", { exact: true }).fill("0");
    await submitAndSettle(page, () => page.getByRole("button", { name: "Lưu cài đặt" }).click());
    await expect(page.getByText("Nhập số từ 1 đến 12.").filter({ visible: true })).toBeVisible();
    await page.getByLabel("Số đợt", { exact: true }).fill("2");
    await submitAndSettle(page, () => page.getByRole("button", { name: "Lưu cài đặt" }).click());
    await expect(
      page
        .getByText("Đã lưu cài đặt học phí. Áp dụng cho khoản thu tạo từ bây giờ.")
        .filter({ visible: true }),
    ).toBeVisible();

    const saved = await testDb().tuitionSettings.findUniqueOrThrow({ where: { id: 1 } });
    expect(saved).toMatchObject({ reminderDaysBefore: 5, reminderHour: 9, installmentCount: 2 });
  });

  test("Chủ TT thêm tài khoản nhận tiền phải nhập lại mã 2FA", async ({ page }) => {
    await signInFully(page, owner);
    // [VI] Giả lập phiên đã nhập mã từ 1 giờ trước. / [EN] Pretend the code was entered an hour ago.
    await testDb().authSession.updateMany({
      where: { userId: owner.userId },
      data: {
        createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        twoFactorVerifiedAt: new Date(Date.now() - 60 * 60 * 1000),
      },
    });
    await page.goto(PAGE);
    await page.getByRole("button", { name: /Thêm tài khoản nhận tiền|Đổi tài khoản/ }).click();
    const dialog = dialogOf(page);
    await dialog.getByLabel("Ngân hàng").selectOption("970436");
    await dialog.getByLabel("Số tài khoản").fill("0123 456 789");
    await dialog.getByLabel("Tên chủ tài khoản").fill("Lê Thị Hoa");
    await dialog.getByLabel("Số tài khoản").click();
    await expect(dialog.getByLabel("Tên chủ tài khoản")).toHaveValue("LE THI HOA");

    await dialog.getByLabel("Mã xác thực").fill(owner.device.wrongCode());
    await submitAndSettle(page, () =>
      dialog.getByRole("button", { name: "Xác nhận và lưu" }).click(),
    );
    await expect(dialog.getByText("Mã không đúng hoặc đã dùng rồi.")).toBeVisible();

    await dialog.getByLabel("Mã xác thực").fill(await owner.device.nextCode());
    await submitAndSettle(page, () =>
      dialog.getByRole("button", { name: "Xác nhận và lưu" }).click(),
    );
    await expect(
      page
        .getByText("Đã lưu tài khoản nhận tiền. Mọi Chủ trung tâm sẽ nhận thông báo.")
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByText("0123456789").filter({ visible: true })).toBeVisible();

    const db = testDb();
    expect(await db.bankAccount.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({
      bankBin: "970436",
      accountNumber: "0123456789",
      accountName: "LE THI HOA",
    });
    const event = await db.outbox.findFirstOrThrow({
      where: { type: "bankAccount.changed", aggregateId: owner.userId },
    });
    // [VI] Sự kiện không mang số tài khoản. / [EN] The event carries no account number.
    expect(event.payload).toEqual({ changedById: owner.userId });
  });

  test("Chủ TT đặt giá theo buổi cho một khóa", async ({ page }) => {
    await signInFully(page, owner);
    await page.goto(PAGE);
    const code = (await testDb().course.findUniqueOrThrow({ where: { id: courseId } })).code;
    const row = page.getByRole("listitem").filter({ hasText: code });
    await expect(row.getByText("Chưa có giá")).toBeVisible();
    await row.getByRole("button", { name: `Sửa giá ${code}` }).click();
    const dialog = dialogOf(page);
    await dialog.getByText("Theo buổi", { exact: true }).click();
    await dialog.getByLabel("Học phí (đồng)").fill("250000");
    await submitAndSettle(page, () => dialog.getByRole("button", { name: "Lưu giá" }).click());
    await expect(
      page
        .getByText("Đã cập nhật bảng giá. Lớp và khoản thu đã tạo giữ giá cũ.")
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: code })).toContainText("/ buổi");
    expect(
      await testDb().course.findUniqueOrThrow({
        where: { id: courseId },
        select: { tuitionVnd: true, priceUnit: true },
      }),
    ).toEqual({ tuitionVnd: 250_000, priceUnit: "SESSION" });
  });
});
