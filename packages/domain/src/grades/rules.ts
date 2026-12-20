/**
 * [VI] Luật thuần của điểm số (3G, G6-01): 4 loại bài đánh giá (giữa kỳ, cuối kỳ, thi thử HSK, kiểm tra nhanh), thang
 *      điểm mặc định, kiểm tên bài, ngày, thang điểm, đọc điểm gõ tay (chấp nhận "8,5" lẫn "8.5"), kiểm danh sách điểm
 *      gửi lên (chỉ HV của lớp, không trùng), quy ra phần trăm, điểm trung bình và mức (tốt / đạt / cần cố gắng). Không
 *      đụng DB, chạy được cả trên trình duyệt để ô điểm báo lỗi ngay khi gõ.
 * [EN] Pure grade rules (3G, G6-01): the 4 assessment kinds (midterm, final, HSK mock test, quiz), default scales,
 *      checks for title, date and scale, parsing typed scores ("8,5" and "8.5" both work), checking submitted entries
 *      (class students only, no duplicates), percentages, averages and bands (good / pass / needs work). No DB; runs in
 *      the browser too so score cells flag errors as the teacher types.
 * @req 3G
 */

/** [VI] 4 loại bài đánh giá, theo thứ tự hiện trên màn hình. / [EN] The 4 assessment kinds, in on-screen order. */
export const ASSESSMENT_KINDS = ["QUIZ", "MIDTERM", "FINAL", "HSK_MOCK"] as const;

/** [VI] Một loại bài đánh giá. / [EN] One assessment kind. */
export type AssessmentKindId = (typeof ASSESSMENT_KINDS)[number];

/**
 * [VI] Thang điểm mặc định từng loại: bài trên lớp chấm thang 10, thi thử HSK 3–6 chấm thang 300 (HSK 1–2 là 200,
 *      GV sửa khi tạo bài).
 * [EN] Default scale per kind: class tests use 10, HSK 3–6 mock tests use 300 (HSK 1–2 use 200; teachers adjust it).
 */
export const DEFAULT_MAX_SCORE: Record<AssessmentKindId, number> = {
  QUIZ: 10,
  MIDTERM: 10,
  FINAL: 10,
  HSK_MOCK: 300,
};

/** [VI] Các mốc giới hạn của điểm số. / [EN] Grade limits. */
export const GRADE_LIMITS = {
  /** [VI] Tên bài dài nhất. / [EN] Longest assessment title. */
  titleMax: 120,
  /** [VI] Nhận xét dài nhất. / [EN] Longest comment. */
  commentMax: 500,
  /** [VI] Thang điểm lớn nhất. / [EN] Largest scale. */
  maxScoreCap: 1000,
  /** [VI] Bài đánh giá không được ghi ngày quá bấy nhiêu ngày sau hôm nay. / [EN] Days ahead a test date may be. */
  futureDays: 30,
  /** [VI] Một lần lưu tối đa bấy nhiêu HV. / [EN] Most students saved at once. */
  maxEntries: 200,
} as const;

/** [VI] Ngưỡng phần trăm của các mức. / [EN] Percentage thresholds of the bands. */
const BAND_GOOD = 80;
const BAND_PASS = 50;

/**
 * [VI] Giá trị có phải loại bài đánh giá không. / [EN] Whether a value is an assessment kind.
 * @req 3G
 */
export function isAssessmentKind(value: unknown): value is AssessmentKindId {
  return typeof value === "string" && (ASSESSMENT_KINDS as readonly string[]).includes(value);
}

/**
 * [VI] Đọc một số gõ tay (dấu phẩy hoặc chấm thập phân, tối đa 2 chữ số lẻ). Không phải số thì null.
 * [EN] Reads a typed number (comma or dot decimal, at most 2 decimals). Null when it is not a number.
 * @req 3G
 */
