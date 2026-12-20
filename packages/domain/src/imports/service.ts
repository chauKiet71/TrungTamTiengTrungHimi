/**
 * [VI] Nghiệp vụ nhập dữ liệu từ Excel (mục I.2, G2-22). Luồng: tải file lên → lưu file ở kho file, tạo lô "xem trước"
 *      → trang xem trước chạy thử TOÀN BỘ việc nhập trong một transaction rồi hủy (nên lỗi hiện đúng như khi nhập thật,
 *      kể cả trùng lặp giữa các dòng) → bấm "Xác nhận nhập" chạy lại và chỉ lưu khi không dòng nào lỗi → hủy lô trong
 *      7 ngày nếu dữ liệu chưa phát sinh gì (đã đăng nhập, đã điểm danh, đã đóng tiền, đã xếp lớp). Tài khoản HV/GV nhập
 *      vào dùng chung một mật khẩu không ai biết nên "chưa kích hoạt"; Giáo vụ cấp mật khẩu đầu bằng nút đặt lại mật khẩu.
 * [EN] Excel import use cases (section I.2, G2-22). Flow: upload → the file goes to the file store and a "preview" batch is
 *      created → the preview page dry-runs the WHOLE import in one transaction and rolls it back (so errors match a real
 *      run, including duplicates between rows) → "Confirm import" runs it again and saves only when no row fails → undo
 *      within 7 days while nothing depends on the data (signed in, attendance, payments, enrollments). Imported
 *      accounts share one password nobody knows, so they are "not activated"; staff issue the first password via reset.
 * @req I.2
 */
import { randomUUID } from "node:crypto";
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, unusablePasswordHash, userDisplayNames, type SessionView } from "../accounts";
import { hasAttendanceInClass } from "../attendance";
import {
  classByName,
  courseClassCount,
  createClass,
  deleteImportedClass,
  deleteImportedEnrollment,
  enrollmentRef,
  importEnrollment,
  studentEnrollmentCount,
  teacherClassCount,
  type ClassesDeps,
} from "../classes";
import { courseIdByCode, createCourse, deleteImportedCourse, type CoursesDeps } from "../courses";
import type { FileStore } from "../kernel/file-store";
import { parseVndAmount } from "../kernel/money";
import type { DbClient, Transact, TxClient } from "../kernel/runtime";
import { parseIsoDate, vnToday } from "../kernel/vn";
import {
  LEAD_CONSENT_LABEL,
  LEAD_NEED_LABEL,
  LEAD_SOURCE_LABEL,
  deleteImportedLead,
  findLeadForImport,
  foldText,
  importAssignees,
  insertImportedLead,
  matchChoice,
  parseLeadInput,
  restoreImportedLead,
  updateImportedLead,
  type LeadConsentMethodId,
  type LeadFieldsSnapshot,
} from "../leads";
import {
  deleteImportedStudent,
  findStudentByContact,
  insertImportedStudent,
  parseStudentImport,
  restoreImportedStudent,
  updateImportedStudent,
  type StudentFieldsSnapshot,
  type StudentImportInput,
} from "../students";
import {
  deleteImportedTeacher,
  findTeacherByContact,
  insertImportedTeacher,
  parseTeacherImport,
  restoreImportedTeacher,
  updateImportedTeacher,
  type TeacherFieldsSnapshot,
} from "../teachers";
import { dropUnpaidCharge, insertOpeningDebt } from "../tuition";
import * as repo from "./repo";
import {
  IMPORT_LIMITS,
  IMPORT_SPECS,
  batchCode,
  canUndo,
  contactOf,
  isImportKind,
  issueText,
  parseCellDate,
  parseMode,
  parsePriceUnit,
  parseSchedule,
  tallyRows,
  undoDeadline,
  type DuplicateModeId,
  type ImportKindId,
  type ImportStatusId,
  type RowResult,
  type RowTally,
} from "./rules";
import { importTemplate, readImportSheet, type SheetRow } from "./xlsx";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface ImportsDeps {
  db: DbClient;
  /** [VI] Transaction dài (nhập 1000 dòng cần hơn 5 giây). / [EN] A long transaction (1000 rows need more than 5 s). */
  transact: Transact;
  files: FileStore;
  now: () => Date;
}

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_LIMIT = 30;

const mayImport = (session: SessionView, now: Date) =>
  can(toActor(session, now), "import.manage").allowed;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

// ───────────── Xem lô / Batch views ─────────────

/** [VI] Một lô để hiển thị. / [EN] One batch for display. */
export interface ImportBatchView {
  id: string;
  code: string;
  kind: ImportKindId;
  kindLabel: string;
  status: ImportStatusId;
  duplicateMode: DuplicateModeId;
  fileName: string;
  hasFile: boolean;
  rowCount: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  createdByName: string;
  createdAt: Date;
  committedAt: Date | null;
  undoneAt: Date | null;
  undoneByName: string | null;
  /** [VI] Hạn hủy lô (chỉ lô đã nhập). / [EN] Undo deadline (committed batches only). */
  undoUntil: Date | null;
  canUndo: boolean;
}

