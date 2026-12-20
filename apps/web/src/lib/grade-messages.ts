/**
 * [VI] Chữ và màu của điểm số (3G, G6-01): đường dẫn trang Điểm và bảng điểm lớp, tên 4 loại bài, viết điểm kiểu Việt
 *      ("8,5/10"), phần trăm, mức (Tốt / Đạt / Cần cố gắng) kèm màu, lời báo khi tạo bài, lưu điểm, xóa bài không được
 *      và lời báo khi xong. Thuần, không đụng máy chủ, có test riêng.
 * [EN] Grade copy and colours (3G, G6-01): links to the Grades page and class gradebooks, the 4 kind labels, Vietnamese
 *      score formatting ("8,5/10"), percentages, bands (Good / Pass / Needs work) with tones, failure notices for
 *      creating tests, saving scores and deleting tests, and success notices. Pure, no server access, tested.
 * @req 3G
 */
import type { AssessmentKindId, ScoreBand, ScoreIssue } from "@ttt/domain/grades/client";
import type { Tone } from "@ttt/ui";
import type { Notice } from "./auth-messages";

/** [VI] Trang Điểm. / [EN] The Grades page. */
export const GRADES_PAGE = "/diem";

/**
 * [VI] Đường dẫn bảng điểm một lớp, kèm bài đang nhập điểm nếu có. / [EN] Link to a class gradebook, optionally with
 *      the test being scored.
 * @req 3G
 */
export function gradebookHref(classId: string, assessmentId?: string): string {
  const base = `${GRADES_PAGE}/${classId}`;
  return assessmentId ? `${base}?bai=${assessmentId}` : base;
}

/** [VI] Tên 4 loại bài. / [EN] The 4 kind labels. */
export const KIND_LABEL: Readonly<Record<AssessmentKindId, string>> = {
  QUIZ: "Kiểm tra nhanh",
  MIDTERM: "Giữa kỳ",
  FINAL: "Cuối kỳ",
  HSK_MOCK: "Thi thử HSK",
};

/** [VI] Màu nhãn từng loại bài. / [EN] Tone per kind. */
export const KIND_TONE: Readonly<Record<AssessmentKindId, Tone>> = {
  QUIZ: "neutral",
  MIDTERM: "info",
  FINAL: "brand",
  HSK_MOCK: "warning",
};

/** [VI] Nhãn và màu của 3 mức. / [EN] Labels and tones of the 3 bands. */
export const BAND_LOOK: Readonly<Record<ScoreBand, { label: string; tone: Tone }>> = {
  good: { label: "Tốt", tone: "success" },
  pass: { label: "Đạt", tone: "info" },
  low: { label: "Cần cố gắng", tone: "danger" },
};

/**
 * [VI] Viết điểm kiểu Việt: "8,5", "10", "245". / [EN] Vietnamese score formatting: "8,5", "10", "245".
 * @req 3G
 */
export function formatScore(value: number): string {
  return value.toLocaleString("vi-VN", { maximumFractionDigits: 2, useGrouping: false });
}

/**
 * [VI] "8,5/10", chưa có điểm thì "—". / [EN] "8,5/10", or "—" without a score.
 * @req 3G
 */
export function scoreLine(score: number | null, maxScore: number): string {
  return score === null ? "—" : `${formatScore(score)}/${formatScore(maxScore)}`;
}

/**
 * [VI] "85%", chưa có thì "Chưa có điểm". / [EN] "85%", or "No scores yet".
 * @req 3G
 */
export function percentText(percent: number | null): string {
  return percent === null ? "Chưa có điểm" : `${formatScore(percent)}%`;
}

/**
 * [VI] Lỗi một ô điểm, nói rõ thang điểm. / [EN] One score cell's error, naming the scale.
 * @req 3G
 */
export function scoreIssueText(issue: ScoreIssue, maxScore: number): string {
  return issue === "above_max" ? `Điểm tối đa là ${formatScore(maxScore)}.` : "Nhập số, ví dụ 8,5.";
}

/** [VI] Lý do thao tác điểm không được (phía giao diện). / [EN] Grade failure reasons (UI side). */
export type GradeFailureReason =
  "forbidden" | "not_found" | "closed" | "invalid" | "bad_entries" | "unavailable";

/**
 * [VI] Lời báo khi tạo bài, lưu điểm hoặc xóa bài không được. / [EN] Notice when creating, saving or deleting fails.
 * @req 3G
 */
export function noticeForGradeFailure(reason: GradeFailureReason): Notice {
  switch (reason) {
    case "forbidden":
      return {
        tone: "warning",
        title: "Bạn chỉ xem được bảng điểm này.",
        body: "Chỉ giáo viên đang dạy lớp và Chủ trung tâm nhập được điểm.",
      };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy lớp hoặc bài này.",
        body: "Có thể bài vừa bị xóa hoặc bạn không còn dạy lớp. Tải lại trang để xem mới nhất.",
      };
    case "closed":
      return {
        tone: "info",
        title: "Lớp chưa vào học nên chưa nhập điểm được.",
        body: "Điểm nhập được khi lớp đang học hoặc đã kết thúc.",
      };
    case "invalid":
      return { tone: "warning", title: "Kiểm tra lại các ô được đánh dấu." };
    case "bad_entries":
      return {
        tone: "warning",
        title: "Có ô điểm chưa đúng.",
        body: "Sửa các ô được đánh dấu đỏ rồi lưu lại. Điểm bạn đã gõ vẫn còn.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Điểm bạn đã gõ vẫn còn, thử lại sau ít phút.",
      };
  }
}

/** [VI] Lời báo sau khi xong (tham số `xong`). / [EN] Success notices (the `xong` parameter). */
export const GRADES_DONE: Readonly<Record<string, string>> = {
  "tao-bai": "Đã tạo bài. Nhập điểm cho từng học viên ngay bên dưới.",
  "luu-diem": "Đã lưu điểm. Học viên vừa có điểm sẽ nhận thông báo.",
  "xoa-bai": "Đã xóa bài và toàn bộ điểm của bài.",
};

/** [VI] Thông báo trong app gửi HV khi có điểm mới. / [EN] In-app notice sent to students with new scores. */
export const NEW_GRADE_NOTICE = {
  title: "Bạn có điểm mới",
  body: "Giáo viên vừa nhập điểm một bài kiểm tra. Mở để xem điểm và nhận xét.",
} as const;