export function readNumber(raw: string): number | null {
  const text = raw.trim().replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** [VI] Lỗi của một ô điểm. / [EN] Why one score cell is wrong. */
export type ScoreIssue = "not_number" | "above_max";

/** [VI] Kết quả đọc một ô điểm. / [EN] Outcome of reading one score cell. */
export type ScoreResult = { ok: true; score: number | null } | { ok: false; issue: ScoreIssue };

/**
 * [VI] Đọc một ô điểm theo thang của bài: để trống là "chưa có điểm" (null); điểm phải từ 0 tới thang điểm.
 * [EN] Reads one score cell against the scale: blank means "no score yet" (null); scores run from 0 to the scale.
 * @req 3G
 */
export function parseScore(raw: string, maxScore: number): ScoreResult {
  if (raw.trim() === "") return { ok: true, score: null };
  const value = readNumber(raw);
  if (value === null) return { ok: false, issue: "not_number" };
  if (value > maxScore) return { ok: false, issue: "above_max" };
  return { ok: true, score: value };
}

/** [VI] Thông tin bài đánh giá đã kiểm. / [EN] A checked assessment. */
export interface AssessmentInput {
  kind: AssessmentKindId;
  title: string;
  /** [VI] Ngày làm bài (nửa đêm UTC của ngày lịch). / [EN] Test day (UTC midnight of the calendar day). */
  takenOn: Date;
  maxScore: number;
}

/** [VI] Ô bị lỗi khi tạo bài đánh giá. / [EN] Fields that failed when creating an assessment. */
export type AssessmentErrors = Partial<Record<"kind" | "title" | "takenOn" | "maxScore", string>>;

/**
 * [VI] Kiểm thông tin bài đánh giá gõ từ form: loại hợp lệ, tên 1–120 ký tự, ngày dạng YYYY-MM-DD không quá 30 ngày
 *      sau hôm nay, thang điểm lớn hơn 0 và không quá 1000. Trả lỗi tiếng Việt theo từng ô.
 * [EN] Checks the assessment typed in the form: a valid kind, a 1–120 character title, a YYYY-MM-DD day at most 30
 *      days ahead, a scale above 0 and at most 1000. Returns Vietnamese errors per field.
 * @req 3G
 */
export function parseAssessment(
  input: { kind: unknown; title: unknown; takenOn: unknown; maxScore: unknown },
  today: Date,
): { ok: true; value: AssessmentInput } | { ok: false; errors: AssessmentErrors } {
  const errors: AssessmentErrors = {};
  const kind = isAssessmentKind(input.kind) ? input.kind : null;
  if (!kind) errors.kind = "Chọn loại bài.";
  const title = typeof input.title === "string" ? input.title.trim().replace(/\s+/g, " ") : "";
  if (title.length === 0) errors.title = "Nhập tên bài.";
  else if (title.length > GRADE_LIMITS.titleMax)
    errors.title = `Tên bài tối đa ${String(GRADE_LIMITS.titleMax)} ký tự.`;
  const day = typeof input.takenOn === "string" ? parseDay(input.takenOn) : null;
  if (!day) errors.takenOn = "Chọn ngày làm bài.";
  else if (day.getTime() > today.getTime() + GRADE_LIMITS.futureDays * 86_400_000)
    errors.takenOn = "Ngày làm bài quá xa.";
  const max = typeof input.maxScore === "string" ? readNumber(input.maxScore) : null;
  if (max === null || max <= 0) errors.maxScore = "Thang điểm phải là số lớn hơn 0.";
  else if (max > GRADE_LIMITS.maxScoreCap)
    errors.maxScore = `Thang điểm tối đa ${String(GRADE_LIMITS.maxScoreCap)}.`;
  if (!kind || !day || max === null || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { kind, title, takenOn: day, maxScore: max } };
}

/**
 * [VI] Đọc ngày dạng YYYY-MM-DD thành nửa đêm UTC; ngày không có thật thì null.
 * [EN] Reads a YYYY-MM-DD day as UTC midnight; null for impossible days.
 * @req 3G
 */
export function parseDay(raw: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date
    : null;
}

/** [VI] Một dòng điểm đã kiểm. / [EN] One checked grade entry. */
export interface GradeEntry {
  studentId: string;
  score: number | null;
  /** [VI] Nhận xét đã gọn khoảng trắng, rỗng là null. / [EN] Comment with tidy spaces; empty becomes null. */
  comment: string | null;
}

/** [VI] Lỗi của danh sách điểm gửi lên. / [EN] What is wrong with submitted entries. */
export type EntriesIssue =
  | { kind: "too_many" }
  | { kind: "unknown_student" }
  | { kind: "duplicate" }
  | { kind: "score"; studentId: string; issue: ScoreIssue }
  | { kind: "comment_too_long"; studentId: string };

/**
 * [VI] Kiểm danh sách điểm gửi lên: chỉ HV được phép (của lớp), mỗi HV một dòng, điểm hợp lệ theo thang, nhận xét
 *      không quá 500 ký tự. Không bắt đủ HV: GV có thể nhập dần.
 * [EN] Checks submitted entries: allowed (class) students only, one row each, valid scores for the scale, comments up
 *      to 500 characters. Not every student is required: teachers may fill scores in gradually.
 * @req 3G
 */
export function parseEntries(
  entries: readonly { studentId: string; score: string; comment: string }[],
  allowed: ReadonlySet<string>,
  maxScore: number,
): { ok: true; entries: GradeEntry[] } | { ok: false; issue: EntriesIssue } {
  if (entries.length > GRADE_LIMITS.maxEntries) return { ok: false, issue: { kind: "too_many" } };
  const seen = new Set<string>();
  const out: GradeEntry[] = [];
  for (const entry of entries) {
    if (!allowed.has(entry.studentId)) return { ok: false, issue: { kind: "unknown_student" } };
    if (seen.has(entry.studentId)) return { ok: false, issue: { kind: "duplicate" } };
    seen.add(entry.studentId);
    const score = parseScore(entry.score, maxScore);
    if (!score.ok)
      return {
        ok: false,
        issue: { kind: "score", studentId: entry.studentId, issue: score.issue },
      };
    const comment = entry.comment.trim().replace(/[ \t]+/g, " ");
    if (comment.length > GRADE_LIMITS.commentMax)
      return { ok: false, issue: { kind: "comment_too_long", studentId: entry.studentId } };
    out.push({ studentId: entry.studentId, score: score.score, comment: comment || null });
  }
  return { ok: true, entries: out };
}

/**
 * [VI] Điểm quy ra phần trăm thang điểm (làm tròn 1 chữ số lẻ). / [EN] A score as a percentage of the scale (1 decimal).
 * @req 3G
 */
export function percentOf(score: number, maxScore: number): number {
  if (maxScore <= 0) return 0;
  return Math.round((score / maxScore) * 1000) / 10;
}

/**
 * [VI] Trung bình phần trăm của các bài đã có điểm (mỗi bài quy về phần trăm trước để bài thang 10 và thang 300 cân
 *      nhau). Không có bài nào thì null.
 * [EN] Average percentage over scored tests (each test turned into a percentage first so 10-point and 300-point tests
 *      weigh the same). Null when nothing is scored.
 * @req 3G
 */
export function averagePercent(
  items: readonly { score: number | null; maxScore: number }[],
): number | null {
  const scored = items.filter((item): item is { score: number; maxScore: number } => {
    return item.score !== null;
  });
  if (scored.length === 0) return null;
  const sum = scored.reduce((total, item) => total + percentOf(item.score, item.maxScore), 0);
  return Math.round((sum / scored.length) * 10) / 10;
}

/** [VI] Mức của một kết quả. / [EN] A result's band. */
export type ScoreBand = "good" | "pass" | "low";

/**
 * [VI] Mức của một phần trăm: từ 80% là tốt, từ 50% là đạt, dưới 50% là cần cố gắng.
 * [EN] The band of a percentage: 80% and up is good, 50% and up passes, below 50% needs work.
 * @req 3G
 */
export function scoreBand(percent: number): ScoreBand {
  if (percent >= BAND_GOOD) return "good";
  if (percent >= BAND_PASS) return "pass";
  return "low";
}
