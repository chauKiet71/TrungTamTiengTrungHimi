/**
 * [VI] Truy cập DB của module payroll qua `ModuleDb<"payroll">`: PayrollRun (bảng lương đã chốt của một tháng) và
 *      PayrollLine (dòng lương đóng băng của từng GV). Chỉ file service gọi file này. Số tiền BigInt được đổi sang number
 *      ở đây (lương trung tâm nhỏ hơn nhiều giới hạn số nguyên an toàn).
 * [EN] DB access for the payroll module via `ModuleDb<"payroll">`: PayrollRun (a month's closed payroll) and
 *      PayrollLine (each teacher's frozen line). Only service files call it. BigInt amounts become numbers here (a
 *      centre's payroll stays far below the safe integer limit).
 * @req 3J
 * @see ADR-0002
 */
import type { ModuleDb } from "../kernel/runtime";

/** [VI] Kiểu DB của module. / [EN] The module's DB type. */
export type PayrollDb = ModuleDb<"payroll">;

/** [VI] Một dòng lương đã chốt. / [EN] One frozen payroll line. */
export interface FrozenLine {
  teacherId: string;
  sessions: number;
  minutes: number;
  unpriced: number;
  amountVnd: number;
}

/** [VI] Một bảng lương đã chốt. / [EN] One closed payroll. */
export interface ClosedRun {
  id: string;
  month: Date;
  totalVnd: number;
  closedAt: Date;
  closedById: string;
  lines: FrozenLine[];
}

const LINE_SELECT = {
  teacherId: true,
  sessions: true,
  minutes: true,
  unpriced: true,
  amountVnd: true,
} as const;

/**
 * [VI] Bảng lương đã chốt của một tháng (null nếu chưa chốt). / [EN] A month's closed payroll (null if open).
 * @req 3J
 */
export async function findRun(db: PayrollDb, month: Date): Promise<ClosedRun | null> {
  const row = await db.payrollRun.findUnique({
    where: { month },
    select: {
      id: true,
      month: true,
      totalVnd: true,
      closedAt: true,
      closedById: true,
      lines: { select: LINE_SELECT },
    },
  });
  if (!row) return null;
  return {
    ...row,
    totalVnd: Number(row.totalVnd),
    lines: row.lines.map((line) => ({ ...line, amountVnd: Number(line.amountVnd) })),
  };
}

/**
 * [VI] Các tháng đã chốt gần nhất (mới trước). / [EN] The latest closed months (newest first).
 * @req 3J
 */
export async function recentRuns(
  db: PayrollDb,
  limit: number,
): Promise<{ month: Date; totalVnd: number; closedAt: Date }[]> {
  const rows = await db.payrollRun.findMany({
    orderBy: { month: "desc" },
    take: limit,
    select: { month: true, totalVnd: true, closedAt: true },
  });
  return rows.map((row) => ({ ...row, totalVnd: Number(row.totalVnd) }));
}

/**
 * [VI] Các dòng lương đã chốt của một GV, tháng mới trước. / [EN] A teacher's frozen lines, newest month first.
 * @req 3J
 */
export async function linesOfTeacher(
  db: PayrollDb,
  teacherId: string,
  limit: number,
): Promise<(FrozenLine & { month: Date; closedAt: Date })[]> {
  const rows = await db.payrollLine.findMany({
    where: { teacherId },
    orderBy: { run: { month: "desc" } },
    take: limit,
    select: { ...LINE_SELECT, run: { select: { month: true, closedAt: true } } },
  });
  return rows.map(({ run, ...line }) => ({
    ...line,
    amountVnd: Number(line.amountVnd),
    month: run.month,
    closedAt: run.closedAt,
  }));
}

/**
 * [VI] Lưu bảng lương đã chốt kèm các dòng. / [EN] Stores a closed payroll with its lines.
 * @req 3J
 */
export async function insertRun(
  db: PayrollDb,
  input: { month: Date; totalVnd: number; closedById: string; at: Date; lines: FrozenLine[] },
): Promise<string> {
  const row = await db.payrollRun.create({
    data: {
      month: input.month,
      totalVnd: BigInt(input.totalVnd),
      closedById: input.closedById,
      closedAt: input.at,
      lines: {
        create: input.lines.map((line) => ({ ...line, amountVnd: BigInt(line.amountVnd) })),
      },
    },
    select: { id: true },
  });
  return row.id;
}

/**
 * [VI] Xóa bảng lương đã chốt của một tháng (mở lại), trả số bảng đã xóa. / [EN] Deletes a month's closed payroll
 *      (reopen); returns how many were deleted.
 * @req 3J
 */
export async function deleteRun(db: PayrollDb, month: Date): Promise<number> {
  return (await db.payrollRun.deleteMany({ where: { month } })).count;
}
