/**
 * [VI] E2E lịch hẹn tuyển sinh (mục Q, G2B-02): Giáo vụ đặt hẹn ở trang lead (ngày đã qua bị báo lỗi dưới ô), đặt
 *      học thử thì lead sang "Hẹn test/học thử"; tới giờ, lượt nhắc của worker tạo thông báo "Đến giờ học thử" (chỉ
 *      mã lead, không tên) hiện ở trang Thông báo; trang Tuyển sinh có "Lịch hẹn hôm nay của bạn" gắn nhãn "Quá giờ",
 *      trang chủ có thẻ việc "Lịch hẹn tuyển sinh"; bấm "Xong" đóng lịch và ghi lần liên hệ.
 * [EN] Enrolment appointment E2E (section Q, G2B-02): staff book on the lead page (a past date shows a field error);
 *      booking a trial moves the lead to "scheduled"; when due, the worker's reminder pass creates a "time for the
 *      trial" notification (lead code only, no name) on the Notifications page; the Enrolment page lists "Your
 *      appointments today" tagged "Overdue" and home shows an "Enrolment appointments" task; "Done" closes it and
 *      records a contact.
 * @req Q, 10
 */
import { expect, test } from "@playwright/test";
import { leadsRuntime, remindDueAppointments } from "@ttt/domain/leads";
import { randomInt } from "node:crypto";
import { createAdminAccount, testDb, type TwoFactorAccount } from "./support/accounts";
import { signInFully } from "./support/ui";

test.describe.configure({ mode: "serial" });

const HOUR = 3_600_000;
/** [VI] "YYYY-MM-DD" theo giờ VN. / [EN] Vietnam-time "YYYY-MM-DD". */
const vnIso = (at: number) => new Date(at + 7 * HOUR).toISOString().slice(0, 10);

test.describe("lịch hẹn tuyển sinh / lead appointments", () => {
  let staff: TwoFactorAccount;
  let leadId = "";
  const leadName = `Minh Học Thử ${String(randomInt(1000, 9999))}`;

  test.beforeAll(async () => {
    staff = await createAdminAccount(test.info().project.name, "hen-staff");
    const now = new Date();
    leadId = (
      await testDb().lead.create({
        data: {
          fullName: leadName,
          phone: `09${String(randomInt(10_000_000, 99_999_999))}`,
          source: "WEBSITE",
          need: "COMMUNICATION",
          consentAt: now,
          consentMethod: "ONLINE_FORM",
          lastContactAt: now,
          createdById: staff.userId,
        },
      })
    ).id;
  });

  test("Giáo vụ đặt lịch học thử, lead chuyển sang Hẹn test/học thử", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/tuyen-sinh/${leadId}`);
    const block = page.getByRole("region", { name: "Lịch hẹn" });
    await expect(block.getByText("Chưa có lịch hẹn nào.", { exact: false })).toBeVisible();

    // [VI] Ngày đã qua thì báo lỗi dưới ô. / [EN] A past date shows a field error.
    await block.getByLabel("Ngày hẹn").fill(vnIso(Date.now() - 48 * HOUR));
    await block.getByRole("button", { name: "Đặt lịch hẹn" }).click();
    await expect(block.getByText("Giờ hẹn đã qua, chọn giờ muộn hơn.")).toBeVisible();

    await block.getByLabel("Ngày hẹn").fill(vnIso(Date.now() + 24 * HOUR));
    await block.getByLabel("Giờ hẹn").fill("18:30");
    await block.getByRole("radio", { name: "Học thử" }).click();
    await block.getByLabel("Ghi chú").fill("Học thử lớp giao tiếp tối");
    await block.getByRole("button", { name: "Đặt lịch hẹn" }).click();

    await expect(page).toHaveURL(/\?xong=da-hen-chuyen$/);
    await expect(page.getByText(/^Đã đặt lịch hẹn và chuyển lead sang/)).toBeVisible();
    await expect(block.getByText("Học thử lớp giao tiếp tối")).toBeVisible();
    const lead = await testDb().lead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("SCHEDULED");
    const appointment = await testDb().leadAppointment.findFirstOrThrow({ where: { leadId } });
    expect(appointment).toMatchObject({
      kind: "TRIAL_LESSON",
      status: "PLANNED",
      assigneeId: staff.userId,
    });
  });

  test("Tới giờ hẹn: có thông báo nhắc, thẻ lịch hôm nay và thẻ việc trang chủ", async ({
    page,
  }) => {
    // [VI] Giả như giờ hẹn vừa tới rồi chạy một lượt nhắc như worker.
    // [EN] Pretend the time just arrived, then run one reminder pass like the worker.
    await testDb().leadAppointment.updateMany({
      where: { leadId },
      data: { at: new Date(Date.now() - 60_000) },
    });
    await remindDueAppointments(leadsRuntime());
    await remindDueAppointments(leadsRuntime());

    await signInFully(page, staff);
    await page.goto("/thong-bao");
    const reminder = page.getByText(/^Đến giờ học thử: lead TS-\d{6}$/);
    await expect(reminder).toHaveCount(1);
    await expect(page.getByText(leadName)).toHaveCount(0);

    await page.goto("/quan-tri/tuyen-sinh");
    const today = page.getByRole("region", { name: "Lịch hẹn hôm nay của bạn" });
    const row = today.getByRole("listitem").filter({ hasText: leadName });
    await expect(row).toContainText("Học thử");
    await expect(row).toContainText("Quá giờ");

    await page.goto("/");
    await expect(page.getByText("Lịch hẹn tuyển sinh", { exact: true })).toBeVisible();
  });

  test("Bấm Xong để đóng lịch hẹn", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/tuyen-sinh/${leadId}`);
    const block = page.getByRole("region", { name: "Lịch hẹn" });
    await block.getByRole("button", { name: /^Xong: Học thử/ }).click();
    await expect(page).toHaveURL(/\?xong=hen-xong$/);
    await expect(page.getByText("Đã ghi lịch hẹn là xong và ghi lần liên hệ.")).toBeVisible();
    await expect(block.getByText("Đã xong")).toBeVisible();
    const appointment = await testDb().leadAppointment.findFirstOrThrow({ where: { leadId } });
    expect(appointment.status).toBe("DONE");
  });
});
