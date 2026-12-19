/**
 * [VI] Test tích hợp học phí (G2-07) với Postgres thật: lớp "Đang tuyển" chưa sinh khoản thu, mở lớp thì sinh cho HV
 *      `billing=auto` (một lần, chạy lại không trùng), HV vào lớp đang học thì sinh ngay; tiền mặt có biên nhận và phát
 *      `tuitionPayment.recorded`, không thu quá số còn thiếu; gia hạn; Giáo vụ giảm trong mức, vượt mức thì chờ Chủ TT
 *      duyệt; hủy khoản thu qua đề xuất → duyệt; HV chỉ thấy phần mình.
 * [EN] Tuition integration tests (G2-07) against a real Postgres: recruiting classes are not billed, opening bills the
 *      `billing=auto` students (once, reruns do not duplicate), joining a running class bills at once; cash has a
 *      receipt and emits `tuitionPayment.recorded`, never more than owed; extensions; staff discounts within the
 *      limit, over-limit ones wait for an owner; voids go propose → approve; students see only their own.
 *      G2-12: chỉ Chủ TT xem/lưu cài đặt; bật chuyển khoản cần tài khoản; đổi tài khoản phải vừa nhập 2FA, ghi audit chỉ 4
 *      số cuối và phát `bankAccount.changed`; Giáo vụ tạo khóa không có giá, chỉ Chủ TT đặt giá ở bảng giá.
 *      G2-12: only owners view/save settings; transfers need an account; changing it needs a fresh 2FA, audits only the
 *      last 4 digits and emits `bankAccount.changed`; staff-created courses are unpriced, only owners set prices.
 * @req I.1, I.2, I.3, Q, 7
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { addStudent, createClass, openClass, type ClassesDeps } from "../classes";
import { createCourse, setCoursePrice, updateCourse } from "../courses";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { createTeacherAccount } from "../teachers";
import {
  addDays,
  applyDiscount,
  approvalQueue,
  billEnrollment,
  billOpenedClass,
  chargeDetail,
  createChargeConsumer,
  debtList,
  decideApproval,
  extendInstallment,
  myTuition,
  paymentOptions,
  receiptView,
  recordCashPayment,
  tuitionCounts,
  requestVoid,
  runTuitionReminders,
  tuitionSettingsPage,
  updateBankAccount,
  updateTuitionSettings,
  type TuitionDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const iso = (day: Date) => day.toISOString().slice(0, 10);

describe.skipIf(!hasInfra)("tuition (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: TuitionDeps;
  let classDeps: ClassesDeps;
  let owner: SessionView;
  let staff: SessionView;
  let branchId: string;
  let settingsExisted = false;
  let settingsOriginal: Awaited<ReturnType<typeof db.tuitionSettings.findUnique>> = null;
  const users: string[] = [];
  const students: string[] = [];
  const classes: string[] = [];
  const courses: string[] = [];
  let seq = 0;

  let classId: string;
  /** [VI] Các HV của lớp thử, mỗi người có tài khoản. / [EN] The test class's students, each with an account. */
  let learners: { studentId: string; enrollmentId: string; session: SessionView }[] = [];

  async function signInAs(username: string, password: string): Promise<SessionView> {
    const result = await signIn(accounts, { username, password });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function sessionAs(role: "OWNER" | "STAFF"): Promise<SessionView> {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `hp${run}.${String(seq)}`,
        displayName: role === "OWNER" ? "Chủ TT Học phí" : "Giáo vụ Học phí",
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: role === "OWNER" ? null : branchId } },
      },
    });
    users.push(user.id);
    return signInAs(user.username, PASSWORD);
  }

  async function newLearner(n: number) {
    const user = await db.user.create({
      data: {
        username: `hp${run}.hv${String(n)}`,
        displayName: `HV Học phí ${String(n)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role: "STUDENT", branchId } },
      },
    });
    users.push(user.id);
    const row = await db.student.create({
      data: {
        userId: user.id,
        code: `P${run}${String(n)}`,
        fullName: `Lê Văn ${["An", "Bảo", "Cường", "Dũng"][n] ?? "Em"}`,
        dateOfBirth: new Date(Date.UTC(2000, 1, 1)),
        status: "STUDYING",
      },
    });
    students.push(row.id);
    const added = await addStudent(classDeps, staff, { classId, studentId: row.id });
    if (!added.ok) throw new Error(`add failed: ${added.reason}`);
    const enrollment = await db.enrollment.findFirstOrThrow({
      where: { classId, studentId: row.id },
      select: { id: true },
    });
    return {
      studentId: row.id,
      enrollmentId: enrollment.id,
      session: await signInAs(user.username, PASSWORD),
    };
  }

  const chargeOf = (enrollmentId: string) =>
    db.charge.findUnique({
      where: { enrollmentId },
      include: { installments: { orderBy: { seq: "asc" } } },
    });

  beforeAll(async () => {
    db = getDb();
    branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    const base = { db, transact: transactionRunner(db), now: () => new Date() };
    deps = base;
    classDeps = base;
    // [VI] Chia 2 đợt cho test; trả lại như cũ ở afterAll. / [EN] Two installments for the test; restored afterwards.
    settingsOriginal = await db.tuitionSettings.findUnique({ where: { id: 1 } });
    settingsExisted = settingsOriginal !== null;
    await db.tuitionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, installmentCount: 2 },
      update: {
        installmentCount: 2,
        firstDueDays: 7,
        installmentGapDays: 30,
        staffDiscountMaxPercent: 10,
      },
    });
    owner = await sessionAs("OWNER");
    staff = await sessionAs("STAFF");

    const teacher = await createTeacherAccount({ ...base, files: createMemoryFileStore() }, staff, {
      fullName: "Cô Học phí",
      username: `hp${run}.gv`,
      branchId,
    });
    if (!teacher.ok) throw new Error(`teacher failed: ${teacher.reason}`);
    users.push(teacher.userId);
    const course = await createCourse(base, staff, {
      code: `hp${run}`,
      name: "Học phí thử",
      level: "HSK2",
      sessionCount: "24",
      sessionMinutes: "90",
      tuition: "3.000.000",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    courses.push(course.courseId);
    const created = await createClass(classDeps, staff, {
      courseId: course.courseId,
      name: `Lớp Học phí ${run}`,
      mode: "ONLINE",
      room: "",
      startsOn: "2027-03-01",
      endsOn: "2027-06-30",
      minStudents: "2",
      maxStudents: "10",
      tuition: "3.000.000",
      note: "",
      slots: [{ weekday: "2", start: "18:30", duration: "90" }],
      teacherId: teacher.teacherId,
      acceptClashes: true,
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    classId = created.classId;
    classes.push(classId);
    learners = [await newLearner(0), await newLearner(1), await newLearner(2)];
    // [VI] HV 2 nhập kèm công nợ đầu kỳ: không tự thu. / [EN] Student 2 carries opening debt: never auto-billed.
    await db.enrollment.update({
      where: { id: learners[2]?.enrollmentId ?? "" },
      data: { billing: "NONE" },
    });
  });

  afterAll(async () => {
    const charges = await db.charge.findMany({
      where: { classId: { in: classes } },
      select: { id: true },
    });
    const chargeIds = charges.map((row) => row.id);
    const payments = await db.tuitionPayment.findMany({
      where: { chargeId: { in: chargeIds } },
      select: { id: true },
    });
    await db.receipt.deleteMany({ where: { paymentId: { in: payments.map((row) => row.id) } } });
    await db.tuitionPayment.deleteMany({ where: { chargeId: { in: chargeIds } } });
    await db.charge.deleteMany({ where: { id: { in: chargeIds } } });
    const enrollments = await db.enrollment.findMany({
      where: { classId: { in: classes } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: {
        aggregateId: {
          in: [
            ...classes,
            ...enrollments.map((item) => item.id),
            ...payments.map((item) => item.id),
          ],
        },
      },
    });
    await db.enrollment.deleteMany({ where: { classId: { in: classes } } });
    await db.classSession.deleteMany({ where: { classId: { in: classes } } });
    await db.class.deleteMany({ where: { id: { in: classes } } });
    await db.course.deleteMany({ where: { id: { in: courses } } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    // [VI] Trả lại nguyên dòng cài đặt cũ (kể cả khi test giữa chừng hỏng). / [EN] Restore the original settings row.
    if (!settingsExisted) await db.tuitionSettings.deleteMany({ where: { id: 1 } });
    else if (settingsOriginal) {
      const { id: _id, updatedAt: _at, ...rest } = settingsOriginal;
      await db.tuitionSettings.update({ where: { id: 1 }, data: rest });
    }
    await db.$disconnect();
  });

  it("waits for class.opened, then bills auto enrollments once", async () => {
    const [a, b, c] = learners;
    if (!a || !b || !c) throw new Error("no learners");
    // [VI] Lớp còn "Đang tuyển": consumer bỏ qua. / [EN] Still recruiting: the consumer skips.
    expect(await db.$transaction((tx) => billEnrollment(tx, a.enrollmentId))).toBe("skipped");
    expect(await chargeOf(a.enrollmentId)).toBeNull();

    expect(await openClass(classDeps, staff, classId)).toMatchObject({ ok: true });
    expect(await db.$transaction((tx) => billOpenedClass(tx, classId))).toBe(2);
    expect(await db.$transaction((tx) => billOpenedClass(tx, classId))).toBe(0);
    expect(await db.$transaction((tx) => billEnrollment(tx, a.enrollmentId))).toBe("exists");
    expect(await chargeOf(c.enrollmentId)).toBeNull();

    const charge = await chargeOf(b.enrollmentId);
    const today = vnToday(new Date());
    expect(charge).toMatchObject({
      listPriceVnd: 3_000_000,
      amountVnd: 3_000_000,
      paidVnd: 0,
      status: "OPEN",
    });
    expect(charge?.installments.map((row) => [row.seq, row.amountVnd, iso(row.dueOn)])).toEqual([
      [1, 1_500_000, iso(addDays(today, 7))],
      [2, 1_500_000, iso(addDays(today, 37))],
    ]);

    // [VI] `billing=none` đi qua consumer cũng không sinh gì. / [EN] `billing=none` through the consumer bills nothing.
    await db.$transaction((tx) =>
      createChargeConsumer.handle(tx, {
        eventId: "00000000-0000-7000-8000-000000000000",
        type: "enrollment.added",
        version: 1,
        aggregateId: c.enrollmentId,
        occurredAt: new Date().toISOString(),
        actor: { kind: "system", id: "test" },
        correlationId: "test",
        payload: {
          enrollmentId: c.enrollmentId,
          classId,
          studentId: c.studentId,
          userId: c.session.user.id,
          origin: "import",
          billing: "none",
        },
      }),
    );
    expect(await chargeOf(c.enrollmentId)).toBeNull();
  });

  it("bills a student who joins a running class right away", async () => {
    const late = await newLearner(3);
    learners.push(late);
    expect(await db.$transaction((tx) => billEnrollment(tx, late.enrollmentId))).toBe("created");
    expect((await chargeOf(late.enrollmentId))?.installments).toHaveLength(2);
  });

  it("records cash with a receipt and an event, never more than owed", async () => {
    const a = learners[0];
    if (!a) throw new Error("no learner");
    const charge = await chargeOf(a.enrollmentId);
    const first = charge?.installments[0];
    if (!charge || !first) throw new Error("no charge");

    expect(
      await recordCashPayment(deps, a.session, { installmentId: first.id, amount: "1.000.000" }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(
      await recordCashPayment(deps, staff, { installmentId: first.id, amount: "1.500.001" }),
    ).toEqual({ ok: false, reason: "too_much" });
    expect(
      await recordCashPayment(deps, staff, { installmentId: first.id, amount: "abc" }),
    ).toEqual({ ok: false, reason: "amount_invalid" });

    // [VI] G2-10: trang chủ admin cộng số đã thu trong tháng. / [EN] G2-10: the admin home sums this month's takings.
    const countsBefore = await tuitionCounts(deps, staff);
    expect(await tuitionCounts(deps, a.session)).toBeNull();
    const partial = await recordCashPayment(deps, staff, {
      installmentId: first.id,
      amount: "1.000.000",
      note: "Mẹ đóng hộ",
    });
    expect(partial).toMatchObject({ ok: true, installmentStatus: "partial" });
    if (!partial.ok) throw new Error("payment failed");
    expect(partial.receiptCode).toMatch(/^BN-\d{6,}$/);

    const event = await db.outbox.findFirst({
      where: {
        type: "tuitionPayment.recorded",
        payload: { path: ["chargeId"], equals: charge.id },
      },
    });
    expect(event?.payload).toMatchObject({
      amountVnd: 1_000_000,
      method: "cash",
      installmentStatus: "partial",
      studentId: a.studentId,
      userId: a.session.user.id,
    });

    expect(
      await recordCashPayment(deps, owner, { installmentId: first.id, amount: "500.000" }),
    ).toMatchObject({ ok: true, installmentStatus: "paid" });
    expect(await recordCashPayment(deps, staff, { installmentId: first.id, amount: "1" })).toEqual({
      ok: false,
      reason: "already_paid",
    });
    const after = await chargeOf(a.enrollmentId);
    expect(after).toMatchObject({ paidVnd: 1_500_000, status: "OPEN" });
    const countsAfter = await tuitionCounts(deps, staff);
    expect((countsAfter?.collectedVnd ?? 0) - (countsBefore?.collectedVnd ?? 0)).toBe(1_500_000);
    expect((countsAfter?.collectedCount ?? 0) - (countsBefore?.collectedCount ?? 0)).toBe(2);
    expect(after?.installments[0]?.paidAt).not.toBeNull();

    const receipt = await receiptView(deps, a.session, partial.receiptId);
    expect(receipt).toMatchObject({
      ok: true,
      view: {
        amountVnd: 1_000_000,
        amountWords: "Một triệu đồng",
        installmentSeq: 1,
        installmentCount: 2,
        staffView: false,
        recordedByName: null,
      },
    });
    const other = learners[1];
    if (!other) throw new Error("no learner");
    expect(await receiptView(deps, other.session, partial.receiptId)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await receiptView(deps, staff, partial.receiptId)).toMatchObject({
      ok: true,
      view: { staffView: true, recordedByName: "Giáo vụ Học phí" },
    });
  });

  it("extends a due date with a reason, keeping the original", async () => {
    const b = learners[1];
    const second = (await chargeOf(b?.enrollmentId ?? ""))?.installments[1];
    if (!second) throw new Error("no installment");
    const today = vnToday(new Date());
    const input = { installmentId: second.id, reason: "HV xin lùi lương về" };
    expect(
      await extendInstallment(deps, staff, { ...input, dueOn: iso(addDays(today, -1)) }),
    ).toEqual({ ok: false, reason: "not_later" });
    expect(
      await extendInstallment(deps, staff, {
        ...input,
        dueOn: iso(addDays(today, 60)),
        reason: "x",
      }),
    ).toEqual({ ok: false, reason: "reason_required" });
    expect(
      await extendInstallment(deps, staff, { ...input, dueOn: iso(addDays(today, 60)) }),
    ).toMatchObject({ ok: true });
    const moved = await db.installment.findUniqueOrThrow({ where: { id: second.id } });
    expect([iso(moved.dueOn), iso(moved.originalDueOn), moved.extendedCount]).toEqual([
      iso(addDays(today, 60)),
      iso(second.dueOn),
      1,
    ]);
  });

  it("lets staff discount within 10%, sends the rest to an owner", async () => {
    const b = learners[1];
    if (!b) throw new Error("no learner");
    const chargeId = (await chargeOf(b.enrollmentId))?.id ?? "";
    expect(
      await applyDiscount(deps, staff, { chargeId, kind: "SIBLING", amount: "300.000" }),
    ).toEqual({ ok: true, outcome: "applied" });
    let charge = await chargeOf(b.enrollmentId);
    expect([charge?.discountVnd, charge?.amountVnd]).toEqual([300_000, 2_700_000]);
    // [VI] Giảm trải từ đợt cuối. / [EN] Spread from the last installment.
    expect(charge?.installments.map((row) => row.amountVnd)).toEqual([1_500_000, 1_200_000]);

    expect(
      await applyDiscount(deps, staff, { chargeId, kind: "PROMO", amount: "100.000" }),
    ).toEqual({ ok: false, reason: "reason_required" });
    expect(
      await applyDiscount(deps, staff, {
        chargeId,
        kind: "PROMO",
        amount: "100.000",
        note: "Khuyến mãi khai giảng",
      }),
    ).toEqual({ ok: true, outcome: "requested" });
    expect(
      await applyDiscount(deps, staff, {
        chargeId,
        kind: "PROMO",
        amount: "50.000",
        note: "Khuyến mãi lần hai",
      }),
    ).toEqual({ ok: false, reason: "pending_exists" });
    expect((await chargeOf(b.enrollmentId))?.discountVnd).toBe(300_000);
    expect(await applyDiscount(deps, b.session, { chargeId, kind: "PROMO", amount: "1" })).toEqual({
      ok: false,
      reason: "forbidden",
    });

    const queue = await approvalQueue(deps, staff);
    if (!queue.ok) throw new Error("queue failed");
    expect(queue.canDecide).toBe(false);
    const request = queue.rows.find((row) => row.chargeId === chargeId);
    expect(request).toMatchObject({ kind: "DISCOUNT", amountVnd: 100_000, percentAfter: 13.3 });
    if (!request) throw new Error("no request");
    expect(await decideApproval(deps, staff, { approvalId: request.id, approve: true })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await decideApproval(deps, owner, { approvalId: request.id, approve: true })).toEqual({
      ok: true,
      approved: true,
    });
    charge = await chargeOf(b.enrollmentId);
    expect([charge?.discountVnd, charge?.amountVnd]).toEqual([400_000, 2_600_000]);
    expect(await decideApproval(deps, owner, { approvalId: request.id, approve: false })).toEqual({
      ok: false,
      reason: "closed",
    });
    // [VI] Chủ TT áp thẳng, không giới hạn. / [EN] Owners apply directly, no limit.
    expect(
      await applyDiscount(deps, owner, { chargeId, kind: "OTHER", amount: "600.000" }),
    ).toEqual({ ok: true, outcome: "applied" });
    expect((await chargeOf(b.enrollmentId))?.amountVnd).toBe(2_000_000);
  });

  it("voids only unpaid charges, through propose → approve for staff", async () => {
    const [a, , , late] = learners;
    if (!a || !late) throw new Error("no learner");
    const paidCharge = (await chargeOf(a.enrollmentId))?.id ?? "";
    expect(await requestVoid(deps, staff, { chargeId: paidCharge, reason: "HV nghỉ học" })).toEqual(
      { ok: false, reason: "has_payments" },
    );
    const chargeId = (await chargeOf(late.enrollmentId))?.id ?? "";
    expect(await requestVoid(deps, staff, { chargeId, reason: "Xếp nhầm lớp" })).toEqual({
      ok: true,
      outcome: "requested",
    });
    const detail = await chargeDetail(deps, staff, chargeId);
    expect(detail).toMatchObject({
      ok: true,
      view: { can: { voidPropose: false, voidDirect: false, decide: false } },
    });
    const queue = await approvalQueue(deps, owner);
    const request = queue.ok ? queue.rows.find((row) => row.chargeId === chargeId) : undefined;
    if (!request) throw new Error("no request");
    expect(await decideApproval(deps, owner, { approvalId: request.id, approve: true })).toEqual({
      ok: true,
      approved: true,
    });
    expect((await chargeOf(late.enrollmentId))?.status).toBe("VOID");
    expect(
      await recordCashPayment(deps, staff, {
        installmentId: (await chargeOf(late.enrollmentId))?.installments[0]?.id ?? "",
        amount: "1.000",
      }),
    ).toEqual({ ok: false, reason: "closed" });
  });

  it("shows students only their own tuition and keeps the debt list for admins", async () => {
    const [a] = learners;
    if (!a) throw new Error("no learner");
    const mine = await myTuition(deps, a.session);
    if (!mine.ok) throw new Error("myTuition failed");
    expect(mine.view.charges).toHaveLength(1);
    expect(mine.view.charges[0]?.studentId).toBe(a.studentId);
    expect(mine.view.dueVnd).toBe(1_500_000);
    expect(mine.view.payments.map((row) => row.amountVnd)).toEqual([500_000, 1_000_000]);
    expect(mine.view.payments.every((row) => row.note === null)).toBe(true);
    expect(mine.view.next).toMatchObject({ seq: 2, count: 2, remainingVnd: 1_500_000 });

    expect(await myTuition(deps, staff)).toEqual({ ok: false, reason: "forbidden" });
    expect(await debtList(deps, a.session, {})).toEqual({ ok: false, reason: "forbidden" });
    expect(await chargeDetail(deps, a.session, mine.view.charges[0]?.id ?? "")).toEqual({
      ok: false,
      reason: "forbidden",
    });

    const list = await debtList(deps, staff, { search: `P${run}` });
    if (!list.ok) throw new Error("debtList failed");
    expect(list.list.rows.map((row) => row.studentCode).sort()).toEqual([`P${run}0`, `P${run}1`]);
    const voided = await debtList(deps, staff, { tab: "void", search: `P${run}` });
    expect(voided.ok && voided.list.rows.map((row) => row.studentCode)).toEqual([`P${run}3`]);
  });
  it("nhắc học phí đúng 1 lần lúc 8:00 ngày 17/12 cho hạn 20/12 / reminds once at 08:00 on 17/12 for 20/12", async () => {
    // [VI] Dùng năm xa (2031) để không đụng khoản thu khác trong DB. / [EN] A far year (2031) avoids other charges.
    const vn = (wall: string) => new Date(`${wall}+07:00`);
    const before = await db.tuitionSettings.findUniqueOrThrow({ where: { id: 1 } });
    await db.tuitionSettings.update({
      where: { id: 1 },
      data: { reminderDaysBefore: 3, reminderHour: 8 },
    });
    try {
      const r = await newLearner(5);
      learners.push(r);
      expect(await db.$transaction((tx) => billEnrollment(tx, r.enrollmentId))).toBe("created");
      const [first, second] = (await chargeOf(r.enrollmentId))?.installments ?? [];
      if (!first || !second) throw new Error("no installments");
      await db.installment.update({
        where: { id: first.id },
        data: { dueOn: new Date("2031-12-20T00:00:00.000Z") },
      });
      await db.installment.update({
        where: { id: second.id },
        data: { dueOn: new Date("2032-01-20T00:00:00.000Z") },
      });
      const mine = () =>
        db.notification.findMany({
          where: { userId: r.session.user.id, kind: "TUITION_REMINDER" },
          orderBy: { createdAt: "asc" },
        });

      expect(await runTuitionReminders(deps, vn("2031-12-17T07:59:00"))).toMatchObject({
        reminded: 0,
        waiting: 1,
      });
      expect(await mine()).toHaveLength(0);

      expect(await runTuitionReminders(deps, vn("2031-12-17T08:00:00"))).toMatchObject({
        reminded: 1,
      });
      // [VI] Chạy lần 2 không sinh thông báo thứ hai. / [EN] A second run adds nothing.
      expect(await runTuitionReminders(deps, vn("2031-12-17T08:15:00"))).toMatchObject({
        reminded: 0,
        alreadySent: 1,
      });
      const once = await mine();
      expect(once).toHaveLength(1);
      expect(once[0]).toMatchObject({
        title: "Sắp đến hạn học phí 20/12",
        href: "/hoc-phi",
        dedupeKey: `nhac:${first.id}:2031-12-20`,
      });
      expect(once[0]?.body).toContain("đợt 1/2: cần đóng 1.500.000đ");

      // [VI] Gia hạn sang 23/12 thì nhắc lại theo hạn mới. / [EN] Extending to 23/12 reminds again for the new date.
      await db.installment.update({
        where: { id: first.id },
        data: { dueOn: new Date("2031-12-23T00:00:00.000Z") },
      });
      // [VI] 19/12 chưa tới khoảng quét của hạn 23/12. / [EN] On 19/12 the 23/12 due day is not yet in the window.
      expect(await runTuitionReminders(deps, vn("2031-12-19T09:00:00"))).toMatchObject({
        checked: 0,
        reminded: 0,
      });
      expect(await runTuitionReminders(deps, vn("2031-12-20T08:00:00"))).toMatchObject({
        reminded: 1,
      });
      // [VI] Quá hạn thì không nhắc thêm. / [EN] No more reminders once overdue.
      expect(await runTuitionReminders(deps, vn("2031-12-24T09:00:00"))).toMatchObject({
        reminded: 0,
      });
      expect(await mine()).toHaveLength(2);

      // [VI] HV bảo lưu thì bỏ qua. / [EN] Paused students are skipped.
      await db.student.update({ where: { id: r.studentId }, data: { status: "RESERVED" } });
      await db.installment.update({
        where: { id: first.id },
        data: { dueOn: new Date("2031-12-27T00:00:00.000Z") },
      });
      expect(await runTuitionReminders(deps, vn("2031-12-25T08:00:00"))).toMatchObject({
        reminded: 0,
        skipped: 1,
      });
      expect(await mine()).toHaveLength(2);
    } finally {
      await db.tuitionSettings.update({
        where: { id: 1 },
        data: { reminderDaysBefore: before.reminderDaysBefore, reminderHour: before.reminderHour },
      });
    }
  });

  describe("settings (G2-12)", () => {
    const SETTINGS = {
      installmentCount: "3",
      firstDueDays: "5",
      installmentGapDays: "30",
      staffDiscountMaxPercent: "15",
      payOncePercent: "5",
      siblingPercent: "10",
      returningPercent: "0",
      reminderDaysBefore: "4",
      reminderHour: "9",
      cashEnabled: true,
      onlineEnabled: false,
    };
    const BANK = { bankBin: "970436", accountNumber: "0123 456 789", accountName: "Lê Thị Hoa" };
    let settingsBefore: Awaited<ReturnType<typeof db.tuitionSettings.findUnique>> = null;
    let bankBefore: Awaited<ReturnType<typeof db.bankAccount.findUnique>> = null;

    beforeAll(async () => {
      settingsBefore = await db.tuitionSettings.findUnique({ where: { id: 1 } });
      bankBefore = await db.bankAccount.findUnique({ where: { id: 1 } });
      await db.bankAccount.deleteMany({ where: { id: 1 } });
    });

    afterAll(async () => {
      if (settingsBefore) {
        const { id: _id, updatedAt: _at, ...rest } = settingsBefore;
        await db.tuitionSettings.update({ where: { id: 1 }, data: rest });
      }
      await db.bankAccount.deleteMany({ where: { id: 1 } });
      if (bankBefore) {
        const { updatedAt: _at, ...rest } = bankBefore;
        await db.bankAccount.create({ data: rest });
      }
      await db.outbox.deleteMany({
        where: { type: "bankAccount.changed", aggregateId: { in: users } },
      });
    });

    it("keeps settings owner-only and validates every field", async () => {
      expect(await tuitionSettingsPage(deps, staff)).toEqual({ ok: false, reason: "forbidden" });
      expect(await updateTuitionSettings(deps, staff, SETTINGS)).toEqual({
        ok: false,
        reason: "forbidden",
      });
      expect(
        await updateTuitionSettings(deps, owner, {
          ...SETTINGS,
          installmentCount: "0",
          reminderHour: "24",
          cashEnabled: false,
        }),
      ).toEqual({
        ok: false,
        reason: "invalid",
        errors: {
          installmentCount: "out_of_range",
          reminderHour: "out_of_range",
          methods: "no_method",
        },
      });
      // [VI] Chưa có tài khoản thì không bật chuyển khoản. / [EN] No account, no transfers.
      expect(
        await updateTuitionSettings(deps, owner, { ...SETTINGS, onlineEnabled: true }),
      ).toEqual({ ok: false, reason: "bank_required" });

      expect(await updateTuitionSettings(deps, owner, SETTINGS)).toMatchObject({ ok: true });
      const page = await tuitionSettingsPage(deps, owner);
      expect(page.ok && page.page.settings).toMatchObject({
        installmentCount: 3,
        reminderDaysBefore: 4,
        reminderHour: 9,
        payOncePercent: 5,
      });
      expect(await updateTuitionSettings(deps, owner, SETTINGS)).toEqual({ ok: true, changed: 0 });
      const audit = await db.auditLog.findFirst({
        where: { action: "tuitionSettings.updated", actorId: owner.user.id },
        orderBy: { occurredAt: "desc" },
      });
      expect((audit?.metadata as { fields?: string[] } | null)?.fields).toContain("reminderHour");
    });

    it("asks for a fresh 2FA before changing the bank account and alerts owners", async () => {
      expect(await updateBankAccount(deps, staff, BANK)).toEqual({
        ok: false,
        reason: "forbidden",
      });
      expect(await updateBankAccount(deps, owner, BANK)).toEqual({
        ok: false,
        reason: "two_factor_required",
      });
      const fresh: SessionView = { ...owner, twoFactorVerifiedAt: new Date() };
      expect(
        await updateBankAccount(deps, fresh, { ...BANK, accountNumber: "12ab" }),
      ).toMatchObject({ ok: false, reason: "invalid", errors: { accountNumber: "invalid" } });
      expect(await updateBankAccount(deps, fresh, BANK)).toEqual({ ok: true, changed: true });
      expect(await updateBankAccount(deps, fresh, BANK)).toEqual({ ok: true, changed: false });

      const row = await db.bankAccount.findUniqueOrThrow({ where: { id: 1 } });
      expect(row).toMatchObject({ accountNumber: "0123456789", accountName: "LE THI HOA" });
      const event = await db.outbox.findFirstOrThrow({
        where: { type: "bankAccount.changed", aggregateId: owner.user.id },
      });
      expect(event.payload).toEqual({ changedById: owner.user.id });
      const audit = await db.auditLog.findFirstOrThrow({
        where: { action: "bankAccount.updated", actorId: owner.user.id },
      });
      expect(JSON.stringify(audit.metadata)).not.toContain("0123456789");

      // [VI] Có tài khoản rồi thì bật được chuyển khoản. / [EN] With an account, transfers can be turned on.
      expect(
        await updateTuitionSettings(deps, owner, { ...SETTINGS, onlineEnabled: true }),
      ).toMatchObject({ ok: true });
      expect((await paymentOptions(deps)).bank).toMatchObject({
        bankShort: "Vietcombank",
        accountTail: "6789",
      });
    });

    it("lets only owners price courses; staff edits keep the price", async () => {
      const input = {
        code: `gp${run}`,
        name: "Giá thử",
        level: "",
        sessionCount: "20",
        sessionMinutes: "90",
        tuition: "9.000.000",
        priceUnit: "COURSE",
        description: "",
      };
      const created = await createCourse(deps, staff, input);
      if (!created.ok) throw new Error("course failed");
      courses.push(created.courseId);
      const priceOf = () =>
        db.course.findUniqueOrThrow({
          where: { id: created.courseId },
          select: { tuitionVnd: true, priceUnit: true },
        });
      expect(await priceOf()).toEqual({ tuitionVnd: null, priceUnit: "COURSE" });

      expect(
        await setCoursePrice(deps, staff, created.courseId, { tuition: "1", priceUnit: "COURSE" }),
      ).toEqual({ ok: false, reason: "forbidden" });
      expect(
        await setCoursePrice(deps, owner, created.courseId, {
          tuition: "250.000",
          priceUnit: "SESSION",
        }),
      ).toEqual({ ok: true, courseId: created.courseId });
      expect(await priceOf()).toEqual({ tuitionVnd: 250_000, priceUnit: "SESSION" });

      expect(
        await updateCourse(deps, staff, created.courseId, { ...input, name: "Giá thử 2" }),
      ).toMatchObject({ ok: true });
      expect(await priceOf()).toEqual({ tuitionVnd: 250_000, priceUnit: "SESSION" });
    });
  });
});
