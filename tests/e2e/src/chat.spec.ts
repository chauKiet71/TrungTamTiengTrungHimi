/**
 * [VI] E2E chat (4N, 4O, 6.5, G3-14): HV vào "Bạn bè" bấm "Nhắn tin" với bạn cùng lớp, gửi số điện thoại thì tin bị
 *      che và hiện cảnh báo; bạn kia thấy chấm số chưa đọc trên nút Tin nhắn và chỉ thấy bản đã che; GV gửi tin vào nhóm
 *      lớp (có nút gửi tệp), HV thấy tin GV nhưng không có nút gửi tệp; HV nhắn hộp thư Trung tâm, Chủ TT trả lời và HV
 *      thấy câu trả lời dưới tên "Trung tâm"; Chủ TT mở "Giám sát chat" xem bản gốc (ghi nhật ký) rồi tạm khóa chat HV;
 *      HV bị khóa không gửi được tin 1-1 nhưng vẫn nhắn được hộp thư Trung tâm.
 * [EN] Chat E2E (4N, 4O, 6.5, G3-14): a student opens "Friends", clicks "Message" on a classmate friend, sends a phone
 *      number and sees it masked with a warning; the friend sees an unread badge on the Messages button and only the
 *      masked text; the teacher posts in the class group (with an attach button), the student sees it without one; the
 *      student writes to the centre inbox, the owner answers and the student sees it under "Trung tâm"; the owner opens
 *      "Chat oversight", views the original (audited) and suspends the student's chat; the suspended student cannot
 *      post 1-1 but can still write to the centre inbox.
 * @req 4N, 4O, 6.1, 6.5, 7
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
import { signInFully } from "./support/ui";

// [VI] Các bước nối tiếp nhau trên cùng các cuộc trò chuyện. / [EN] Steps build on the same conversations.
test.describe.configure({ mode: "serial" });

const DAY = 86_400_000;
const PHONE = "0912345678";
const MASKED_PHONE = "091********78";
const WARNING = "Hệ thống đã ẩn thông tin liên lạc theo quy định của trung tâm.";

/** [VI] Mở một cuộc trò chuyện từ trang Tin nhắn theo tên. / [EN] Opens a conversation from Messages by title. */
async function openConversation(page: Page, title: string): Promise<void> {
  await page.goto("/tin-nhan");
  await page.getByTestId("conversation-row").filter({ hasText: title }).first().click();
  await expect(page.getByTestId("chat-title")).toHaveText(title);
}

/** [VI] Gõ và gửi một tin bằng Enter. / [EN] Types a message and sends it with Enter. */
async function send(page: Page, text: string): Promise<void> {
  const box = page.getByRole("textbox", { name: "Soạn tin nhắn" });
  await box.fill(text);
  await box.press("Enter");
}

