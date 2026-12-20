/**
 * [VI] Điểm số và nhận xét (3G, G6-01):
 *      - GV đang phụ trách lớp (và Chủ TT) tạo bài đánh giá (kiểm tra nhanh, giữa kỳ, cuối kỳ, thi thử HSK), nhập điểm
 *        và nhận xét từng HV, sửa lại được, xóa bài nhập nhầm. Lớp đang tuyển sinh hoặc đã hủy thì chưa/không nhập.
 *      - Chủ TT, Giáo vụ xem bảng điểm mọi lớp; GV xem lớp mình đang dạy; HV chỉ xem điểm của mình (mục 7).
 *      - Tên bài và nhận xét GV viết được che số điện thoại, liên lạc (mục 6.1) trước khi lưu; Chủ TT không bị che.
 *      - Mọi lần tạo bài, lưu điểm, xóa bài đều ghi audit (chỉ mã và số đếm, không ghi điểm hay nhận xét).
 *      Module không phát sự kiện; app báo "Có điểm mới" cho HV dựa vào `notifyUserIds` mà `saveGrades` trả về.
 * [EN] Grades and comments (3G, G6-01):
 *      - A class's current teachers (and owners) create assessments (quiz, midterm, final, HSK mock), enter each
 *        student's score and comment, edit them later and delete mistaken tests. Recruiting or cancelled classes refuse.
 *      - Owners and staff see every class's gradebook; teachers see the classes they teach; students only see their own
 *        grades (section 7).
 *      - Titles and comments written by teachers get phone numbers and contacts masked (section 6.1) before saving;
 *        owners are not masked.
 *      - Creating tests, saving grades and deleting tests are audited (ids and counts only, never scores or comments).
 *      The module emits no events; the app tells students "new grades" using the `notifyUserIds` `saveGrades` returns.
 * @req 3G, 6.1, 7
 * @see ADR-0002, ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { maskContacts } from "@ttt/contact-guard";
import { can, type Actor } from "@ttt/policy";
import { isAdminRole, type Role } from "@ttt/shared";
import { z } from "zod";
import { toActor, type SessionView } from "../accounts";
import {
  classAccessFacts,
  classIdsOfTeacher,
  classNamesById,
  sessionRoster,
  type ClassAccessFacts,
} from "../classes";
import type { DbClient, Transact } from "../kernel/runtime";
import { vnToday } from "../kernel/vn";
import { studentBriefs, studentIdOfUser } from "../students";
import { teacherIdOfUser } from "../teachers";
import * as repo from "./repo";
import {
  averagePercent,
  parseAssessment,
  parseEntries,
  percentOf,
  type AssessmentErrors,
  type AssessmentKindId,
  type EntriesIssue,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface GradesDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

const Uuid = z.uuid();

// ───────────── Người xem / Viewer ─────────────

/** [VI] Người đang thao tác, đã tra sẵn hồ sơ GV/HV. / [EN] The person acting, with teacher/student records resolved. */
interface Viewer {
  actor: Actor;
  userId: string;
  role: Role;
  admin: boolean;
  teacherId: string | null;
  studentId: string | null;
}

async function viewerOf(deps: GradesDeps, session: SessionView): Promise<Viewer> {
  const roles = session.user.roles;
  const role = roles[0];
  if (!role) throw new Error("[grades] phiên không có vai trò / session without a role");
  const [teacherId, studentId] = await Promise.all([
    roles.includes("TEACHER") ? teacherIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
    roles.includes("STUDENT") ? studentIdOfUser(deps.db, session.user.id) : Promise.resolve(null),
  ]);
  return {
    actor: toActor(session, deps.now()),
    userId: session.user.id,
    role,
    admin: roles.some(isAdminRole),
    teacherId,
    studentId,
  };
}

const auditActor = (viewer: Viewer) => ({
  kind: "user" as const,
  userId: viewer.userId,
  role: viewer.role,
});

/** [VI] Quyền của người xem trên một lớp. / [EN] The viewer's rights on one class. */
interface Rights {
  view: boolean;
  record: boolean;
}

async function rightsOn(deps: GradesDeps, viewer: Viewer, classId: string): Promise<Rights> {
  const teachesClass =
    viewer.teacherId !== null &&
    (await classIdsOfTeacher(deps.db, viewer.teacherId)).includes(classId);
  return {
    view: can(viewer.actor, "grade.view", { teachesClass }).allowed,
    record: can(viewer.actor, "grade.record", { teachesClass }).allowed,
  };
}