async function viewsOf(
  db: DbClient,
  rows: readonly repo.BatchRow[],
  now: Date,
): Promise<ImportBatchView[]> {
  const names = await userDisplayNames(
    db,
    rows.flatMap((r) => [r.createdById, r.undoneById]),
  );
  return rows.map((r) => ({
    id: r.id,
    code: batchCode(r.number),
    kind: r.kind,
    kindLabel: IMPORT_SPECS[r.kind].label,
    status: r.status,
    duplicateMode: r.duplicateMode,
    fileName: r.fileName,
    hasFile: r.fileKey !== null,
    rowCount: r.rowCount,
    createdCount: r.createdCount,
    updatedCount: r.updatedCount,
    skippedCount: r.skippedCount,
    createdByName: names.get(r.createdById) ?? "—",
    createdAt: r.createdAt,
    committedAt: r.committedAt,
    undoneAt: r.undoneAt,
    undoneByName: r.undoneById ? (names.get(r.undoneById) ?? "—") : null,
    undoUntil: r.committedAt && r.status === "COMMITTED" ? undoDeadline(r.committedAt) : null,
    canUndo: canUndo(r, now),
  }));
}

/**
 * [VI] Lịch sử 30 lô gần nhất. / [EN] The 30 most recent batches.
 * @req I.2
 */
export async function importHistory(
  deps: ImportsDeps,
  session: SessionView,
): Promise<{ ok: true; batches: ImportBatchView[] } | { ok: false; reason: "forbidden" }> {
  const now = deps.now();
  if (!mayImport(session, now)) return { ok: false, reason: "forbidden" };
  const rows = await repo.recentBatches(deps.db, HISTORY_LIMIT);
  return { ok: true, batches: await viewsOf(deps.db, rows, now) };
}

/**
 * [VI] File mẫu .xlsx cho một loại, chỉ người được nhập dữ liệu mới tải được. / [EN] The .xlsx template, importers only.
 * @req I.2
 */
export async function importTemplateFor(
  deps: Pick<ImportsDeps, "now">,
  session: SessionView,
  kind: string,
): Promise<
  | { ok: true; fileName: string; bytes: Uint8Array }
  | { ok: false; reason: "forbidden" | "not_found" }
> {
  if (!mayImport(session, deps.now())) return { ok: false, reason: "forbidden" };
  if (!isImportKind(kind)) return { ok: false, reason: "not_found" };
  return { ok: true, ...(await importTemplate(kind)) };
}

// ───────────── Tải file lên / Upload ─────────────

/** [VI] Kết quả tải file lên. / [EN] Upload result. */
export type UploadImportResult =
  | { ok: true; batchId: string }
  | {
      ok: false;
      reason:
        | "forbidden"
        | "invalid_kind"
        | "no_file"
        | "too_large"
        | "not_xlsx"
        | "unreadable"
        | "empty"
        | "too_many_rows";
    }
  | { ok: false; reason: "wrong_template"; missing: string[] };

const cleanFileName = (name: string) =>
  (name.split(/[\\/]/).pop() ?? "")
    // [VI] Bỏ ký tự điều khiển (mã < 32). / [EN] Drop control characters (code < 32).
    .split("")
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join("")
    .trim()
    .slice(0, IMPORT_LIMITS.fileNameLength) || "du-lieu.xlsx";

/**
 * [VI] Nhận file Excel: kiểm loại, cỡ, đúng mẫu, số dòng; lưu file vào kho, tạo lô "xem trước". Chưa ghi dữ liệu nào.
 * [EN] Receives an Excel file: checks kind, size, template and row count; stores it and creates a "preview" batch.
 *      No data is written yet.
 * @req I.2
 */
export async function uploadImport(
  deps: ImportsDeps,
  session: SessionView,
  input: { kind: string; duplicateMode: string; fileName: string; bytes: Uint8Array },
): Promise<UploadImportResult> {
  const now = deps.now();
  if (!mayImport(session, now)) return { ok: false, reason: "forbidden" };
  if (!isImportKind(input.kind)) return { ok: false, reason: "invalid_kind" };
  if (input.bytes.byteLength === 0) return { ok: false, reason: "no_file" };
  if (input.bytes.byteLength > IMPORT_LIMITS.maxBytes) return { ok: false, reason: "too_large" };
  const fileName = cleanFileName(input.fileName);
  if (!/\.xlsx$/i.test(fileName)) return { ok: false, reason: "not_xlsx" };
  const sheet = await readImportSheet(input.kind, input.bytes);
  if (!sheet.ok) return sheet;

  const kind = input.kind;
  const duplicateMode: DuplicateModeId =
    IMPORT_SPECS[kind].updatable && input.duplicateMode === "UPDATE" ? "UPDATE" : "SKIP";
  const fileKey = `imports/${randomUUID()}.xlsx`;
  await deps.files.put(fileKey, input.bytes, XLSX_TYPE);
  try {
    const batch = await deps.transact(async (tx) => {
      const created = await repo.insertBatch(tx, {
        kind,
        duplicateMode,
        fileName,
        fileKey,
        rowCount: sheet.rows.length,
        createdById: session.user.id,
      });
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "import.uploaded",
        resource: { type: "ImportBatch", id: created.id },
        metadata: { kind, rows: sheet.rows.length, duplicateMode },
      });
      return created;
    });
    return { ok: true, batchId: batch.id };
  } catch (error) {
    await deps.files.delete(fileKey).catch(() => undefined);
    throw error;
  }
}

// ───────────── Chạy từng dòng / Running rows ─────────────

/** [VI] Một bản ghi sẽ ghi vào ImportItem. / [EN] One record to store as an ImportItem. */
interface ItemDraft {
  rowNo: number;
  action: "CREATED" | "UPDATED";
  entityType: string;
  entityId: string;
  before: Record<string, string | number | null> | null;
}

