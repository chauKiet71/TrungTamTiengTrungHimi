/**
 * [VI] Test tích hợp nhập Excel (G2-22) với Postgres thật và kho file trong bộ nhớ: GV/HV không được nhập; file sai mẫu bị
 *      từ chối; còn dòng lỗi thì xác nhận nhập không ghi gì; nhập đủ 5 loại theo thứ tự GV → khóa → lớp → HV → ghi danh
 *      kèm công nợ đầu kỳ (lượt học không tự thu, có một khoản thu một đợt); nhập lại cùng file không sinh trùng; chế độ
 *      cập nhật đổi địa chỉ và hủy lô trả lại địa chỉ cũ; hủy khóa khi lớp còn dùng bị chặn; hủy theo thứ tự ngược xóa sạch;
 *      dọn lô chỉ xem trước quá 1 ngày. Dữ liệu riêng mỗi lần chạy, dọn sạch.
 * [EN] Excel import integration tests (G2-22) against a real Postgres and an in-memory file store: teachers/students
 *      cannot import; wrong templates are rejected; a failing row makes commit write nothing; all 5 kinds import in
 *      order teachers → courses → classes → students → enrollments with opening debt (no automatic billing, one
 *      single-installment charge); re-importing the same file creates no duplicates; update mode changes an address and
 *      undo restores it; undoing a course still used by a class is blocked; undoing in reverse order removes everything;
 *      stale previews are swept. Each run uses and cleans its own data.
 * @req I.2, T, 3A, 3C, 3D
 */
import { hashPassword } from "@ttt/crypto";
import ExcelJS from "exceljs";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  signIn,
  type AccountsDeps,
  type SessionView,
} from "../accounts";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  IMPORT_SPECS,
  commitImport,
  importDetail,
  importHistory,
  importTemplate,
  sweepImports,
  undoImport,
  uploadImport,
  type ImportKindId,
  type ImportsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const DAY_MS = 24 * 60 * 60 * 1000;
const phone = () => `09${String(randomInt(10_000_000, 99_999_999))}`;
const pad = (n: number) => String(n).padStart(2, "0");
const vnDate = (date: Date) =>
  `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${String(date.getUTCFullYear())}`;