/** [VI] Lớp còn nhận điểm không (đang học hoặc đã kết thúc). / [EN] Whether a class takes grades (active or ended). */
const takesGrades = (facts: ClassAccessFacts) =>
  facts.status === "ACTIVE" || facts.status === "ENDED";

/** [VI] Che liên lạc khi người viết không phải admin (mục 6.1). / [EN] Masks contacts unless an admin wrote it (6.1). */
const guardFor = (viewer: Viewer, text: string) =>
  viewer.admin ? { text, masked: false } : maskContacts(text);

/**
 * [VI] HV của lớp có thể có điểm: HV trong lớp vào ngày tham chiếu (hôm nay, hoặc ngày kết thúc với lớp đã kết thúc)
 *      và vào các ngày thêm vào (ngày làm bài), cộng HV đã có điểm (đã rời lớp vẫn giữ).
 * [EN] Students who may hold grades in a class: members on the reference day (today, or the end day for ended classes)
 *      and on extra days (test days), plus anyone already graded (kept after leaving).
 */
async function gradableIds(
  deps: GradesDeps,
  facts: ClassAccessFacts,
  extraDays: readonly Date[],
  graded: readonly string[],
): Promise<{ current: Set<string>; all: Set<string> }> {
  const today = vnToday(deps.now());
  const refDay = facts.status === "ENDED" && facts.endedOn ? facts.endedOn : today;
  const days = [refDay, ...extraDays];
  const rosters = await Promise.all(days.map((day) => sessionRoster(deps.db, facts.id, day)));
  const current = new Set((rosters[0] ?? []).map((m) => m.studentId));
  const all = new Set([...rosters.flat().map((m) => m.studentId), ...graded]);
  return { current, all };
}

/**
 * [VI] Sắp tên kiểu Việt Nam: theo tên (chữ cuối), rồi họ tên đầy đủ. / [EN] Vietnamese name order: by given name (last
 *      word), then full name.
 */
function byGivenName(a: { fullName: string }, b: { fullName: string }): number {
  const given = (name: string) => name.trim().split(/\s+/).at(-1) ?? name;
  return (
    given(a.fullName).localeCompare(given(b.fullName), "vi") ||
    a.fullName.localeCompare(b.fullName, "vi")
  );
}

// ───────────── Bảng điểm lớp / Class gradebook ─────────────

/** [VI] Một bài đánh giá trên bảng điểm. / [EN] One assessment on the gradebook. */
export interface GradebookAssessment {
  id: string;
  kind: AssessmentKindId;
  title: string;
  takenOn: Date;
  maxScore: number;
  /** [VI] Số HV đã có điểm. / [EN] How many students have a score. */
  scored: number;
  /** [VI] Điểm trung bình (theo thang của bài), chưa ai có điểm thì null. / [EN] Mean score on the test's scale. */
  average: number | null;
}

/** [VI] Một ô điểm. / [EN] One gradebook cell. */
export interface GradeCell {
  score: number | null;
  comment: string | null;
}

/** [VI] Một HV trên bảng điểm. / [EN] One student on the gradebook. */
export interface GradebookStudent {
  studentId: string;
  code: string;
  fullName: string;
  /** [VI] Đã rời lớp (vẫn giữ điểm cũ). / [EN] Left the class (old grades kept). */
  left: boolean;
  cells: Record<string, GradeCell>;
  /** [VI] Trung bình phần trăm các bài đã có điểm. / [EN] Average percentage over scored tests. */
  averagePercent: number | null;
}

/** [VI] Bảng điểm của một lớp. / [EN] A class's gradebook. */
export interface Gradebook {
  classInfo: {
    id: string;
    name: string;
    courseName: string | null;
    status: ClassAccessFacts["status"];
  };
  assessments: GradebookAssessment[];
  students: GradebookStudent[];
  /** [VI] Được tạo bài, nhập điểm. / [EN] May create tests and enter grades. */
  canRecord: boolean;
  /** [VI] Lớp chưa học hoặc đã hủy nên chưa nhập được. / [EN] Recruiting or cancelled, so no entry yet. */
  closed: boolean;
}