interface RunContext {
  tx: TxClient;
  session: SessionView;
  batchId: string;
  kind: ImportKindId;
  mode: DuplicateModeId;
  now: Date;
  today: Date;
  passwordHash: string;
  /** [VI] Phụ thuộc của courses/classes chạy trong transaction này. / [EN] courses/classes deps bound to this transaction. */
  scoped: CoursesDeps & ClassesDeps;
}

interface RowRun {
  result: RowResult;
  item: ItemDraft | null;
}

const cell = (row: SheetRow, key: string) => row.cells[key] ?? "";

function labelOf(kind: ImportKindId, row: SheetRow): string {
  switch (kind) {
    case "STUDENTS":
    case "TEACHERS":
      return cell(row, "fullName");
    case "COURSES":
      return [cell(row, "code"), cell(row, "name")].filter(Boolean).join(" · ");
    case "CLASSES":
      return cell(row, "name");
    case "ENROLLMENTS":
      return [cell(row, "student"), cell(row, "className")].filter(Boolean).join(" → ");
    case "LEADS":
      return cell(row, "fullName");
  }
}

const failed = (row: SheetRow, ctx: RunContext, messages: string[]): RowRun => ({
  result: { rowNo: row.rowNo, outcome: "error", label: labelOf(ctx.kind, row), messages },
  item: null,
});

const skipped = (row: SheetRow, ctx: RunContext, message: string): RowRun => ({
  result: { rowNo: row.rowNo, outcome: "skip", label: labelOf(ctx.kind, row), messages: [message] },
  item: null,
});

const done = (row: SheetRow, ctx: RunContext, item: Omit<ItemDraft, "rowNo">): RowRun => ({
  result: {
    rowNo: row.rowNo,
    outcome: item.action === "CREATED" ? "create" : "update",
    label: labelOf(ctx.kind, row),
    messages: [],
  },
  item: { ...item, rowNo: row.rowNo },
});

function fieldErrors(
  kind: ImportKindId,
  errors: Readonly<Record<string, string | undefined>>,
  rename: Readonly<Record<string, string>> = {},
): string[] {
  const messages = new Set<string>();
  for (const [field, issue] of Object.entries(errors)) {
    if (!issue) continue;
    const base = field.split(".")[0] ?? field;
    messages.add(issueText(kind, rename[base] ?? base, issue));
  }
  return [...messages];
}

const ACCOUNT_FAILURE: Readonly<Record<string, string>> = {
  forbidden: "Bạn không có quyền tạo tài khoản",
  invalid_name: "Họ và tên: không hợp lệ",
  invalid_username: "Không tạo được tên đăng nhập",
  invalid_branch: "Chưa có chi nhánh để gắn tài khoản",
  username_taken: "Tên đăng nhập đã có người dùng",
};

const dateError = (kind: ImportKindId, field: string) =>
  `${issueText(kind, field, "invalid")} (dd/mm/yyyy)`;

async function runStudent(ctx: RunContext, row: SheetRow): Promise<RowRun> {
  const dateOfBirth = parseCellDate(cell(row, "dateOfBirth"));
  if (dateOfBirth === null) return failed(row, ctx, [dateError("STUDENTS", "dateOfBirth")]);
  const input: StudentImportInput = {
    fullName: cell(row, "fullName"),
    dateOfBirth,
    phone: cell(row, "phone"),
    email: cell(row, "email"),
    address: cell(row, "address"),
    level: cell(row, "level").toUpperCase(),
    note: cell(row, "note"),
    guardianName: cell(row, "guardianName"),
    guardianRelationship: cell(row, "guardianRelationship"),
    guardianPhone: cell(row, "guardianPhone"),
  };
  const parsed = parseStudentImport(input, ctx.today);
  if (!parsed.ok) return failed(row, ctx, fieldErrors("STUDENTS", parsed.errors));
  const { profile } = parsed.data;
  const existing =
    profile.phone || profile.email
      ? await findStudentByContact(ctx.tx, { phone: profile.phone, email: profile.email })
      : null;
  if (existing) {
    if (ctx.mode === "SKIP") return skipped(row, ctx, "Đã có học viên cùng SĐT hoặc email, bỏ qua");
    const before = await updateImportedStudent(ctx.tx, ctx.session, {
      studentId: existing.id,
      data: parsed.data,
      batchId: ctx.batchId,
    });
    if (!before) return failed(row, ctx, ["Không tìm thấy học viên để cập nhật"]);
    return done(row, ctx, {
      action: "UPDATED",
      entityType: "Student",
      entityId: existing.id,
      before: { ...before },
    });
  }
  const created = await insertImportedStudent(ctx.tx, ctx.session, {
    data: parsed.data,
    passwordHash: ctx.passwordHash,
    batchId: ctx.batchId,
    now: ctx.now,
  });
  if (!created.ok)
    return failed(row, ctx, [ACCOUNT_FAILURE[created.reason] ?? "Không tạo được tài khoản"]);
  return done(row, ctx, {
    action: "CREATED",
    entityType: "Student",
    entityId: created.studentId,
    before: null,
  });
}

