/**
 * [VI] Chữ và màu của điểm danh (3F, G2-06): nhãn 4 trạng thái (kèm màu khi được chọn), đường dẫn trang điểm danh và
 *      trang xác nhận, "trễ 3 giờ", màu tỷ lệ chuyên cần, lời báo khi lưu/xác nhận không được và lời báo khi xong.
 *      Thuần, không đụng máy chủ, có test riêng.
 * [EN] Attendance copy and colours (3F, G2-06): the 4 mark labels (with their selected colour), links to the attendance
 *      and confirmation pages, "3 hours late", attendance-rate tones, failure notices and success notices. Pure, no
 *      server access, tested on its own.
 * @req 3F
 */
import type { AttendanceStatusId, Tally } from "@ttt/domain/attendance/client";
import type { Tone } from "@ttt/ui";
import type { Notice } from "./auth-messages";

/** [VI] Trang xác nhận buổi dạy. / [EN] The session confirmation page. */
export const CONFIRM_PAGE = "/quan-tri/xac-nhan-buoi";

/**
 * [VI] Đường dẫn trang điểm danh của một buổi. / [EN] Link to a session's attendance page.
 * @req 3F
 */
export function attendanceHref(sessionId: string): string {
  return `/lich-hoc/${encodeURIComponent(sessionId)}/diem-danh`;
}

/** [VI] Tab của trang xác nhận. / [EN] Confirmation page tab. */
export type QueueTabId = "pending" | "confirmed";

/**
 * [VI] Đọc tab từ tham số `tab` (mặc định chờ xác nhận). / [EN] Reads the tab from the `tab` param (pending by default).
 * @req 3F
 */
export function queueTabOf(value: string | undefined): QueueTabId {
  return value === "da-xac-nhan" ? "confirmed" : "pending";
}

/**
 * [VI] Đường dẫn một tab của trang xác nhận. / [EN] Link to one tab of the confirmation page.
 * @req 3F
 */
export function queueHref(tab: QueueTabId): string {
  return tab === "confirmed" ? `${CONFIRM_PAGE}?tab=da-xac-nhan` : CONFIRM_PAGE;
}

/** [VI] Cách hiện một trạng thái điểm danh. / [EN] How one mark looks. */
export interface MarkLook {
  label: string;
  /** [VI] Nhãn ngắn trên nút chọn (điện thoại). / [EN] Short label on the picker (phones). */
  short: string;
  /** [VI] Màu nút khi được chọn (đạt tương phản cả sáng lẫn tối). / [EN] Selected colour (contrast in light and dark). */
  on: string;
  tone: Tone;
}

/** [VI] 4 trạng thái điểm danh. / [EN] The 4 marks. */
export const MARK_LOOK: Readonly<Record<AttendanceStatusId, MarkLook>> = {
  PRESENT: { label: "Có mặt", short: "Có mặt", on: "bg-success text-surface", tone: "success" },
  LATE: { label: "Đi muộn", short: "Muộn", on: "bg-warning text-surface", tone: "warning" },
  EXCUSED: {
    label: "Vắng có phép",
    short: "Có phép",
    on: "bg-primary text-primary-fg",
    tone: "info",
  },
  ABSENT: { label: "Vắng không phép", short: "Vắng", on: "bg-danger text-surface", tone: "danger" },
};

/**
 * [VI] "trễ 3 giờ", "trễ 2 giờ 30 phút", "trễ 2 ngày" cho điểm danh muộn. / [EN] Late-attendance wording.
 * @req 3F
 */
export function lateLabel(minutes: number): string {
  if (minutes >= 24 * 60) return `trễ ${String(Math.floor(minutes / (24 * 60)))} ngày`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `trễ ${String(hours)} giờ` : `trễ ${String(hours)} giờ ${String(rest)} phút`;
}

/**
 * [VI] Màu của tỷ lệ chuyên cần: từ 90% xanh, từ 75% cam, dưới nữa đỏ, chưa có thì xám.
 * [EN] Attendance-rate tone: 90%+ green, 75%+ orange, lower red, none grey.
 * @req 3F
 */
export function rateTone(rate: number | null): Tone {
  if (rate === null) return "neutral";
  if (rate >= 90) return "success";
  if (rate >= 75) return "warning";
  return "danger";
}

/**
 * [VI] "92%" hoặc "Chưa có buổi". / [EN] "92%" or "No sessions yet".
 * @req 3F
 */
export function rateText(rate: number | null): string {
  return rate === null ? "Chưa có buổi" : `${String(rate)}%`;
}

/**
 * [VI] "12/15 có mặt" (có mặt gồm cả đi muộn). / [EN] "12/15 present" (late counts as present).
 * @req 3F
 */