/**
 * [VI] Bảng điểm của lớp cho Chủ TT, Giáo vụ và GV đang dạy lớp: mọi bài (cũ trước), mọi HV (đang học và đã rời mà có
 *      điểm) với điểm, nhận xét, trung bình. Không được xem hoặc không có lớp thì null (không lộ lớp có tồn tại).
 * [EN] A class's gradebook for owners, staff and the class's current teachers: every test (oldest first), every student
 *      (current, plus leavers who hold grades) with scores, comments and averages. Null when not allowed or missing
 *      (never revealing whether the class exists).
 * @req 3G, 7
 */
export async function classGradebook(
  deps: GradesDeps,
  session: SessionView,
  classId: string,
): Promise<Gradebook | null> {
  if (!Uuid.safeParse(classId).success) return null;
  const facts = (await classAccessFacts(deps.db, [classId])).get(classId);
  if (!facts) return null;
  const viewer = await viewerOf(deps, session);
  const rights = await rightsOn(deps, viewer, classId);
  if (!rights.view) return null;

  const assessments = await repo.assessmentsOfClass(deps.db, classId);
  const grades = await repo.gradesOfAssessments(
    deps.db,
    assessments.map((a) => a.id),
  );
  const ids = await gradableIds(
    deps,
    facts,
    [],
    grades.map((g) => g.studentId),
  );
  const briefs = await studentBriefs(deps.db, [...ids.all]);
  const maxOf = new Map(assessments.map((a) => [a.id, a.maxScore]));

  const cellsOf = new Map<string, Record<string, GradeCell>>();
  for (const grade of grades) {
    const cells = cellsOf.get(grade.studentId) ?? {};
    cells[grade.assessmentId] = { score: grade.score, comment: grade.comment };
    cellsOf.set(grade.studentId, cells);
  }
  const students = [...ids.all]
    .flatMap((studentId) => {
      const brief = briefs.get(studentId);
      if (!brief) return [];
      const cells = cellsOf.get(studentId) ?? {};
      return [
        {
          studentId,
          code: brief.code,
          fullName: brief.fullName,
          left: !ids.current.has(studentId),
          cells,
          averagePercent: averagePercent(
            Object.entries(cells).map(([assessmentId, cell]) => ({
              score: cell.score,
              maxScore: maxOf.get(assessmentId) ?? 1,
            })),
          ),
        },
      ];
    })
    // [VI] HV đang học trước, đã rời sau. / [EN] Current students first, leavers after.
    .sort((a, b) => Number(a.left) - Number(b.left) || byGivenName(a, b));

  return {
    classInfo: {
      id: facts.id,
      name: facts.name,
      courseName: facts.courseName,
      status: facts.status,
    },
    assessments: assessments.map((a) => {
      const scores = grades
        .filter((g) => g.assessmentId === a.id && g.score !== null)
        .map((g) => g.score as number);
      return {
        id: a.id,
        kind: a.kind,
        title: a.title,
        takenOn: a.takenOn,
        maxScore: a.maxScore,
        scored: scores.length,
        average:
          scores.length === 0
            ? null
            : Math.round((scores.reduce((sum, s) => sum + s, 0) / scores.length) * 100) / 100,
      };
    }),
    students,
    canRecord: rights.record && takesGrades(facts),
    closed: !takesGrades(facts),
  };
}

// ───────────── Tạo, xóa bài / Create, delete tests ─────────────

/** [VI] Lý do thao tác điểm không thành. / [EN] Why a grade action failed. */
export type GradeFailure =
  | { ok: false; reason: "forbidden" | "not_found" | "closed" }
  | { ok: false; reason: "invalid"; errors: AssessmentErrors }
  | { ok: false; reason: "bad_entries"; issue: EntriesIssue };

/** [VI] Kết quả tạo bài. / [EN] Create outcome. */
export type CreateAssessmentResult = { ok: true; id: string } | GradeFailure;

/**
 * [VI] Tạo bài đánh giá cho lớp (GV đang dạy lớp hoặc Chủ TT; lớp đang học hoặc đã kết thúc). Tên bài GV viết được che
 *      liên lạc. Ghi audit (mã lớp, loại bài).
 * [EN] Creates an assessment for a class (its current teachers or owners; active or ended classes). Teacher-written
 *      titles get contacts masked. Audited (class id, kind).
 * @req 3G, 6.1, 7
 */
