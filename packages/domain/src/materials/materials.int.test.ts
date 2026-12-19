/**
 * [VI] Test tích hợp tài liệu (G2-08) với Postgres thật và kho file trong bộ nhớ: GV tải lên (tên có SĐT bị che),
 *      HV trong lớp xem và nhận link tạm, người ngoài lớp như không có lớp; HV không tải lên được; sai loại file, thiếu
 *      tên bị từ chối; Giáo vụ không bị che; GV chỉ xóa tài liệu của mình; lớp kết thúc thì chỉ xem trong 90 ngày.
 * [EN] Materials integration tests (G2-08) against a real Postgres and an in-memory file store: the teacher uploads
 *      (a phone number in the title is masked), class students view and get a temporary link, outsiders see no class;
 *      students cannot upload; wrong types and missing titles are refused; staff are not masked; teachers delete only
 *      their own; ended classes are view-only for 90 days.
 * @req 3H, 5, 6.1, 9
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
import { addStudent, createClass, type ClassesDeps } from "../classes";
import { createCourse } from "../courses";
import { createMemoryFileStore, type MemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import {
  classMaterials,
  deleteMaterial,
  materialLink,
  myMaterialClasses,
  uploadMaterial,
  type MaterialsDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const PDF = new TextEncoder().encode("%PDF-1.4\n% tài liệu thử\n");
const DAY = 86_400_000;

describe.skipIf(!hasInfra)("materials (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: MaterialsDeps;
  let files: MemoryFileStore;
  let staff: SessionView;
  let teacher: SessionView;
  let learner: SessionView;
  let outsider: SessionView;
  let branchId: string;
  let classId: string;
  let teacherMaterial = "";
  let staffMaterial = "";
  const users: string[] = [];
  const students: string[] = [];
  const courses: string[] = [];
  let seq = 0;

  async function newUser(role: "STAFF" | "TEACHER" | "STUDENT"): Promise<SessionView> {
    seq += 1;
    const user = await db.user.create({
      data: {
        username: `tl${run}.${String(seq)}`,
        displayName: `Người thử ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId } },
      },
    });
    users.push(user.id);
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return result.session;
  }

  async function newStudent(session: SessionView, n: number): Promise<string> {
    const row = await db.student.create({
      data: {
        userId: session.user.id,
        code: `T${run}${String(n)}`,
        fullName: `Học viên Tài liệu ${String(n)}`,
        dateOfBirth: new Date(Date.UTC(2000, 1, 1)),
        status: "STUDYING",
      },
    });
    students.push(row.id);
    return row.id;
  }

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
    files = createMemoryFileStore();
    const base = { db, transact: transactionRunner(db), now: () => new Date() };
    deps = { ...base, files };
    const classDeps: ClassesDeps = base;
    staff = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    learner = await newUser("STUDENT");
    outsider = await newUser("STUDENT");
    const teacherId = (
      await db.teacher.create({
        data: { userId: teacher.user.id, branchId, fullName: "Cô Tài liệu" },
      })
    ).id;
    const course = await createCourse(base, staff, {
      code: `tl${run}`,
      name: "Tài liệu thử",
      level: "HSK1",
      sessionCount: "24",
      sessionMinutes: "90",
      tuition: "0",
      description: "",
    });
    if (!course.ok) throw new Error(`course failed: ${course.reason}`);
    courses.push(course.courseId);
    const created = await createClass(classDeps, staff, {
      courseId: course.courseId,
      name: `Lớp Tài liệu ${run}`,
      mode: "ONLINE",
      room: "",
      startsOn: "2027-03-01",
      endsOn: "2027-06-30",
      minStudents: "1",
      maxStudents: "10",
      tuition: "0",
      note: "",
      slots: [{ weekday: "3", start: "18:30", duration: "90" }],
      teacherId,
      acceptClashes: true,
    });
    if (!created.ok) throw new Error(JSON.stringify(created));
    classId = created.classId;
    const studentId = await newStudent(learner, 1);
    await newStudent(outsider, 2);
    const added = await addStudent(classDeps, staff, { classId, studentId });
    if (!added.ok) throw new Error(`add failed: ${added.reason}`);
  });

  afterAll(async () => {
    await db.material.deleteMany({ where: { classId } });
    const enrollments = await db.enrollment.findMany({ where: { classId }, select: { id: true } });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [classId, ...enrollments.map((row) => row.id)] } },
    });
    await db.enrollment.deleteMany({ where: { classId } });
    await db.classSession.deleteMany({ where: { classId } });
    await db.class.deleteMany({ where: { id: classId } });
    await db.course.deleteMany({ where: { id: { in: courses } } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.teacher.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("GV tải lên: tên có SĐT bị che, file vào kho, có audit / teacher upload masks phones", async () => {
    const result = await uploadMaterial(deps, teacher, {
      classId,
      title: "Bài 1 từ vựng, hỏi cô 0912 345 678",
      description: "Nhóm ôn: zalo.me/g/abc",
      fileName: "C:\\tai lieu\\bai-1 0912345678.pdf",
      file: PDF,
    });
    expect(result).toMatchObject({ ok: true, masked: true });
    if (!result.ok) return;
    teacherMaterial = result.id;
    const row = await db.material.findUniqueOrThrow({ where: { id: result.id } });
    expect(row.title).toBe("Bài 1 từ vựng, hỏi cô 091********78");
    expect(row.description).toBe("Nhóm ôn: [liên kết liên lạc đã bị ẩn]");
    expect(row.fileName).toBe("bai-1 091********78.pdf");
    expect(row.contentType).toBe("application/pdf");
    expect(files.objects.get(row.fileKey)?.body).toEqual(PDF);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "material.uploaded", resourceId: result.id },
    });
    expect(JSON.stringify(audit.metadata)).not.toContain("0912");
  });

  it("Giáo vụ không bị che / staff are not masked", async () => {
    const result = await uploadMaterial(deps, staff, {
      classId,
      title: "Đề thi thử, gọi 0912345678",
      description: "",
      fileName: "de-thi.pdf",
      file: PDF,
    });
    expect(result).toMatchObject({ ok: true, masked: false });
    if (result.ok) staffMaterial = result.id;
  });

  it("từ chối HV tải lên, sai loại file, thiếu tên / refuses students, bad types, no title", async () => {
    const input = { classId, title: "Bài 2", description: "", fileName: "a.pdf", file: PDF };
    expect(await uploadMaterial(deps, learner, input)).toMatchObject({ reason: "forbidden" });
    expect(await uploadMaterial(deps, outsider, input)).toMatchObject({ reason: "not_found" });
    expect(
      await uploadMaterial(deps, teacher, {
        ...input,
        fileName: "virus.exe",
        file: new Uint8Array([0x4d, 0x5a, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
      }),
    ).toMatchObject({ reason: "file_type" });
    expect(await uploadMaterial(deps, teacher, { ...input, title: "  " })).toMatchObject({
      reason: "invalid",
      errors: { title: "required" },
    });
  });

  it("HV trong lớp xem và nhận link tạm; người ngoài lớp thì không / members view and link", async () => {
    const view = await classMaterials(deps, learner, classId);
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.view.canUpload).toBe(false);
    expect(view.view.items.map((item) => item.id)).toEqual([staffMaterial, teacherMaterial]);
    expect(view.view.items.every((item) => !item.canDelete)).toBe(true);
    const link = await materialLink(deps, learner, teacherMaterial);
    expect(link).toMatchObject({ ok: true });
    if (link.ok) expect(link.url).toMatch(/^memory:\/\/materials\//u);

    expect(await classMaterials(deps, outsider, classId)).toMatchObject({ reason: "not_found" });
    expect(await materialLink(deps, outsider, teacherMaterial)).toMatchObject({
      reason: "not_found",
    });
    const mine = await myMaterialClasses(deps, learner);
    expect(mine?.find((row) => row.id === classId)).toMatchObject({ count: 2, access: "open" });
    expect(await myMaterialClasses(deps, staff)).toBeNull();
  });

  it("GV chỉ xóa tài liệu của mình, file bị xóa theo / teachers delete only their own", async () => {
    expect(await deleteMaterial(deps, teacher, { materialId: staffMaterial })).toMatchObject({
      reason: "forbidden",
    });
    expect(await deleteMaterial(deps, learner, { materialId: teacherMaterial })).toMatchObject({
      reason: "forbidden",
    });
    const row = await db.material.findUniqueOrThrow({ where: { id: teacherMaterial } });
    expect(await deleteMaterial(deps, teacher, { materialId: teacherMaterial })).toEqual({
      ok: true,
      classId,
    });
    expect(files.objects.has(row.fileKey)).toBe(false);
    expect(await materialLink(deps, learner, teacherMaterial)).toMatchObject({
      reason: "not_found",
    });
  });

  it("lớp kết thúc: chỉ xem trong 90 ngày, admin vẫn xem / ended classes: 90-day view-only", async () => {
    const today = vnToday(new Date());
    await db.class.update({
      where: { id: classId },
      data: { status: "ENDED", endedOn: new Date(today.getTime() - 10 * DAY) },
    });
    const view = await classMaterials(deps, learner, classId);
    expect(view).toMatchObject({ ok: true, view: { class: { access: "readonly" } } });
    expect(
      await uploadMaterial(deps, teacher, {
        classId,
        title: "Bài muộn",
        description: "",
        fileName: "a.pdf",
        file: PDF,
      }),
    ).toMatchObject({ reason: "closed" });

    await db.class.update({
      where: { id: classId },
      data: { endedOn: new Date(today.getTime() - 91 * DAY) },
    });
    expect(await classMaterials(deps, learner, classId)).toMatchObject({ reason: "not_found" });
    expect(await materialLink(deps, learner, staffMaterial)).toMatchObject({
      reason: "not_found",
    });
    expect(await classMaterials(deps, staff, classId)).toMatchObject({
      ok: true,
      view: { class: { access: "closed" } },
    });
  });
});
