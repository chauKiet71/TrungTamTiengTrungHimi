/**
 * [VI] E2E chuyển lớp, nghỉ học, hoàn phí (mục R, G2-21). Hai HV đã đóng đủ 1.600.000đ lớp A (8 buổi, đã học 2): Giáo
 *      vụ mở trang lớp A, bấm "Chuyển, bảo lưu" cạnh HV1, thấy tiền chưa học 1.200.000đ, chọn lớp B (8 buổi chưa học)
 *      thì báo đóng thêm 400.000đ, chuyển xong về bàn Học vụ. HV2 được cho nghỉ học với số hoàn gợi ý; Chủ TT duyệt;
 *      Giáo vụ bấm "Đã chi" thì ra phiếu hoàn in được. HV2 thấy số dư và khoản hoàn ở trang Học phí. GV gặp 404.
 * [EN] Transfer/withdraw/refund E2E (section R, G2-21). Two students paid 1,600,000đ in full for class A (8 sessions,
 *      2 held): staff open class A, tap "Transfer, reserve" by student 1, see 1,200,000đ unused, pick class B (8 unheld
 *      sessions) quoted at a 400,000đ top-up, and land on the Academic desk. Student 2 is withdrawn with the suggested
 *      refund; the owner approves; staff tap "Paid out" and get a printable slip. Student 2 sees the balance and the
 *      refund on their Tuition page. Teachers get a 404.
 * @req R, 7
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
const PRICE = 1_600_000;

/** [VI] `hour` giờ VN, cách hôm nay `days` ngày. / [EN] `hour` o'clock Vietnam time, `days` from today. */
function vnAt(days: number, hour: number): number {
  const vnToday = new Date(Date.now() + 7 * HOUR).toISOString().slice(0, 10);
  return Date.parse(`${vnToday}T00:00:00Z`) - 7 * HOUR + hour * HOUR + days * DAY;
}