describe.skipIf(!hasInfra)("excel imports (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: ImportsDeps;
  let staff: SessionView;
  let student: SessionView;
  const users: string[] = [];
  const batches: Record<string, string> = {};
  let seq = 0;

  const teacherPhone = phone();
  const adultPhone = phone();
  const minorPhone = phone();
  const guardianPhone = phone();
  const courseCode = `NL${run}`.toUpperCase();
  const className = `Lớp nhập ${run}`;
  const startsOn = new Date(Date.now() + 14 * DAY_MS);
  const endsOn = new Date(Date.now() + 120 * DAY_MS);
  const dueOn = new Date(Date.now() + 10 * DAY_MS);

  async function newUser(role: "STAFF" | "STUDENT") {
    seq += 1;
    const branchId = (await db.branch.findFirstOrThrow({ select: { id: true } })).id;
    const user = await db.user.create({
      data: {
        username: `nl${run}.${String(seq)}`,
        displayName: `Người thử nhập ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  /** [VI] Tạo file xlsx từ file mẫu thật, điền dòng theo khóa cột. / [EN] Fills the real template by column key. */
  async function fileOf(kind: ImportKindId, rows: Record<string, string>[]): Promise<Uint8Array> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from((await importTemplate(kind)).bytes) as never);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("no sheet");
    for (const row of rows) sheet.addRow(IMPORT_SPECS[kind].columns.map((c) => row[c.key] ?? ""));
    return new Uint8Array(await workbook.xlsx.writeBuffer());
  }

  async function upload(
    kind: ImportKindId,
    rows: Record<string, string>[],
    duplicateMode: "SKIP" | "UPDATE" = "SKIP",
  ): Promise<string> {
    const result = await uploadImport(deps, staff, {
      kind,
      duplicateMode,
      fileName: `${kind.toLowerCase()}-${run}.xlsx`,
      bytes: await fileOf(kind, rows),
    });
    if (!result.ok) throw new Error(`upload failed: ${JSON.stringify(result)}`);
    return result.batchId;
  }

  async function commit(
    kind: ImportKindId,
    rows: Record<string, string>[],
    mode: "SKIP" | "UPDATE" = "SKIP",
  ) {
    const batchId = await upload(kind, rows, mode);
    const result = await commitImport(deps, staff, batchId);
    if (!result.ok) throw new Error(`commit failed: ${JSON.stringify(result)}`);
    return { batchId, tally: result.tally };
  }

  const teacherRow = { fullName: "Cô Nhập Liệu", phone: teacherPhone, specialization: "HSK" };
  const courseRows: Record<string, string>[] = [
    {
      code: courseCode,
      name: "Khóa nhập thử",
      level: "HSK2",
      sessionCount: "24",
      sessionMinutes: "90",
    },
    { code: courseCode, name: "Trùng mã trong file", sessionCount: "10", sessionMinutes: "60" },
  ];
  const classRow = {
    name: className,
    courseCode,
    mode: "Trực tiếp",
    room: `P-${run}`,
    startsOn: vnDate(startsOn),
    endsOn: vnDate(endsOn),
    minStudents: "1",
    maxStudents: "10",
    tuition: "3.600.000",
    schedule: "T2 18:00-19:30; T5 18:00-19:30",
    teacher: teacherPhone,
  };
  const studentRows: Record<string, string>[] = [
    {
      fullName: "Học Viên Nhập Lớn",
      dateOfBirth: "02/01/1999",
      phone: adultPhone,
      address: "Địa chỉ cũ",
    },
    {
      fullName: "Học Viên Nhập Nhỏ",
      dateOfBirth: "10/10/2015",
      phone: minorPhone,
      guardianName: "Phụ Huynh Nhập",
      guardianRelationship: "Mẹ",
      guardianPhone,
    },
  ];

  beforeAll(async () => {
    db = getDb();
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: randomBytes(32),
      now: () => new Date(),
    };
    deps = {
      db,
      transact: transactionRunner(db, { timeoutMs: 60_000 }),
      files: createMemoryFileStore(),
      now: () => new Date(),
    };
    staff = await newUser("STAFF");
    student = await newUser("STUDENT");
  });

  afterAll(async () => {
    const items = await db.importItem.findMany({
      where: { batch: { createdById: { in: users } } },
      select: { entityType: true, entityId: true },
    });
    const ids = (type: string) => items.filter((i) => i.entityType === type).map((i) => i.entityId);
    const studentIds = ids("Student");
    const teacherIds = ids("Teacher");
    const classes = await db.class.findMany({ where: { name: className }, select: { id: true } });
    const classIds = classes.map((c) => c.id);
    await db.charge.deleteMany({ where: { classId: { in: classIds } } });
    const enrollments = await db.enrollment.findMany({
      where: { classId: { in: classIds } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [...classIds, ...enrollments.map((e) => e.id)] } },
    });
    await db.enrollment.deleteMany({ where: { classId: { in: classIds } } });
    await db.classSession.deleteMany({ where: { classId: { in: classIds } } });
    await db.classTeacher.deleteMany({ where: { classId: { in: classIds } } });
    await db.class.deleteMany({ where: { id: { in: classIds } } });
    await db.course.deleteMany({ where: { code: courseCode } });
    await db.lead.deleteMany({ where: { createdById: { in: users } } });
    const studentUsers = await db.student.findMany({
      where: { OR: [{ id: { in: studentIds } }, { phone: { in: [adultPhone, minorPhone] } }] },
      select: { id: true, userId: true },
    });
    const teacherUsers = await db.teacher.findMany({
      where: { OR: [{ id: { in: teacherIds } }, { phone: teacherPhone }] },
      select: { id: true, userId: true },
    });
    const allStudents = studentUsers.map((s) => s.id);
    await db.guardian.deleteMany({ where: { studentId: { in: allStudents } } });
    await db.studentStatusChange.deleteMany({ where: { studentId: { in: allStudents } } });
    await db.student.deleteMany({ where: { id: { in: allStudents } } });
    await db.teacher.deleteMany({ where: { id: { in: teacherUsers.map((t) => t.id) } } });
    const imported = [...studentUsers, ...teacherUsers]
      .map((r) => r.userId)
      .filter((v): v is string => !!v);
    await db.notification.deleteMany({ where: { userId: { in: [...users, ...imported] } } });
    await db.user.deleteMany({ where: { id: { in: imported } } });
    await db.importBatch.deleteMany({ where: { createdById: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  it("refuses students and wrong templates", async () => {
    const bytes = await fileOf("TEACHERS", [teacherRow]);
    expect(
      await uploadImport(deps, student, {
        kind: "TEACHERS",
        duplicateMode: "SKIP",
        fileName: "a.xlsx",
        bytes,
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await importHistory(deps, student)).toEqual({ ok: false, reason: "forbidden" });
    expect(
      await uploadImport(deps, staff, {
        kind: "COURSES",
        duplicateMode: "SKIP",
        fileName: "a.xlsx",
        bytes,
      }),
    ).toMatchObject({ ok: false, reason: "wrong_template" });
    expect(
      await uploadImport(deps, staff, {
        kind: "TEACHERS",
        duplicateMode: "SKIP",
        fileName: "a.csv",
        bytes,
      }),
    ).toEqual({ ok: false, reason: "not_xlsx" });
  });

  it("previews row errors and writes nothing while any row fails", async () => {
    const batchId = await upload("STUDENTS", [
      studentRows[0] ?? {},
      { fullName: "Nhỏ Không Phụ Huynh", dateOfBirth: "10/10/2016", phone: phone() },
      { fullName: "Ngày Sai", dateOfBirth: "31/02/2001" },
    ]);
    const detail = await importDetail(deps, staff, batchId);
    if (!detail.ok) throw new Error(detail.reason);
    expect(detail.batch.status).toBe("PREVIEW");
    expect(detail.tally).toEqual({ create: 1, update: 0, skip: 0, error: 2 });
    expect(detail.rows[1]?.messages).toEqual(["Họ tên phụ huynh: dưới 18 tuổi phải có phụ huynh"]);
    expect(detail.rows[2]?.messages[0]).toContain("Ngày sinh");
    expect(await commitImport(deps, staff, batchId)).toMatchObject({
      ok: false,
      reason: "has_errors",
    });
    expect(await db.student.count({ where: { phone: adultPhone } })).toBe(0);
  });

  it("imports teachers, courses, classes, students and enrollments with opening debt", async () => {
    const teachers = await commit("TEACHERS", [teacherRow]);
    expect(teachers.tally).toEqual({ create: 1, update: 0, skip: 0, error: 0 });
    const teacher = await db.teacher.findFirstOrThrow({
      where: { phone: teacherPhone },
      select: { id: true, user: { select: { lastLoginAt: true } } },
    });
    expect(teacher.user.lastLoginAt).toBeNull();

    const courses = await commit("COURSES", courseRows);
    // [VI] Dòng 2 trùng mã với dòng 1 trong cùng file: bỏ qua. / [EN] Row 2 repeats row 1's code: skipped.
    expect(courses.tally).toEqual({ create: 1, update: 0, skip: 1, error: 0 });
    batches.courses = courses.batchId;

    const classes = await commit("CLASSES", [classRow]);
    expect(classes.tally.create).toBe(1);
    batches.classes = classes.batchId;
    const cls = await db.class.findFirstOrThrow({
      where: { name: className },
      select: { id: true, status: true, teachers: { select: { teacherId: true } } },
    });
    expect(cls.status).toBe("RECRUITING");
    expect(cls.teachers.map((t) => t.teacherId)).toEqual([teacher.id]);
    expect(await db.classSession.count({ where: { classId: cls.id } })).toBeGreaterThan(0);

    const students = await commit("STUDENTS", studentRows);
    expect(students.tally).toEqual({ create: 2, update: 0, skip: 0, error: 0 });
    batches.students = students.batchId;
    const minor = await db.student.findFirstOrThrow({
      where: { phone: minorPhone },
      select: { user: { select: { status: true } }, guardians: { select: { phone: true } } },
    });
    expect(minor.user?.status).toBe("PENDING_CONSENT");
    expect(minor.guardians.map((g) => g.phone)).toEqual([guardianPhone]);

    const enrollments = await commit("ENROLLMENTS", [
      { student: adultPhone, className, debt: "1.800.000", dueOn: vnDate(dueOn) },
      { student: minorPhone, className },
    ]);
    expect(enrollments.tally.create).toBe(2);
    batches.enrollments = enrollments.batchId;
    const adult = await db.enrollment.findFirstOrThrow({
      where: { classId: cls.id, student: { phone: adultPhone } },
      select: {
        billing: true,
        charge: { select: { listPriceVnd: true, installments: { select: { amountVnd: true } } } },
      },
    });
    expect(adult.billing).toBe("NONE");
    expect(adult.charge?.listPriceVnd).toBe(1_800_000);
    expect(adult.charge?.installments.map((i) => i.amountVnd)).toEqual([1_800_000]);
    const kid = await db.enrollment.findFirstOrThrow({
      where: { classId: cls.id, student: { phone: minorPhone } },
      select: { billing: true },
    });
    expect(kid.billing).toBe("AUTO");
  });

  it("does not duplicate on re-import and updates in update mode, undo restores", async () => {
    const again = await commit("STUDENTS", studentRows);
    expect(again.tally).toEqual({ create: 0, update: 0, skip: 2, error: 0 });
    expect(await db.student.count({ where: { phone: adultPhone } })).toBe(1);

    const updated = await commit(
      "STUDENTS",
      [
        {
          ...studentRows[0],
          fullName: "Học Viên Nhập Lớn",
          dateOfBirth: "02/01/1999",
          address: "Địa chỉ mới",
        },
      ],
      "UPDATE",
    );
    expect(updated.tally.update).toBe(1);
    const read = () =>
      db.student.findFirstOrThrow({ where: { phone: adultPhone }, select: { address: true } });
    expect((await read()).address).toBe("Địa chỉ mới");
    expect(await undoImport(deps, staff, updated.batchId)).toEqual({ ok: true });
    expect((await read()).address).toBe("Địa chỉ cũ");
    expect(await undoImport(deps, staff, updated.batchId)).toEqual({
      ok: false,
      reason: "not_undoable",
    });
  });

  it("blocks undo while records are in use, then undoes everything in reverse order", async () => {
    expect(await undoImport(deps, staff, batches.courses ?? "")).toMatchObject({
      ok: false,
      reason: "in_use",
    });
    expect(await undoImport(deps, staff, batches.students ?? "")).toMatchObject({
      ok: false,
      reason: "in_use",
    });
    expect(await db.course.count({ where: { code: courseCode } })).toBe(1);

    expect(await undoImport(deps, staff, batches.enrollments ?? "")).toEqual({ ok: true });
    expect(await db.enrollment.count({ where: { class: { name: className } } })).toBe(0);
    expect(await db.charge.count({ where: { class: { name: className } } })).toBe(0);
    expect(await undoImport(deps, staff, batches.students ?? "")).toEqual({ ok: true });
    expect(await db.student.count({ where: { phone: { in: [adultPhone, minorPhone] } } })).toBe(0);
    expect(await undoImport(deps, staff, batches.classes ?? "")).toEqual({ ok: true });
    expect(await undoImport(deps, staff, batches.courses ?? "")).toEqual({ ok: true });
    expect(await db.class.count({ where: { name: className } })).toBe(0);
    expect(await db.course.count({ where: { code: courseCode } })).toBe(0);

    const history = await importHistory(deps, staff);
    if (!history.ok) throw new Error(history.reason);
    const undone = history.batches.find((b) => b.id === batches.courses);
    expect(undone).toMatchObject({ status: "UNDONE", canUndo: false });
    expect(undone?.code).toMatch(/^NL-\d{6,}$/);
  });

  it("imports leads by label and assignee name, then undoes them (G2B-01)", async () => {
    const leadPhone = phone();
    const rows: Record<string, string>[] = [
      {
        fullName: "Lead Nhập Excel",
        phone: leadPhone,
        birthYear: "1997",
        source: "nguoi quen gioi thieu",
        need: "Giao tiếp",
        preferredTime: "Sáng thứ 7",
        assignee: staff.user.displayName,
        consentMethod: "Điện thoại",
      },
      {
        fullName: "Lead Thiếu Liên Hệ",
        source: "Facebook",
        need: "HSK",
        consentMethod: "Ký phiếu",
      },
    ];
    const failing = await upload("LEADS", rows);
    const preview = await importDetail(deps, staff, failing);
    if (!preview.ok) throw new Error(preview.reason);
    expect(preview.rows.find((row) => row.rowNo === 3)?.messages).toEqual([
      "Số điện thoại: cần SĐT hoặc email",
    ]);
    const { batchId, tally } = await commit("LEADS", rows.slice(0, 1));
    expect(tally).toMatchObject({ create: 1, error: 0 });
    expect(await db.lead.findFirstOrThrow({ where: { phone: leadPhone } })).toMatchObject({
      source: "REFERRAL",
      need: "COMMUNICATION",
      consentMethod: "PHONE",
      birthYear: 1997,
      assigneeId: staff.user.id,
      status: "NEW",
    });
    expect(await undoImport(deps, staff, batchId)).toEqual({ ok: true });
    expect(await db.lead.count({ where: { phone: leadPhone } })).toBe(0);
  });

  it("sweeps previews older than a day", async () => {
    const batchId = await upload("TEACHERS", [teacherRow]);
    await db.importBatch.update({
      where: { id: batchId },
      data: { createdAt: new Date(Date.now() - 2 * DAY_MS) },
    });
    const swept = await sweepImports(deps);
    expect(swept.previews).toBeGreaterThanOrEqual(1);
    expect(await db.importBatch.count({ where: { id: batchId } })).toBe(0);
  });
});