export async function createAssessment(
  deps: GradesDeps,
  session: SessionView,
  input: { classId: string; kind: unknown; title: unknown; takenOn: unknown; maxScore: unknown },
): Promise<CreateAssessmentResult> {
  if (!Uuid.safeParse(input.classId).success) return { ok: false, reason: "not_found" };
  const facts = (await classAccessFacts(deps.db, [input.classId])).get(input.classId);
  if (!facts) return { ok: false, reason: "not_found" };
  const viewer = await viewerOf(deps, session);
  const rights = await rightsOn(deps, viewer, facts.id);
  if (!rights.record) return { ok: false, reason: rights.view ? "forbidden" : "not_found" };
  if (!takesGrades(facts)) return { ok: false, reason: "closed" };
  const parsed = parseAssessment(input, vnToday(deps.now()));
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const title = guardFor(viewer, parsed.value.title);

  const id = await deps.transact(async (tx) => {
    const created = await repo.insertAssessment(tx, {
      classId: facts.id,
      kind: parsed.value.kind,
      title: title.text,
      takenOn: parsed.value.takenOn,
      maxScore: parsed.value.maxScore,
      createdById: viewer.userId,
    });
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "assessment.created",
      resource: { type: "Assessment", id: created },
      metadata: { classId: facts.id, kind: parsed.value.kind, masked: title.masked },
    });
    return created;
  });
  return { ok: true, id };
}

/** [VI] Kết quả xóa bài. / [EN] Delete outcome. */
export type DeleteAssessmentResult = { ok: true; classId: string } | GradeFailure;

/**
 * [VI] Xóa bài đánh giá nhập nhầm cùng mọi điểm của bài (GV đang dạy lớp hoặc Chủ TT). Ghi audit (mã lớp, số điểm bị
 *      xóa).
 * [EN] Deletes a mistaken assessment with all its grades (the class's current teachers or owners). Audited (class id,
 *      how many grades went with it).
 * @req 3G, 7
 */
export async function deleteAssessment(
  deps: GradesDeps,
  session: SessionView,
  assessmentId: string,
): Promise<DeleteAssessmentResult> {
  if (!Uuid.safeParse(assessmentId).success) return { ok: false, reason: "not_found" };
  const assessment = await repo.findAssessment(deps.db, assessmentId);
  if (!assessment) return { ok: false, reason: "not_found" };
  const viewer = await viewerOf(deps, session);
  const rights = await rightsOn(deps, viewer, assessment.classId);
  if (!rights.record) return { ok: false, reason: rights.view ? "forbidden" : "not_found" };
  const grades = await repo.gradesOfAssessments(deps.db, [assessment.id]);

  return deps.transact(async (tx) => {
    const deleted = await repo.deleteAssessment(tx, assessment.id);
    if (deleted === 0) return { ok: false as const, reason: "not_found" as const };
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "assessment.deleted",
      resource: { type: "Assessment", id: assessment.id },
      metadata: { classId: assessment.classId, grades: grades.length },
    });
    return { ok: true as const, classId: assessment.classId };
  });
}

// ───────────── Nhập điểm / Enter grades ─────────────

/** [VI] Một bài kèm danh sách nhập điểm. / [EN] One test with its entry sheet. */
export interface ScoreSheet {
  assessment: GradebookAssessment & { classId: string };
  rows: { studentId: string; code: string; fullName: string; left: boolean; cell: GradeCell }[];
  canRecord: boolean;
}

/**
 * [VI] Danh sách nhập điểm của một bài: HV trong lớp vào ngày làm bài và hiện tại, cộng HV đã có điểm. Không được xem thì
 *      null.
 * [EN] The entry sheet of one test: students in the class on the test day and now, plus anyone already graded. Null
 *      when not allowed.
 * @req 3G, 7
 */