test.describe("chuyển lớp, hoàn phí / transfers and refunds", () => {
  let staff: TwoFactorAccount;
  let owner: TwoFactorAccount;
  let teacher: TestAccount;
  let mover: TestAccount;
  let leaver: TestAccount;
  const suffix = String(randomInt(1000, 9999));
  const moverName = `Lê Chuyển ${suffix}`;
  const leaverName = `Võ Nghỉ ${suffix}`;
  const classA = `Chuyển A ${suffix}`;
  const classB = `Chuyển B ${suffix}`;
  let classAId = "";
  let classBId = "";
  let moverId = "";
  let leaverId = "";

  test.beforeAll(async () => {
    const project = test.info().project.name;
    const db = testDb();
    staff = await createAdminAccount(project, "cl-staff");
    owner = await createAdminAccount(project, "cl-owner", "OWNER");
    teacher = await createTestAccount({ project, name: "cl-gv", role: "TEACHER", onboarded: true });
    mover = await createTestAccount({ project, name: "cl-hv1", role: "STUDENT", onboarded: true });
    leaver = await createTestAccount({ project, name: "cl-hv2", role: "STUDENT", onboarded: true });
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.userId, branchId: branch.id, fullName: `Cô Chuyển ${suffix}` },
      })
    ).id;
    const makeStudent = async (userId: string, code: string, fullName: string) =>
      (
        await db.student.create({
          data: {
            userId,
            code,
            fullName,
            dateOfBirth: new Date(Date.UTC(2000, 2, 15)),
            status: "STUDYING",
          },
        })
      ).id;
    moverId = await makeStudent(mover.userId, `CL1${suffix}`, moverName);
    leaverId = await makeStudent(leaver.userId, `CL2${suffix}`, leaverName);
    const courseId = (
      await db.course.create({
        data: {
          code: `CL-${project === "phone" ? "P" : "D"}${suffix}`,
          name: `Khóa chuyển lớp ${suffix}`,
          sessionCount: 8,
          sessionMinutes: 90,
          createdById: staff.userId,
        },
      })
    ).id;
    const dayOf = (at: number) => new Date(new Date(at + 7 * HOUR).toISOString().slice(0, 10));
    const makeClass = async (name: string, firstAt: number, enrolled: number) =>
      (
        await db.class.create({
          data: {
            branchId: branch.id,
            courseId,
            name,
            mode: "OFFLINE",
            room: `P.${name}`,
            startsOn: dayOf(firstAt),
            endsOn: dayOf(firstAt + 16 * DAY),
            minStudents: 1,
            maxStudents: 10,
            enrolledCount: enrolled,
            tuitionVnd: PRICE,
            status: "ACTIVE",
            openedOn: dayOf(firstAt),
            createdById: staff.userId,
          },
        })
      ).id;
    // [VI] Lớp A: buổi 1 cách đây 3 ngày, 2 ngày một buổi (đã học 2). Lớp B: bắt đầu sau 2 ngày, khác giờ.
    // [EN] Class A: lesson 1 three days ago, every 2 days (2 held). Class B: starts in 2 days, another hour.
    const aFirst = vnAt(-3, 18.5);
    const bFirst = vnAt(2, 20.5);
    classAId = await makeClass(classA, aFirst, 2);
    classBId = await makeClass(classB, bFirst, 0);
    for (const [classId, first, room] of [
      [classAId, aFirst, `P.${classA}`],
      [classBId, bFirst, `P.${classB}`],
    ] as const) {
      for (let lesson = 1; lesson <= 8; lesson += 1) {
        const startsAt = first + (lesson - 1) * 2 * DAY;
        await db.classSession.create({
          data: {
            classId,
            lessonNo: lesson,
            startsAt: new Date(startsAt),
            endsAt: new Date(startsAt + 90 * 60_000),
            teacherId,
            online: false,
            room,
            roomKey: room.toLowerCase(),
            createdById: staff.userId,
          },
        });
      }
    }
    // [VI] Mỗi HV vào lớp A từ ngày đầu và đã đóng đủ tiền mặt. / [EN] Each student joined A on day one, paid in cash.
    for (const studentId of [moverId, leaverId]) {
      const enrollment = await db.enrollment.create({
        data: { classId: classAId, studentId, joinedOn: dayOf(aFirst) },
      });
      const charge = await db.charge.create({
        data: {
          enrollmentId: enrollment.id,
          studentId,
          classId: classAId,
          listPriceVnd: PRICE,
          amountVnd: PRICE,
          paidVnd: PRICE,
          status: "PAID",
          billedFrom: dayOf(aFirst),
          installments: {
            create: {
              seq: 1,
              amountVnd: PRICE,
              paidVnd: PRICE,
              paidAt: new Date(aFirst),
              dueOn: dayOf(aFirst),
              originalDueOn: dayOf(aFirst),
            },
          },
        },
        include: { installments: true },
      });
      await db.tuitionPayment.create({
        data: {
          chargeId: charge.id,
          installmentId: charge.installments[0]?.id ?? "",
          studentId,
          amountVnd: PRICE,
          method: "CASH",
          receivedAt: new Date(aFirst),
          recordedById: staff.userId,
        },
      });
    }
  });

  test("Giáo vụ chuyển HV sang lớp đắt hơn phần còn lại: báo đóng thêm 400.000 đ", async ({
    page,
  }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/lop-hoc/${classAId}`);
    await page
      .getByRole("link", { name: `Chuyển lớp, bảo lưu hoặc cho ${moverName} nghỉ học` })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: moverName })).toBeVisible();
    const settlement = page.getByTestId("settlement");
    await expect(settlement).toContainText("2/8 buổi");
    await expect(settlement).toContainText("1.200.000 đ");

    const transfer = page.getByTestId("move-transfer");
    const choice = transfer.locator("label").filter({ hasText: classB });
    await expect(choice).toContainText("Đóng thêm 400.000 đ");
    await choice.click();
    await transfer.getByRole("button", { name: "Chuyển lớp" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Chuyển lớp" }).click();
    await expect(page).toHaveURL(/\/quan-tri\/hoc-vu\?xong=chuyen-lop/);
    await expect(page.getByText(/^Đã chuyển lớp\./)).toBeVisible();
    await expect(page.getByTestId("transfers")).toContainText(moverName);

    const db = testDb();
    const moved = await db.classTransfer.findFirstOrThrow({ where: { studentId: moverId } });
    expect(moved.toClassId).toBe(classBId);
    expect(moved.topUpVnd).toBe(400_000);
    const active = await db.enrollment.findMany({
      where: { studentId: moverId, leftOn: null },
      select: { classId: true },
    });
    expect(active.map((row) => row.classId)).toEqual([classBId]);
  });

  test("Giáo vụ cho HV nghỉ học, đề xuất hoàn phí chờ Chủ TT", async ({ page }) => {
    await signInFully(page, staff);
    await page.goto(`/quan-tri/lop-hoc/${classAId}`);
    await page
      .getByRole("link", { name: `Chuyển lớp, bảo lưu hoặc cho ${leaverName} nghỉ học` })
      .click();
    const withdraw = page.getByTestId("move-withdraw");
    await withdraw.getByRole("button", { name: "Cho nghỉ học" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cho nghỉ học" }).click();
    await expect(page).toHaveURL(/\/quan-tri\/hoc-vu\?xong=nghi-hoc/);
    const proposed = page.getByTestId("refund-proposed");
    await expect(proposed).toContainText(leaverName);
    await expect(proposed).toContainText("Chờ Chủ trung tâm duyệt");
  });

  test("Chủ TT duyệt, Giáo vụ chi tiền và in phiếu hoàn", async ({ browser }) => {
    const db = testDb();
    const refund = await db.refund.findFirstOrThrow({ where: { studentId: leaverId } });
    expect(refund.status).toBe("PROPOSED");
    expect(refund.amountVnd).toBe(refund.suggestedVnd);
    expect(refund.suggestedVnd).toBeLessThanOrEqual(1_200_000);

    const ownerPage = await browser.newPage();
    await signInFully(ownerPage, owner);
    await ownerPage.goto("/quan-tri/hoc-vu");
    await ownerPage
      .getByTestId("refund-proposed")
      .getByRole("button", { name: new RegExp(`^Duyệt hoàn: ${leaverName}`) })
      .click();
    await expect(ownerPage).toHaveURL(/xong=duyet-hoan/);
    await expect(ownerPage.getByTestId("refund-approved")).toContainText(leaverName);
    await ownerPage.close();

    const staffPage = await browser.newPage();
    await signInFully(staffPage, staff);
    await staffPage.goto("/quan-tri/hoc-vu");
    await staffPage
      .getByTestId("refund-approved")
      .getByRole("button", { name: new RegExp(`^Đã chi: ${leaverName}`) })
      .click();
    await staffPage.getByRole("dialog").getByRole("button", { name: "Đã chi" }).click();
    await expect(staffPage).toHaveURL(/\/hoc-phi\/phieu-hoan\/.+\?xong=da-chi/);
    await expect(
      staffPage.getByRole("heading", { level: 1, name: "Phiếu hoàn học phí" }),
    ).toBeVisible();
    await expect(staffPage.getByRole("button", { name: "In phiếu hoàn" })).toBeVisible();
    await staffPage.close();

    const paid = await db.refund.findUniqueOrThrow({ where: { id: refund.id } });
    expect(paid.status).toBe("PAID");
  });

  test("HV thấy số dư và khoản hoàn; GV gặp 404 ở bàn Học vụ", async ({ browser }) => {
    const studentPage = await browser.newPage();
    await signInFully(studentPage, leaver);
    await studentPage.goto("/hoc-phi");
    const card = studentPage.getByTestId("balance-ledger");
    await expect(card).toContainText("Số dư học phí");
    await expect(card).toContainText("Đã hoàn");
    await studentPage.close();

    const teacherPage = await browser.newPage();
    await signInFully(teacherPage, teacher);
    await teacherPage.goto("/quan-tri/hoc-vu");
    await expect(
      teacherPage.getByRole("heading", { level: 1, name: "Không tìm thấy trang" }),
    ).toBeVisible();
    await teacherPage.close();
  });
});