async function runTeacher(ctx: RunContext, row: SheetRow): Promise<RowRun> {
  const startedOn = parseCellDate(cell(row, "startedOn"));
  if (startedOn === null) return failed(row, ctx, [dateError("TEACHERS", "startedOn")]);
  const parsed = parseTeacherImport(
    {
      fullName: cell(row, "fullName"),
      phone: cell(row, "phone"),
      email: cell(row, "email"),
      specialization: cell(row, "specialization"),
      startedOn,
    },
    ctx.today,
  );
  if (!parsed.ok) return failed(row, ctx, fieldErrors("TEACHERS", parsed.errors));
  const data = parsed.value;
  const existing =
    data.phone || data.email
      ? await findTeacherByContact(ctx.tx, { phone: data.phone, email: data.email })
      : null;
  if (existing) {
    if (ctx.mode === "SKIP")
      return skipped(row, ctx, "Đã có giáo viên cùng SĐT hoặc email, bỏ qua");
    const before = await updateImportedTeacher(ctx.tx, ctx.session, {
      teacherId: existing.id,
      data,
      batchId: ctx.batchId,
    });
    if (!before) return failed(row, ctx, ["Không tìm thấy giáo viên để cập nhật"]);
    return done(row, ctx, {
      action: "UPDATED",
      entityType: "Teacher",
      entityId: existing.id,
      before: { ...before },
    });
  }
  const created = await insertImportedTeacher(ctx.tx, ctx.session, {
    data,
    passwordHash: ctx.passwordHash,
    batchId: ctx.batchId,
    now: ctx.now,
  });
  if (!created.ok)
    return failed(row, ctx, [ACCOUNT_FAILURE[created.reason] ?? "Không tạo được tài khoản"]);
  return done(row, ctx, {
    action: "CREATED",
    entityType: "Teacher",
    entityId: created.teacherId,
    before: null,
  });
}

async function runCourse(ctx: RunContext, row: SheetRow): Promise<RowRun> {
  const code = cell(row, "code");
  if (code && (await courseIdByCode(ctx.tx, code))) {
    return skipped(row, ctx, `Đã có khóa mã ${code}, bỏ qua`);
  }
  const priceUnit = parsePriceUnit(cell(row, "priceUnit"));
  if (!priceUnit) return failed(row, ctx, [issueText("COURSES", "priceUnit", "invalid")]);
  const saved = await createCourse(ctx.scoped, ctx.session, {
    code,
    name: cell(row, "name"),
    level: cell(row, "level").toUpperCase(),
    sessionCount: cell(row, "sessionCount"),
    sessionMinutes: cell(row, "sessionMinutes"),
    tuition: cell(row, "tuition"),
    priceUnit,
    description: cell(row, "description"),
  });
  if (saved.ok)
    return done(row, ctx, {
      action: "CREATED",
      entityType: "Course",
      entityId: saved.courseId,
      before: null,
    });
  if (saved.reason === "invalid") {
    return failed(row, ctx, fieldErrors("COURSES", saved.errors, { tuitionVnd: "tuition" }));
  }
  if (saved.reason === "code_taken") return skipped(row, ctx, `Đã có khóa mã ${code}, bỏ qua`);
  return failed(row, ctx, ["Bạn không có quyền tạo khóa học"]);
}

async function runClass(ctx: RunContext, row: SheetRow): Promise<RowRun> {
  const name = cell(row, "name");
  if (name && (await classByName(ctx.tx, name)))
    return skipped(row, ctx, `Đã có lớp "${name}", bỏ qua`);
  const messages: string[] = [];
  const courseCode = cell(row, "courseCode");
  const course = courseCode ? await courseIdByCode(ctx.tx, courseCode) : null;
  if (!courseCode) messages.push(issueText("CLASSES", "courseCode", "required"));
  else if (!course) messages.push(`Chưa có khóa mã ${courseCode} trên hệ thống`);
  else if (course.archived) messages.push(`Khóa ${courseCode} đã lưu trữ`);
  const mode = parseMode(cell(row, "mode"));
  if (!mode) messages.push(issueText("CLASSES", "mode", "invalid"));
  const startsOn = parseCellDate(cell(row, "startsOn"));
  if (startsOn === null) messages.push(dateError("CLASSES", "startsOn"));
  const endsOn = parseCellDate(cell(row, "endsOn"));
  if (endsOn === null) messages.push(dateError("CLASSES", "endsOn"));
  const scheduleText = cell(row, "schedule");
  const slots = scheduleText ? parseSchedule(scheduleText) : [];
  if (!scheduleText) messages.push(issueText("CLASSES", "schedule", "required"));
  else if (!slots)
    messages.push("Lịch học: không đọc được, ghi như T2 18:00-19:30; T5 18:00-19:30");
  let teacherId: string | undefined;
  const teacherText = cell(row, "teacher");
  if (teacherText) {
    const teacher = await findTeacherByContact(ctx.tx, contactOf(teacherText));
    if (teacher) teacherId = teacher.id;
    else messages.push(`Không tìm thấy giáo viên ${teacherText}`);
  }
  if (messages.length > 0 || !course || !mode || startsOn === null || endsOn === null || !slots) {
    return failed(row, ctx, messages);
  }
  const saved = await createClass(ctx.scoped, ctx.session, {
    courseId: course.id,
    name,
    mode,
    room: cell(row, "room"),
    startsOn,
    endsOn,
    minStudents: cell(row, "minStudents"),
    maxStudents: cell(row, "maxStudents"),
    tuition: cell(row, "tuition"),
    note: cell(row, "note"),
    slots,
    teacherId,
    acceptClashes: true,
  });
  if (saved.ok)
    return done(row, ctx, {
      action: "CREATED",
      entityType: "Class",
      entityId: saved.classId,
      before: null,
    });
  if (saved.reason === "invalid") {
    return failed(
      row,
      ctx,
      fieldErrors("CLASSES", saved.errors, {
        slots: "schedule",
        courseId: "courseCode",
        teacherId: "teacher",
        tuitionVnd: "tuition",
        branchId: "name",
      }),
    );
  }
  return failed(row, ctx, ["Không tạo được lớp"]);
}