export async function scoreSheet(
  deps: GradesDeps,
  session: SessionView,
  assessmentId: string,
): Promise<ScoreSheet | null> {
  if (!Uuid.safeParse(assessmentId).success) return null;
  const assessment = await repo.findAssessment(deps.db, assessmentId);
  if (!assessment) return null;
  const facts = (await classAccessFacts(deps.db, [assessment.classId])).get(assessment.classId);
  if (!facts) return null;
  const viewer = await viewerOf(deps, session);
  const rights = await rightsOn(deps, viewer, facts.id);
  if (!rights.view) return null;
  const grades = await repo.gradesOfAssessments(deps.db, [assessment.id]);
  const ids = await gradableIds(
    deps,
    facts,
    [assessment.takenOn],
    grades.map((g) => g.studentId),
  );
  const briefs = await studentBriefs(deps.db, [...ids.all]);
  const cellOf = new Map(grades.map((g) => [g.studentId, { score: g.score, comment: g.comment }]));
  const scores = grades.flatMap((g) => (g.score === null ? [] : [g.score]));
  const rows = [...ids.all]
    .flatMap((studentId) => {
      const brief = briefs.get(studentId);
      if (!brief) return [];
      return [
        {
          studentId,
          code: brief.code,
          fullName: brief.fullName,
          left: !ids.current.has(studentId),
          cell: cellOf.get(studentId) ?? { score: null, comment: null },
        },
      ];
    })
    .sort((a, b) => Number(a.left) - Number(b.left) || byGivenName(a, b));
  return {
    assessment: {
      id: assessment.id,
      classId: assessment.classId,
      kind: assessment.kind,
      title: assessment.title,
      takenOn: assessment.takenOn,
      maxScore: assessment.maxScore,
      scored: scores.length,
      average:
        scores.length === 0
          ? null
          : Math.round((scores.reduce((sum, s) => sum + s, 0) / scores.length) * 100) / 100,
    },
    rows,
    canRecord: rights.record && takesGrades(facts),
  };
}

/** [VI] Kết quả lưu điểm. / [EN] Save outcome. */
export type SaveGradesResult =
  | {
      ok: true;
      saved: number;
      cleared: number;
      /** [VI] Tài khoản HV vừa có điểm lần đầu (app gửi thông báo). / [EN] Student accounts scored for the first time. */
      notifyUserIds: string[];
      classId: string;
    }
  | GradeFailure;

/**
 * [VI] Lưu điểm và nhận xét của một bài (GV đang dạy lớp hoặc Chủ TT). Chỉ HV có thể có điểm ở lớp; điểm từ 0 tới thang
 *      của bài; dòng trống xóa điểm cũ. Nhận xét GV viết được che liên lạc. Ghi audit (mã bài, số dòng; không ghi điểm).
 * [EN] Saves one test's scores and comments (the class's current teachers or owners). Only students who may be graded
 *      in the class; scores from 0 to the test's scale; blank rows clear old grades. Teacher comments get contacts
 *      masked. Audited (test id, row counts; never scores).
 * @req 3G, 6.1, 7
 */
export async function saveGrades(
  deps: GradesDeps,
  session: SessionView,
  input: {
    assessmentId: string;
    entries: readonly { studentId: string; score: string; comment: string }[];
  },
): Promise<SaveGradesResult> {
  if (!Uuid.safeParse(input.assessmentId).success) return { ok: false, reason: "not_found" };
  const assessment = await repo.findAssessment(deps.db, input.assessmentId);
  if (!assessment) return { ok: false, reason: "not_found" };
  const facts = (await classAccessFacts(deps.db, [assessment.classId])).get(assessment.classId);
  if (!facts) return { ok: false, reason: "not_found" };
  const viewer = await viewerOf(deps, session);
  const rights = await rightsOn(deps, viewer, facts.id);
  if (!rights.record) return { ok: false, reason: rights.view ? "forbidden" : "not_found" };
  if (!takesGrades(facts)) return { ok: false, reason: "closed" };
  const before = await repo.gradesOfAssessments(deps.db, [assessment.id]);
  const ids = await gradableIds(
    deps,
    facts,
    [assessment.takenOn],
    before.map((g) => g.studentId),
  );
  const parsed = parseEntries(input.entries, ids.all, assessment.maxScore);
  if (!parsed.ok) return { ok: false, reason: "bad_entries", issue: parsed.issue };
  let masked = 0;
  const entries = parsed.entries.map((entry) => {
    if (entry.comment === null) return entry;
    const guarded = guardFor(viewer, entry.comment);
    if (guarded.masked) masked += 1;
    return { ...entry, comment: guarded.text };
  });

  const result = await deps.transact(async (tx) => {
    const written = await repo.writeGrades(tx, {
      assessmentId: assessment.id,
      entries,
      byId: viewer.userId,
      at: deps.now(),
    });
    await recordAudit(tx, {
      actor: auditActor(viewer),
      action: "grade.recorded",
      resource: { type: "Assessment", id: assessment.id },
      metadata: {
        classId: assessment.classId,
        saved: written.saved,
        cleared: written.cleared,
        masked,
      },
    });
    return written;
  });

  // [VI] Chỉ báo HV vừa có điểm lần đầu ở bài này. / [EN] Only notify students scored on this test for the first time.
  const hadScore = new Set(before.filter((g) => g.score !== null).map((g) => g.studentId));
  const fresh = entries.filter((e) => e.score !== null && !hadScore.has(e.studentId));
  const briefs = await studentBriefs(
    deps.db,
    fresh.map((e) => e.studentId),
  );
  const notifyUserIds = fresh.flatMap((e) => {
    const userId = briefs.get(e.studentId)?.userId;
    return userId ? [userId] : [];
  });
  return { ok: true, ...result, notifyUserIds, classId: assessment.classId };
}