export function presentLine(counts: Tally, size: number): string {
  return `${String(counts.present + counts.late)}/${String(size)} có mặt`;
}

/**
 * [VI] Chi tiết vắng: "1 muộn · 2 vắng có phép · 1 vắng" (bỏ mục bằng 0). / [EN] Absence breakdown (zeros skipped).
 * @req 3F
 */
export function breakdownLine(counts: Tally): string {
  const parts = [
    counts.late > 0 ? `${String(counts.late)} muộn` : null,
    counts.excused > 0 ? `${String(counts.excused)} vắng có phép` : null,
    counts.absent > 0 ? `${String(counts.absent)} vắng` : null,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? "Đủ cả lớp" : parts.join(" · ");
}

/** [VI] Lý do thao tác điểm danh không được (phía giao diện). / [EN] Attendance failure reasons (UI side). */
export type AttendanceFailureReason =
  | "forbidden"
  | "not_found"
  | "conflict"
  | "cancelled"
  | "not_started"
  | "confirmed"
  | "not_ended"
  | "not_taken"
  | "invalid"
  | "empty"
  | "unavailable";

/**
 * [VI] Lời báo khi lưu, xác nhận hoặc bỏ xác nhận không được. / [EN] Notice when saving, confirming or unconfirming fails.
 * @req 3F
 */
export function noticeForAttendanceFailure(reason: AttendanceFailureReason): Notice {
  switch (reason) {
    case "not_started":
      return {
        tone: "info",
        title: "Buổi học chưa bắt đầu.",
        body: "Điểm danh mở từ giờ vào lớp.",
      };
    case "cancelled":
      return { tone: "warning", title: "Buổi này đã nghỉ.", body: "Buổi nghỉ không điểm danh." };
    case "confirmed":
      return {
        tone: "info",
        title: "Giáo vụ đã xác nhận buổi này.",
        body: "Muốn sửa điểm danh, nhờ Giáo vụ bỏ xác nhận.",
      };
    case "not_ended":
      return { tone: "info", title: "Buổi học chưa kết thúc.", body: "Xác nhận sau giờ tan lớp." };
    case "not_taken":
      return {
        tone: "warning",
        title: "GV chưa điểm danh buổi này.",
        body: "Chỉ xác nhận được buổi đã điểm danh.",
      };
    case "invalid":
      return {
        tone: "warning",
        title: "Danh sách lớp vừa thay đổi.",
        body: "Tải lại trang để thấy đủ học viên rồi điểm danh lại.",
      };
    case "empty":
      return {
        tone: "info",
        title: "Chưa chọn buổi nào.",
        body: "Đánh dấu các buổi cần xác nhận.",
      };
    case "conflict":
      return {
        tone: "warning",
        title: "Buổi vừa được người khác thay đổi.",
        body: "Tải lại trang để xem thông tin mới rồi thử lại.",
      };
    case "forbidden":
      return {
        tone: "danger",
        title: "Bạn không làm được việc này.",
        body: "GV dạy buổi điểm danh; Chủ trung tâm và Giáo vụ xác nhận buổi dạy.",
      };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy buổi học.",
        body: "Tải lại trang rồi thử lại.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Điểm danh bạn chọn vẫn còn, thử lại sau ít phút.",
      };
  }
}

/** [VI] Lời báo sau khi xong trên trang điểm danh (tham số `xong`). / [EN] Success notices on the attendance page. */
export const ATTENDANCE_DONE: Readonly<Record<string, string>> = {
  "diem-danh": "Đã lưu điểm danh.",
  "xac-nhan": "Đã xác nhận buổi dạy. Buổi này sẽ được tính vào lương GV.",
  "bo-xac-nhan": "Đã bỏ xác nhận. GV sửa được điểm danh, buổi chưa tính vào lương.",
};

/**
 * [VI] Lời báo sau khi xác nhận nhiều buổi: "Đã xác nhận 3 buổi." kèm số buổi bị bỏ qua nếu có.
 * [EN] Notice after a bulk confirmation: "Confirmed 3 sessions." plus how many were skipped.
 * @req 3F
 */
export function confirmedText(confirmed: number, skipped: number): string {
  const done = `Đã xác nhận ${String(confirmed)} buổi.`;
  return skipped > 0
    ? `${done} ${String(skipped)} buổi chưa đủ điều kiện (chưa điểm danh hoặc đã có người xác nhận) nên được bỏ qua.`
    : done;
}

/**
 * [VI] Đọc số nguyên không âm từ tham số (sai thì 0). / [EN] Reads a non-negative integer param (0 when invalid).
 * @req 3F
 */
export function countParam(value: string | undefined): number {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 1000 ? number : 0;
}