const ENROLL_FAILURE: Readonly<Record<string, string>> = {
  class_closed: "Lớp đã kết thúc hoặc đã hủy",
  class_full: "Lớp đã đủ sĩ số",
  student_not_studying: "Học viên không ở trạng thái Đang học",
  no_account: "Học viên chưa có tài khoản",
  not_found: "Không tìm thấy học viên hoặc lớp",
};

async function runEnrollment(ctx: RunContext, row: SheetRow): Promise<RowRun> {
  const messages: string[] = [];
  const contact = contactOf(cell(row, "student"));
  const student =
    contact.phone || contact.email ? await findStudentByContact(ctx.tx, contact) : null;
  if (!contact.phone && !contact.email)
    messages.push(issueText("ENROLLMENTS", "student", "required"));
  else if (!student) messages.push(`Không tìm thấy học viên ${cell(row, "student")}`);
  const className = cell(row, "className");
  const cls = className ? await classByName(ctx.tx, className) : null;
  if (!className) messages.push(issueText("ENROLLMENTS", "className", "required"));
  else if (!cls) messages.push(`Không tìm thấy lớp "${className}"`);
  const joinedText = parseCellDate(cell(row, "joinedOn"));
  if (joinedText === null) messages.push(dateError("ENROLLMENTS", "joinedOn"));
  const dueText = parseCellDate(cell(row, "dueOn"));
  if (dueText === null) messages.push(dateError("ENROLLMENTS", "dueOn"));
  const debtText = cell(row, "debt");
  const debt = debtText === "" ? null : parseVndAmount(debtText);
  if (debtText !== "" && debt === null) messages.push(issueText("ENROLLMENTS", "debt", "invalid"));
  if (messages.length > 0 || !student || !cls || joinedText === null || dueText === null) {
    return failed(row, ctx, messages);
  }
  const joinedOn = joinedText ? parseIsoDate(joinedText) : null;
  const enrolled = await importEnrollment(ctx.tx, ctx.session, {
    classId: cls.id,
    studentId: student.id,
    joinedOn,
    // [VI] Có cột "Còn nợ" thì không tự thu theo lớp. / [EN] A "Còn nợ" value turns automatic billing off.
    billing: debt === null ? "auto" : "none",
    batchId: ctx.batchId,
    now: ctx.now,
  });
  if (!enrolled.ok) {
    if (enrolled.reason === "already_enrolled")
      return skipped(row, ctx, "Học viên đã ở trong lớp này, bỏ qua");
    return failed(row, ctx, [ENROLL_FAILURE[enrolled.reason] ?? "Không ghi danh được"]);
  }
  if (debt !== null && debt > 0) {
    await insertOpeningDebt(ctx.tx, {
      enrollmentId: enrolled.enrollmentId,
      studentId: student.id,
      classId: cls.id,
      amountVnd: debt,
      billedFrom: joinedOn ?? ctx.today,
      dueOn: (dueText ? parseIsoDate(dueText) : null) ?? ctx.today,
      batchId: ctx.batchId,
      actorUserId: ctx.session.user.id,
    });
  }
  return done(row, ctx, {
    action: "CREATED",
    entityType: "Enrollment",
    entityId: enrolled.enrollmentId,
    before: null,
  });
}

/**
 * [VI] Tên ngắn của cách đồng ý trong file mẫu (G2B-01), ngoài nhãn đầy đủ và mã.
 * [EN] Short consent-method names used in the template (G2B-01), besides the full labels and codes.
 */
const CONSENT_SHORT: Readonly<Record<LeadConsentMethodId, string>> = {
  PHONE: "Điện thoại",
  IN_PERSON: "Trực tiếp",
  ONLINE_FORM: "Form online",
  PAPER: "Ký phiếu",
};

/**
 * [VI] Một dòng lead đang tư vấn (G2B-01): đọc nguồn, nhu cầu, cách đồng ý theo nhãn hoặc mã; người phụ trách theo họ
 *      tên Chủ TT/Giáo vụ (trùng tên thì báo lỗi). Trùng SĐT/email với lead có sẵn thì bỏ qua hay cập nhật.
 * [EN] One lead-in-progress row (G2B-01): source, goal and consent read by label or code; the assignee by an
 *      owner's/staff member's name (ambiguous names fail). A phone/email matching an existing lead is skipped or
 *      updated.
 */
