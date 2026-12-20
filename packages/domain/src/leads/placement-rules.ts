/**
 * [VI] Luật thuần cho test xếp lớp (mục Q, G2B-03): 4 kỹ năng (Nghe, Nói, Đọc, Viết) chấm 0–100, bỏ trống kỹ năng
 *      không test nhưng phải có ít nhất một điểm; trình độ gợi ý theo điểm trung bình (bảng mốc bên dưới), lead cần học
 *      giao tiếp thì gợi ý "Giao tiếp"; người test có thể chốt trình độ khác. Ghi kết quả thì lead chưa test chuyển sang
 *      "Đã test/học thử". Chạy được trên trình duyệt để form gợi ý ngay khi nhập điểm.
 * [EN] Pure rules for placement tests (section Q, G2B-03): 4 skills (listening, speaking, reading, writing) scored
 *      0–100; untested skills stay empty but at least one score is needed; the suggested level follows the average (the
 *      band table below), a lead who wants conversation gets "Conversation"; the tester may settle on another level.
 *      Recording a result moves an untested lead to "tested/tried". Browser-safe so the form suggests as you type.
 * @req Q
 */
import type { LeadNeedId, LeadStatusId } from "./rules";

/** [VI] Các kỹ năng được chấm. / [EN] The scored skills. */
export const PLACEMENT_SKILLS = ["listening", "speaking", "reading", "writing"] as const;
export type PlacementSkillId = (typeof PLACEMENT_SKILLS)[number];

/** [VI] Nhãn kỹ năng. / [EN] Skill labels. */
export const PLACEMENT_SKILL_LABEL: Readonly<Record<PlacementSkillId, string>> = {
  listening: "Nghe",
  speaking: "Nói",
  reading: "Đọc",
  writing: "Viết",
};

/** [VI] Các trình độ (khớp trình độ của khóa học). / [EN] Levels (matching course levels). */
export const PLACEMENT_LEVELS = [
  "HSK1",
  "HSK2",
  "HSK3",
  "HSK4",
  "HSK5",
  "HSK6",
  "CONVERSATION",
] as const;
export type PlacementLevelId = (typeof PLACEMENT_LEVELS)[number];

/** [VI] Nhãn trình độ. / [EN] Level labels. */
export const PLACEMENT_LEVEL_LABEL: Readonly<Record<PlacementLevelId, string>> = {
  HSK1: "HSK 1",
  HSK2: "HSK 2",
  HSK3: "HSK 3",
  HSK4: "HSK 4",
  HSK5: "HSK 5",
  HSK6: "HSK 6",
  CONVERSATION: "Giao tiếp",
};

/**
 * [VI] Mốc điểm trung bình → trình độ HSK (điểm ≥ mốc thì đạt bậc đó). / [EN] Average-score bands → HSK level.
 */
export const LEVEL_BANDS: readonly { min: number; level: PlacementLevelId }[] = [
  { min: 80, level: "HSK6" },
  { min: 65, level: "HSK5" },
  { min: 50, level: "HSK4" },
  { min: 35, level: "HSK3" },
  { min: 20, level: "HSK2" },
  { min: 0, level: "HSK1" },
];

/** [VI] Giới hạn. / [EN] Limits. */
export const PLACEMENT_LIMITS = { scoreMax: 100, noteMax: 500, history: 10 } as const;

/** [VI] Điểm từng kỹ năng (null = không test). / [EN] Per-skill scores (null = not tested). */
export type PlacementScores = Record<PlacementSkillId, number | null>;

/**
 * [VI] Điểm trung bình các kỹ năng có chấm, làm tròn; không có điểm nào thì null.
 * [EN] The rounded average of the scored skills; null when none is scored.
 * @req Q
 */
export function averageScore(scores: PlacementScores): number | null {
  const values = PLACEMENT_SKILLS.map((skill) => scores[skill]).filter(
    (value): value is number => value !== null,
  );
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/**
 * [VI] Trình độ gợi ý: lead học để giao tiếp thì "Giao tiếp", còn lại theo mốc điểm trung bình; chưa có điểm thì null.
 * [EN] The suggested level: "Conversation" for conversation learners, otherwise by average band; null without scores.
 * @req Q
 */
export function suggestLevel(
  scores: PlacementScores,
  need: LeadNeedId | null,
): PlacementLevelId | null {
  const average = averageScore(scores);
  if (average === null) return null;
  if (need === "COMMUNICATION") return "CONVERSATION";
  return LEVEL_BANDS.find((band) => average >= band.min)?.level ?? "HSK1";
}

/** [VI] Ô form ghi kết quả (chuỗi thô). / [EN] Result form fields (raw strings). */
export interface PlacementInput {
  listening: string;
  speaking: string;
  reading: string;
  writing: string;
  level: string;
  note: string;
}

/** [VI] Lỗi một ô. / [EN] One field issue. */
export type PlacementFieldIssue = "invalid" | "range" | "required" | "no_score" | "too_long";

/** [VI] Kết quả kiểm form. / [EN] Validation result. */
export type PlacementParse =
  | { ok: true; value: { scores: PlacementScores; level: PlacementLevelId; note: string | null } }
  | { ok: false; errors: Partial<Record<keyof PlacementInput, PlacementFieldIssue>> };

/**
 * [VI] Kiểm form ghi kết quả test: điểm là số nguyên 0–100 hoặc bỏ trống, cần ít nhất một điểm (lỗi gắn vào ô "Nghe"),
 *      phải chọn trình độ, ghi chú ≤ 500 ký tự.
 * [EN] Validates the result form: scores are whole numbers 0–100 or empty, at least one is needed (the issue sits on
 *      "listening"), a level is required, notes ≤ 500 chars.
 * @req Q
 */
export function parsePlacementInput(input: PlacementInput): PlacementParse {
  const errors: Partial<Record<keyof PlacementInput, PlacementFieldIssue>> = {};
  const scores = {
    listening: null,
    speaking: null,
    reading: null,
    writing: null,
  } as PlacementScores;
  for (const skill of PLACEMENT_SKILLS) {
    const text = input[skill].trim();
    if (!text) continue;
    if (!/^\d{1,3}$/.test(text)) {
      errors[skill] = "invalid";
      continue;
    }
    const value = Number(text);
    if (value > PLACEMENT_LIMITS.scoreMax) errors[skill] = "range";
    else scores[skill] = value;
  }
  const anyScore = PLACEMENT_SKILLS.some((skill) => input[skill].trim() !== "");
  if (!anyScore) errors.listening = "no_score";

  const level = input.level.trim();
  if (!level) errors.level = "required";
  else if (!(PLACEMENT_LEVELS as readonly string[]).includes(level)) errors.level = "invalid";

  const note = input.note.trim();
  if (note.length > PLACEMENT_LIMITS.noteMax) errors.note = "too_long";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { scores, level: level as PlacementLevelId, note: note || null } };
}

/**
 * [VI] Trạng thái lead sau khi ghi kết quả test: "Mới", "Đã liên hệ", "Hẹn test/học thử" → "Đã test/học thử"; bước
 *      khác giữ nguyên (null).
 * [EN] The lead status after a recorded test: "new", "contacted", "scheduled" → "tested/tried"; other steps stay (null).
 * @req Q
 */
export function statusAfterTest(status: LeadStatusId): LeadStatusId | null {
  return status === "NEW" || status === "CONTACTED" || status === "SCHEDULED" ? "TRIED" : null;
}
