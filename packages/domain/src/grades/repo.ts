/**
 * [VI] Truy cập DB của module grades qua `ModuleDb<"grades">`: bảng Assessment (bài đánh giá của lớp) và Grade (điểm,
 *      nhận xét từng HV). Chỉ file service gọi file này. Điểm kiểu Decimal được đổi sang number ở đây để phần còn lại
 *      không phải biết Prisma.
 * [EN] DB access for the grades module via `ModuleDb<"grades">`: Assessment (a class's tests) and Grade (each student's
 *      score and comment). Only service files call it. Decimal scores become numbers here so the rest never sees Prisma.
 * @req 3G
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";
import type { AssessmentKindId, GradeEntry } from "./rules";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type GradesDb = ModuleDb<"grades">;

const ASSESSMENT_SELECT = {
  id: true,
  classId: true,
  kind: true,
  title: true,
  takenOn: true,
  maxScore: true,
  createdById: true,
  createdAt: true,
} as const;

/** [VI] Một bài đánh giá. / [EN] One assessment. */
export interface AssessmentRow {
  id: string;
  classId: string;
  kind: AssessmentKindId;
  title: string;
  takenOn: Date;
  maxScore: number;
  createdById: string;
  createdAt: Date;
}

/** [VI] Một điểm. / [EN] One grade. */
export interface GradeRow {
  assessmentId: string;
  studentId: string;
  score: number | null;
  comment: string | null;
  recordedAt: Date;
}

type RawAssessment = Omit<AssessmentRow, "maxScore"> & { maxScore: { toString(): string } };
type RawGrade = Omit<GradeRow, "score"> & { score: { toString(): string } | null };

const toAssessment = (row: RawAssessment): AssessmentRow => ({
  ...row,
  maxScore: Number(row.maxScore.toString()),
});
const toGrade = (row: RawGrade): GradeRow => ({
  ...row,
  score: row.score === null ? null : Number(row.score.toString()),
});

/**
 * [VI] Tạo bài đánh giá, trả mã. / [EN] Creates an assessment and returns its id.
 * @req 3G
 */
export async function insertAssessment(
  db: GradesDb,
  data: {
    classId: string;
    kind: AssessmentKindId;
    title: string;
    takenOn: Date;
    maxScore: number;
    createdById: string;
  },
): Promise<string> {
  const row = await db.assessment.create({ data, select: { id: true } });
  return row.id;
}

/**
 * [VI] Một bài đánh giá theo mã. / [EN] One assessment by id.
 * @req 3G
 */
export async function findAssessment(db: GradesDb, id: string): Promise<AssessmentRow | null> {
  const row = await db.assessment.findUnique({ where: { id }, select: ASSESSMENT_SELECT });
  return row ? toAssessment(row) : null;
}

/**
 * [VI] Các bài đánh giá của lớp, cũ trước. / [EN] A class's assessments, oldest first.
 * @req 3G
 */
export async function assessmentsOfClass(db: GradesDb, classId: string): Promise<AssessmentRow[]> {
  const rows = await db.assessment.findMany({
    where: { classId },
    orderBy: [{ takenOn: "asc" }, { createdAt: "asc" }],
    select: ASSESSMENT_SELECT,
  });
  return rows.map(toAssessment);
}

/**
 * [VI] Số bài và ngày bài gần nhất của nhiều lớp. / [EN] Assessment count and latest day for several classes.
 * @req 3G
 */
export async function assessmentStats(
  db: GradesDb,
  classIds: readonly string[],
): Promise<Map<string, { count: number; latest: Date | null }>> {
  if (classIds.length === 0) return new Map();
  const rows = await db.assessment.groupBy({
    by: ["classId"],
    where: { classId: { in: [...classIds] } },
    _count: { _all: true },
    _max: { takenOn: true },
  });
  return new Map(
    rows.map((row) => [row.classId, { count: row._count._all, latest: row._max.takenOn }]),
  );
}

/**
 * [VI] Điểm của nhiều bài. / [EN] Grades of several assessments.
 * @req 3G
 */
export async function gradesOfAssessments(
  db: GradesDb,
  assessmentIds: readonly string[],
): Promise<GradeRow[]> {
  if (assessmentIds.length === 0) return [];
  const rows = await db.grade.findMany({
    where: { assessmentId: { in: [...assessmentIds] } },
    select: { assessmentId: true, studentId: true, score: true, comment: true, recordedAt: true },
  });
  return rows.map(toGrade);
}

/**
 * [VI] Mọi điểm của một HV kèm bài đánh giá, bài mới trước. / [EN] All of a student's grades with their assessment,
 *      newest test first.
 * @req 3G
 */
export async function gradesOfStudent(
  db: GradesDb,
  studentId: string,
): Promise<(GradeRow & { assessment: AssessmentRow })[]> {
  const rows = await db.grade.findMany({
    where: { studentId },
    orderBy: [{ assessment: { takenOn: "desc" } }, { recordedAt: "desc" }],
    select: {
      assessmentId: true,
      studentId: true,
      score: true,
      comment: true,
      recordedAt: true,
      assessment: { select: ASSESSMENT_SELECT },
    },
  });
  return rows.map((row) => ({ ...toGrade(row), assessment: toAssessment(row.assessment) }));
}

/**
 * [VI] Ghi điểm một bài: dòng trống cả điểm lẫn nhận xét thì xóa điểm cũ, còn lại ghi đè. Trả số dòng ghi và số dòng
 *      xóa.
 * [EN] Writes one assessment's grades: rows with neither score nor comment delete the old grade, others upsert.
 *      Returns how many rows were written and cleared.
 * @req 3G
 */
export async function writeGrades(
  db: GradesDb,
  input: { assessmentId: string; entries: readonly GradeEntry[]; byId: string; at: Date },
): Promise<{ saved: number; cleared: number }> {
  const empty = input.entries.filter((e) => e.score === null && e.comment === null);
  const filled = input.entries.filter((e) => e.score !== null || e.comment !== null);
  const cleared =
    empty.length === 0
      ? 0
      : (
          await db.grade.deleteMany({
            where: {
              assessmentId: input.assessmentId,
              studentId: { in: empty.map((e) => e.studentId) },
            },
          })
        ).count;
  for (const entry of filled) {
    const data = {
      score: entry.score,
      comment: entry.comment,
      recordedById: input.byId,
      recordedAt: input.at,
    };
    await db.grade.upsert({
      where: {
        assessmentId_studentId: { assessmentId: input.assessmentId, studentId: entry.studentId },
      },
      create: { assessmentId: input.assessmentId, studentId: entry.studentId, ...data },
      update: data,
      select: { id: true },
    });
  }
  return { saved: filled.length, cleared };
}

/**
 * [VI] Xóa một bài đánh giá (điểm của bài xóa theo). Trả số bài đã xóa (0 hoặc 1).
 * [EN] Deletes one assessment (its grades cascade). Returns how many were deleted (0 or 1).
 * @req 3G
 */
export async function deleteAssessment(db: GradesDb, id: string): Promise<number> {
  return (await db.assessment.deleteMany({ where: { id } })).count;
}