async function runLead(ctx: RunContext, row: SheetRow): Promise<RowRun> {
  const pick = <T extends string>(key: string, labels: Readonly<Record<T, string>>) => {
    const text = cell(row, key);
    return text ? (matchChoice(text, labels) ?? "?") : "";
  };
  const consent =
    matchChoice(cell(row, "consentMethod"), CONSENT_SHORT) ??
    pick("consentMethod", LEAD_CONSENT_LABEL);
  let assigneeId = "";
  const assigneeName = cell(row, "assignee");
  if (assigneeName) {
    const wanted = foldText(assigneeName);
    const matches = (await importAssignees(ctx.tx)).filter(
      (option) => foldText(option.name) === wanted,
    );
    const only = matches.length === 1 ? matches[0] : undefined;
    if (!only) {
      return failed(row, ctx, [
        matches.length === 0
          ? "Người phụ trách: không có Chủ TT hoặc Giáo vụ tên này"
          : "Người phụ trách: có nhiều người trùng tên, giao trực tiếp trên web",
      ]);
    }
    assigneeId = only.id;
  }
  const parsed = parseLeadInput(
    {
      fullName: cell(row, "fullName"),
      phone: cell(row, "phone"),
      email: cell(row, "email"),
      birthYear: cell(row, "birthYear"),
      source: pick("source", LEAD_SOURCE_LABEL),
      need: pick("need", LEAD_NEED_LABEL),
      preferredTime: cell(row, "preferredTime"),
      note: cell(row, "note"),
      assigneeId,
      consentMethod: consent,
    },
    ctx.today,
  );
  if (!parsed.ok) return failed(row, ctx, fieldErrors("LEADS", parsed.errors));
  const data = parsed.value;
  const existing = await findLeadForImport(ctx.tx, data);
  if (existing) {
    if (ctx.mode === "SKIP") return skipped(row, ctx, "Đã có lead cùng SĐT hoặc email, bỏ qua");
    if (existing.status === "ENROLLED") {
      return skipped(row, ctx, "Lead cùng SĐT hoặc email đã đăng ký học, bỏ qua");
    }
    const before = await updateImportedLead(ctx.tx, ctx.session, {
      leadId: existing.id,
      data,
      batchId: ctx.batchId,
    });
    if (!before) return failed(row, ctx, ["Không tìm thấy lead để cập nhật"]);
    return done(row, ctx, {
      action: "UPDATED",
      entityType: "Lead",
      entityId: existing.id,
      before: { ...before },
    });
  }
  const leadId = await insertImportedLead(ctx.tx, ctx.session, {
    data,
    batchId: ctx.batchId,
    now: ctx.now,
  });
  return done(row, ctx, { action: "CREATED", entityType: "Lead", entityId: leadId, before: null });
}

const RUNNERS: Readonly<Record<ImportKindId, (ctx: RunContext, row: SheetRow) => Promise<RowRun>>> =
  {
    STUDENTS: runStudent,
    TEACHERS: runTeacher,
    COURSES: runCourse,
    CLASSES: runClass,
    ENROLLMENTS: runEnrollment,
    LEADS: runLead,
  };

interface RunOutcome {
  rows: RowResult[];
  items: ItemDraft[];
  tally: RowTally;
}

/** [VI] Ném ra để hủy transaction mà vẫn mang kết quả. / [EN] Thrown to roll back while carrying the outcome. */
class Rollback extends Error {
  constructor(readonly outcome: RunOutcome) {
    super("import rollback");
  }
}

async function runRows(
  tx: TxClient,
  session: SessionView,
  batch: repo.BatchRow,
  rows: readonly SheetRow[],
  now: Date,
  passwordHash: string,
): Promise<RunOutcome> {
  const ctx: RunContext = {
    tx,
    session,
    batchId: batch.id,
    kind: batch.kind,
    mode: batch.duplicateMode,
    now,
    today: vnToday(now),
    passwordHash,
    // [VI] courses/classes nhận DbClient; ở đây trỏ vào transaction đang chạy. / [EN] Bind courses/classes to this tx.
    scoped: { db: tx as unknown as DbClient, transact: (work) => work(tx), now: () => now },
  };
  const results: RowResult[] = [];
  const items: ItemDraft[] = [];
  for (const row of rows) {
    const run = await RUNNERS[batch.kind](ctx, row);
    results.push(run.result);
    if (run.item) items.push(run.item);
  }
  return { rows: results, items, tally: tallyRows(results) };
}

async function sheetOf(deps: ImportsDeps, batch: repo.BatchRow): Promise<SheetRow[] | null> {
  if (!batch.fileKey) return null;
  const bytes = await deps.files.get(batch.fileKey);
  if (!bytes) return null;
  const sheet = await readImportSheet(batch.kind, bytes);
  return sheet.ok ? sheet.rows : null;
}

// ───────────── Xem trước, nhập / Preview, commit ─────────────

/** [VI] Chi tiết một lô. / [EN] One batch's detail. */
export type ImportDetailResult =
  | { ok: true; batch: ImportBatchView; rows: RowResult[]; tally: RowTally; fileMissing: boolean }
  | { ok: false; reason: "forbidden" | "not_found" };

const ENTITY_LABEL: Readonly<Record<string, string>> = {
  Student: "Học viên",
  Teacher: "Giáo viên",
  Course: "Khóa học",
  Class: "Lớp học",
  Enrollment: "Ghi danh",
};

/**
 * [VI] Chi tiết lô. Lô xem trước: chạy thử toàn bộ rồi hủy để hiện từng dòng sẽ tạo/cập nhật/bỏ qua/lỗi. Lô đã nhập
 *      hoặc đã hủy: hiện các bản ghi đã tạo/cập nhật, ghép tên từ file gốc nếu còn.
 * [EN] Batch detail. Preview batches dry-run everything and roll back to show what each row would do. Committed or
 *      undone batches list the records created/updated, labelled from the original file while it is kept.
 * @req I.2
 */