// ───────────── HV xem điểm / Student view ─────────────

/** [VI] Một điểm của HV. / [EN] One of the student's grades. */
export interface MyGrade {
  assessmentId: string;
  kind: AssessmentKindId;
  title: string;
  takenOn: Date;
  maxScore: number;
  score: number | null;
  comment: string | null;
  percent: number | null;
}

/** [VI] Điểm của HV trong một lớp. / [EN] The student's grades in one class. */
export interface MyClassGrades {
  classId: string;
  className: string;
  grades: MyGrade[];
  averagePercent: number | null;
}

/**
 * [VI] HV xem điểm và nhận xét của mình, nhóm theo lớp (cả lớp đã học xong), bài mới trước. Không phải HV thì null.
 * [EN] A student's own scores and comments grouped by class (finished classes too), newest test first. Null for
 *      non-students.
 * @req 3G, 7
 */
export async function myGrades(
  deps: GradesDeps,
  session: SessionView,
): Promise<MyClassGrades[] | null> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.studentId) return null;
  if (!can(viewer.actor, "grade.view", { ownerUserId: viewer.userId }).allowed) return null;
  const rows = await repo.gradesOfStudent(deps.db, viewer.studentId);
  const names = await classNamesById(
    deps.db,
    rows.map((r) => r.assessment.classId),
  );
  const byClass = new Map<string, MyGrade[]>();
  for (const row of rows) {
    const list = byClass.get(row.assessment.classId) ?? [];
    list.push({
      assessmentId: row.assessmentId,
      kind: row.assessment.kind,
      title: row.assessment.title,
      takenOn: row.assessment.takenOn,
      maxScore: row.assessment.maxScore,
      score: row.score,
      comment: row.comment,
      percent: row.score === null ? null : percentOf(row.score, row.assessment.maxScore),
    });
    byClass.set(row.assessment.classId, list);
  }
  return [...byClass.entries()].map(([classId, grades]) => ({
    classId,
    className: names.get(classId) ?? "—",
    grades,
    averagePercent: averagePercent(grades),
  }));
}

// ───────────── Lớp của GV / Teacher's classes ─────────────

/** [VI] Một lớp trong danh sách chấm điểm của GV. / [EN] One class on a teacher's grading list. */
export interface GradingClass {
  classId: string;
  name: string;
  courseName: string | null;
  status: ClassAccessFacts["status"];
  assessments: number;
  latest: Date | null;
}

/**
 * [VI] Các lớp GV đang phụ trách kèm số bài đánh giá và ngày bài gần nhất, cho trang "Điểm" của GV. Không phải GV thì
 *      mảng rỗng.
 * [EN] The classes a teacher currently teaches with their test count and latest test day, for the teacher's "Grades"
 *      page. Empty for non-teachers.
 * @req 3G, 7
 */
export async function teacherGradingClasses(
  deps: GradesDeps,
  session: SessionView,
): Promise<GradingClass[]> {
  const viewer = await viewerOf(deps, session);
  if (!viewer.teacherId) return [];
  const classIds = await classIdsOfTeacher(deps.db, viewer.teacherId);
  if (!can(viewer.actor, "grade.view", { teachesClass: true }).allowed) return [];
  const [facts, stats] = await Promise.all([
    classAccessFacts(deps.db, classIds),
    repo.assessmentStats(deps.db, classIds),
  ]);
  return [...facts.values()]
    .filter((f) => f.status !== "CANCELLED")
    .map((f) => ({
      classId: f.id,
      name: f.name,
      courseName: f.courseName,
      status: f.status,
      assessments: stats.get(f.id)?.count ?? 0,
      latest: stats.get(f.id)?.latest ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
}