test.describe("chat / tin nhắn", () => {
  let owner: TwoFactorAccount;
  let teacher: TestAccount;
  let alice: TestAccount;
  let bob: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const className = `Lớp chat ${suffix}`;

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const tag = project === "phone" ? "P" : "D";
    const db = testDb();
    owner = await createAdminAccount(project, `chown${suffix}`, "OWNER");
    teacher = await createTestAccount({
      project,
      name: `chgv${suffix}`,
      role: "TEACHER",
      onboarded: true,
    });
    alice = await createTestAccount({
      project,
      name: `cha${suffix}`,
      role: "STUDENT",
      onboarded: true,
    });
    bob = await createTestAccount({
      project,
      name: `chb${suffix}`,
      role: "STUDENT",
      onboarded: true,
    });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Chat ${suffix}` },
      })
    ).id;
    const studentIds: string[] = [];
    for (const [index, account] of [alice, bob].entries()) {
      const created = await db.student.create({
        data: {
          userId: account.userId,
          code: `CH${tag}${suffix}${String(index)}`,
          fullName: `Học viên chat ${suffix} ${String(index)}`,
          dateOfBirth: new Date(Date.UTC(2000, 0, 15)),
          status: "STUDYING",
        },
      });
      studentIds.push(created.id);
    }
    const courseId = (
      await db.course.create({
        data: {
          code: `CH-${tag}${suffix}`,
          name: `Khóa chat ${suffix}`,
          sessionCount: 10,
          sessionMinutes: 90,
          createdById: owner.userId,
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
          room: `P.CH${suffix}`,
          startsOn: startDay,
          endsOn: new Date(startDay.getTime() + 90 * DAY),
          minStudents: 1,
          maxStudents: 10,
          enrolledCount: 2,
          tuitionVnd: 3_000_000,
          status: "ACTIVE",
          openedOn: startDay,
          createdById: owner.userId,
        },
      })
    ).id;
    await db.classTeacher.create({
      data: { classId, teacherId, assignedAt: startDay, assignedById: owner.userId },
    });
    for (const studentId of studentIds) {
      await db.enrollment.create({ data: { classId, studentId, joinedOn: startDay } });
    }
    // [VI] Không có tiến trình xử lý sự kiện trong E2E: tạo sẵn nhóm lớp và quan hệ bạn bè.
    // [EN] No event worker in E2E: seed the class group and the friendship directly.
    await db.conversation.create({
      data: {
        kind: "CLASS",
        classId,
        title: className,
        members: {
          create: [teacher, alice, bob].map((account) => ({
            userId: account.userId,
            joinedAt: startDay,
          })),
        },
      },
    });
    const [low, high] = [alice.userId, bob.userId].sort();
    await db.friendship.create({ data: { userLowId: low ?? "", userHighId: high ?? "" } });
  });

  test("HV nhắn 1-1 cho bạn: số điện thoại bị che, hiện cảnh báo", async ({ page }) => {
    await signInFully(page, alice);
    await page.goto("/ban-be");
    await page.getByRole("button", { name: `Nhắn tin với ${bob.displayName}` }).click();
    await expect(page.getByTestId("chat-title")).toHaveText(bob.displayName);
    await send(page, `Gọi mình số ${PHONE} nhé`);
    const mine = page.getByTestId("chat-message").filter({ hasText: MASKED_PHONE });
    await expect(mine).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: WARNING })).toBeVisible();
    await expect(page.getByRole("log").getByText(PHONE)).toHaveCount(0);
  });

  test("bạn kia thấy chấm chưa đọc và chỉ thấy bản đã che", async ({ page }) => {
    await signInFully(page, bob);
    await expect(page.getByTestId("chat-button")).toHaveAccessibleName("Tin nhắn, 1 chưa đọc");
    await page.getByTestId("chat-button").click();
    await page.getByTestId("conversation-row").filter({ hasText: alice.displayName }).click();
    await expect(page.getByTestId("chat-title")).toHaveText(alice.displayName);
    await expect(page.getByRole("log").getByText(`Gọi mình số ${MASKED_PHONE} nhé`)).toBeVisible();
    await expect(page.getByRole("log").getByText(PHONE)).toHaveCount(0);
    await send(page, "Ok bạn, mai gặp ở lớp");
    await expect(
      page.getByTestId("chat-message").filter({ hasText: "Ok bạn, mai gặp ở lớp" }),
    ).toHaveAttribute("data-mine", "true");
  });

  test("GV gửi tin vào nhóm lớp, có nút gửi tệp", async ({ page }) => {
    await signInFully(page, teacher);
    await openConversation(page, className);
    await expect(page.getByRole("button", { name: "Gửi ảnh hoặc tệp" })).toBeVisible();
    await send(page, "Chào cả lớp, tối nay học bài 5 nhé");
    await expect(
      page.getByTestId("chat-message").filter({ hasText: "Chào cả lớp, tối nay học bài 5 nhé" }),
    ).toBeVisible();
  });

  test("HV thấy tin GV trong nhóm, nhắn hộp thư Trung tâm", async ({ page }) => {
    await signInFully(page, alice);
    await openConversation(page, className);
    await expect(
      page.getByRole("log").getByText("Chào cả lớp, tối nay học bài 5 nhé"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Gửi ảnh hoặc tệp" })).toHaveCount(0);
    await page.goto("/tin-nhan");
    await page.getByRole("button", { name: /Nhắn Trung tâm/ }).click();
    await expect(page.getByTestId("chat-title")).toHaveText("Trung tâm");
    await send(page, "Em hỏi lịch học tuần sau ạ");
    await expect(page.getByRole("log").getByText("Em hỏi lịch học tuần sau ạ")).toBeVisible();
  });

  test("Chủ TT trả lời hộp thư, xem bản gốc có nhật ký, tạm khóa chat HV", async ({ page }) => {
    await signInFully(page, owner);
    await openConversation(page, alice.displayName);
    await expect(page.getByRole("log").getByText("Em hỏi lịch học tuần sau ạ")).toBeVisible();
    await send(page, "Lịch không đổi em nhé");
    await expect(page.getByRole("log").getByText("Lịch không đổi em nhé")).toBeVisible();

    await page.goto("/quan-tri/giam-sat-chat");
    const row = page
      .getByTestId("flagged-row")
      .filter({ hasText: alice.displayName })
      .filter({ hasText: MASKED_PHONE });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Xem bản gốc" }).click();
    await expect(page.getByTestId("original-text")).toContainText(PHONE);
    await page.keyboard.press("Escape");
    const audits = await testDb().auditLog.count({
      where: { actorId: owner.userId, action: "message.originalViewed" },
    });
    expect(audits).toBeGreaterThanOrEqual(1);

    await row.getByRole("button", { name: "Tạm khóa chat" }).click();
    const dialog = page.getByRole("dialog").filter({ visible: true });
    await dialog.getByLabel("Thời gian khóa").selectOption("1");
    await dialog
      .getByLabel("Lý do (người bị khóa sẽ thấy)")
      .fill("Gửi số điện thoại cá nhân trong chat");
    await dialog.getByRole("button", { name: "Tạm khóa", exact: true }).click();
    await expect(page.getByText("Đã tạm khóa chat và báo cho người bị khóa.")).toBeVisible();
    const suspension = await testDb().chatSuspension.findFirst({
      where: { userId: alice.userId, liftedAt: null },
    });
    expect(suspension).not.toBeNull();
  });

  test("HV thấy trả lời của Trung tâm; bị khóa thì không gửi 1-1 được", async ({ page }) => {
    await signInFully(page, alice);
    await openConversation(page, "Trung tâm");
    await expect(page.getByRole("log").getByText("Lịch không đổi em nhé")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Soạn tin nhắn" })).toBeVisible();
    await openConversation(page, bob.displayName);
    await expect(page.getByTestId("chat-blocked")).toHaveText(
      "Tài khoản của bạn đang bị tạm khóa chat.",
    );
    await expect(page.getByRole("textbox", { name: "Soạn tin nhắn" })).toHaveCount(0);
  });
});