export async function importDetail(
  deps: ImportsDeps,
  session: SessionView,
  batchId: string,
): Promise<ImportDetailResult> {
  const now = deps.now();
  if (!mayImport(session, now)) return { ok: false, reason: "forbidden" };
  const row = /^[0-9a-f-]{36}$/i.test(batchId) ? await repo.findBatch(deps.db, batchId) : null;
  if (!row) return { ok: false, reason: "not_found" };
  const [batch] = await viewsOf(deps.db, [row], now);
  if (!batch) return { ok: false, reason: "not_found" };
  const sheet = await sheetOf(deps, row);

  if (row.status === "PREVIEW") {
    if (!sheet) {
      return { ok: true, batch, rows: [], tally: tallyRows([]), fileMissing: true };
    }
    const outcome = await dryRun(deps, session, row, sheet, now);
    return { ok: true, batch, rows: outcome.rows, tally: outcome.tally, fileMissing: false };
  }

  const labels = new Map((sheet ?? []).map((r) => [r.rowNo, labelOf(row.kind, r)]));
  const items = await repo.itemsOf(deps.db, row.id);
  const rows: RowResult[] = items.map((item) => ({
    rowNo: item.rowNo,
    outcome: item.action === "CREATED" ? "create" : "update",
    label: labels.get(item.rowNo) ?? ENTITY_LABEL[item.entityType] ?? item.entityType,
    messages: [],
  }));
  return { ok: true, batch, rows, tally: tallyRows(rows), fileMissing: sheet === null };
}

async function dryRun(
  deps: ImportsDeps,
  session: SessionView,
  batch: repo.BatchRow,
  sheet: readonly SheetRow[],
  now: Date,
): Promise<RunOutcome> {
  const passwordHash = await unusablePasswordHash();
  try {
    await deps.transact(async (tx) => {
      throw new Rollback(await runRows(tx, session, batch, sheet, now, passwordHash));
    });
  } catch (error) {
    if (error instanceof Rollback) return error.outcome;
    throw error;
  }
  throw new Error("unreachable");
}

/** [VI] Kết quả nhập. / [EN] Commit result. */
export type CommitImportResult =
  | { ok: true; tally: RowTally }
  | { ok: false; reason: "forbidden" | "not_found" | "not_preview" | "file_missing" }
  | { ok: false; reason: "has_errors"; tally: RowTally };

/**
 * [VI] Nhập thật: chạy lại toàn bộ trong một transaction; còn dòng lỗi thì hủy hết, không ghi gì. Thành công thì ghi
 *      từng bản ghi vào ImportItem (để hủy lô), chốt lô, audit `import.committed` (chỉ số đếm).
 * [EN] Commits: runs everything again in one transaction; any failing row rolls everything back. On success each
 *      record goes to ImportItem (for undo), the batch is committed and `import.committed` is audited (counts only).
 * @req I.2
 */
export async function commitImport(
  deps: ImportsDeps,
  session: SessionView,
  batchId: string,
): Promise<CommitImportResult> {
  const now = deps.now();
  if (!mayImport(session, now)) return { ok: false, reason: "forbidden" };
  const batch = /^[0-9a-f-]{36}$/i.test(batchId) ? await repo.findBatch(deps.db, batchId) : null;
  if (!batch) return { ok: false, reason: "not_found" };
  if (batch.status !== "PREVIEW") return { ok: false, reason: "not_preview" };
  const sheet = await sheetOf(deps, batch);
  if (!sheet) return { ok: false, reason: "file_missing" };
  const passwordHash = await unusablePasswordHash();
  try {
    const tally = await deps.transact(async (tx) => {
      const outcome = await runRows(tx, session, batch, sheet, now, passwordHash);
      if (outcome.tally.error > 0) throw new Rollback(outcome);
      await repo.insertItems(tx, batch.id, outcome.items);
      const changed = await repo.commitBatch(tx, batch.id, {
        createdCount: outcome.tally.create,
        updatedCount: outcome.tally.update,
        skippedCount: outcome.tally.skip,
        at: now,
      });
      if (changed === 0) throw new Rollback({ ...outcome, tally: { ...outcome.tally, error: -1 } });
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "import.committed",
        resource: { type: "ImportBatch", id: batch.id },
        metadata: {
          kind: batch.kind,
          created: outcome.tally.create,
          updated: outcome.tally.update,
          skipped: outcome.tally.skip,
        },
      });
      return outcome.tally;
    });
    return { ok: true, tally };
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
    if (error.outcome.tally.error < 0) return { ok: false, reason: "not_preview" };
    return { ok: false, reason: "has_errors", tally: error.outcome.tally };
  }
}

// ───────────── Hủy lô / Undo ─────────────

/** [VI] Kết quả hủy lô. / [EN] Undo result. */
export type UndoImportResult =
  | { ok: true }
  | { ok: false; reason: "forbidden" | "not_found" | "not_undoable" }
  | { ok: false; reason: "in_use"; rowNo: number | null };

/** [VI] Một bản ghi đã phát sinh dữ liệu, không hủy được. / [EN] A record others depend on; undo stops. */
class UndoBlocked extends Error {
  constructor(readonly rowNo: number | null) {
    super("import undo blocked");
  }
}

const isForeignKeyError = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "P2003";

async function undoItem(
  tx: TxClient,
  item: { action: string; entityType: string; entityId: string; before: unknown },
): Promise<boolean> {
  const id = item.entityId;
  if (item.action === "UPDATED") {
    if (!item.before || typeof item.before !== "object") return false;
    if (item.entityType === "Student")
      await restoreImportedStudent(tx, id, item.before as StudentFieldsSnapshot);
    else if (item.entityType === "Teacher")
      await restoreImportedTeacher(tx, id, item.before as TeacherFieldsSnapshot);
    else if (item.entityType === "Lead")
      return restoreImportedLead(tx, id, item.before as LeadFieldsSnapshot);
    else return false;
    return true;
  }
  switch (item.entityType) {
    case "Enrollment": {
      const ref = await enrollmentRef(tx, id);
      if (!ref) return true;
      if (await hasAttendanceInClass(tx, ref.studentId, ref.classId)) return false;
      if (!(await dropUnpaidCharge(tx, id))) return false;
      return (await deleteImportedEnrollment(tx, id)) !== "in_use";
    }
    case "Class":
      return (await deleteImportedClass(tx, id)) !== "in_use";
    case "Course":
      if ((await courseClassCount(tx, id)) > 0) return false;
      await deleteImportedCourse(tx, id);
      return true;
    case "Teacher":
      if ((await teacherClassCount(tx, id)) > 0) return false;
      return (await deleteImportedTeacher(tx, id)) !== "in_use";
    case "Student":
      if ((await studentEnrollmentCount(tx, id)) > 0) return false;
      return (await deleteImportedStudent(tx, id)) !== "in_use";
    case "Lead":
      return (await deleteImportedLead(tx, id)) !== "in_use";
    default:
      return false;
  }
}

/**
 * [VI] Hủy lô trong 7 ngày: đi từ dòng cuối lên, xóa bản ghi đã tạo, trả lại giá trị cũ cho bản ghi đã cập nhật. Một
 *      bản ghi đã phát sinh dữ liệu (đã đăng nhập, điểm danh, đóng tiền, xếp lớp) thì dừng và không hủy gì cả.
 * [EN] Undoes a batch within 7 days, bottom-up: created records are deleted, updated ones get their old values back.
 *      If any record already has dependent data (sign-in, attendance, payments, enrollments) nothing is undone.
 * @req I.2
 */
export async function undoImport(
  deps: ImportsDeps,
  session: SessionView,
  batchId: string,
): Promise<UndoImportResult> {
  const now = deps.now();
  if (!mayImport(session, now)) return { ok: false, reason: "forbidden" };
  const batch = /^[0-9a-f-]{36}$/i.test(batchId) ? await repo.findBatch(deps.db, batchId) : null;
  if (!batch) return { ok: false, reason: "not_found" };
  if (!canUndo(batch, now)) return { ok: false, reason: "not_undoable" };
  try {
    await deps.transact(async (tx) => {
      const items = await repo.itemsForUndo(tx, batch.id);
      for (const item of items) {
        if (!(await undoItem(tx, item))) throw new UndoBlocked(item.rowNo);
      }
      if ((await repo.markUndone(tx, batch.id, session.user.id, now)) === 0)
        throw new UndoBlocked(null);
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "import.undone",
        resource: { type: "ImportBatch", id: batch.id },
        metadata: { kind: batch.kind, records: items.length },
      });
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof UndoBlocked) {
      return error.rowNo === null
        ? { ok: false, reason: "not_undoable" }
        : { ok: false, reason: "in_use", rowNo: error.rowNo };
    }
    if (isForeignKeyError(error)) return { ok: false, reason: "in_use", rowNo: null };
    throw error;
  }
}

// ───────────── Dọn dẹp hằng ngày / Daily sweep ─────────────

/** [VI] Số việc dọn đã làm. / [EN] What the sweep cleaned. */
export interface ImportSweepResult {
  previews: number;
  files: number;
  snapshots: number;
}

/**
 * [VI] Tác vụ imports-sweep hằng ngày: xóa lô chỉ xem trước quá 1 ngày (cả file), xóa file gốc quá 30 ngày, xóa giá trị
 *      cũ của bản ghi quá 7 ngày (hết hạn hủy lô). Chạy lại nhiều lần vẫn đúng.
 * [EN] The daily imports-sweep job: drops preview-only batches older than 1 day (with their files), deletes original
 *      files older than 30 days and clears old values once the 7-day undo window is over. Safe to re-run.
 * @req I.2
 */
export async function sweepImports(deps: ImportsDeps): Promise<ImportSweepResult> {
  const now = deps.now().getTime();
  const previews = await repo.stalePreviews(
    deps.db,
    new Date(now - IMPORT_LIMITS.previewDays * DAY_MS),
  );
  for (const batch of previews) {
    if (batch.fileKey) await deps.files.delete(batch.fileKey).catch(() => undefined);
  }
  await repo.deleteBatches(
    deps.db,
    previews.map((b) => b.id),
  );
  const old = await repo.oldFiles(deps.db, new Date(now - IMPORT_LIMITS.fileDays * DAY_MS));
  const cleared: string[] = [];
  for (const batch of old) {
    if (!batch.fileKey) continue;
    try {
      await deps.files.delete(batch.fileKey);
      cleared.push(batch.id);
    } catch {
      // [VI] Lần sau thử lại. / [EN] Retried next run.
    }
  }
  await repo.clearFileKeys(deps.db, cleared);
  const snapshots = await repo.clearBefore(
    deps.db,
    new Date(now - IMPORT_LIMITS.undoDays * DAY_MS),
  );
  return { previews: previews.length, files: cleared.length, snapshots };
}
