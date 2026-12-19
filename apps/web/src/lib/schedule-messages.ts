/**
 * [VI] Chữ tiếng Việt cho thời khóa biểu (3E, G2-05): đường dẫn và tham số của trang lịch, giờ Việt Nam của một buổi,
 *      cách viết chỗ trùng GV/phòng, màu và nhãn của từng buổi (trùng, dạy bù, đã dời, đã nghỉ), lời báo lỗi từng ô của
 *      form báo nghỉ/dời buổi/dạy bù và lời báo khi thao tác không được. Hàm thuần, chạy được ở máy chủ và trình duyệt.
 * [EN] Vietnamese copy for the timetable (3E, G2-05): the timetable path and its parameters, a session's Vietnam time,
 *      how teacher/room clashes read, each session's tone and label (clash, make-up, moved, cancelled), field errors
 *      for the cancel/move/make-up forms and notices when an action fails. Pure functions for server and browser.
 * @req 3E, 10
 */
import type { Notice } from "./auth-messages";

/** [VI] Trang thời khóa biểu. / [EN] The timetable page. */
export const TIMETABLE_PAGE = "/lich-hoc";

/** [VI] Kiểu xem. / [EN] View kind. */
export type TimetableViewKey = "week" | "month";

type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

/**
 * [VI] Đọc tham số `xem`: "thang" là xem tháng, còn lại là xem tuần.
 * [EN] Reads the `xem` parameter: "thang" means month, anything else means week.
 * @req 3E
 */
export function viewOfParam(value: string | undefined): TimetableViewKey {
  return value === "thang" ? "month" : "week";
}

/** [VI] Tham số của trang lịch. / [EN] Timetable page parameters. */
export interface TimetableQuery {
  view: TimetableViewKey;
  day?: string;
  teacherId?: string;
  classId?: string;
  room?: string;
}

/**
 * [VI] Đường dẫn trang lịch: `?xem=tuan|thang&ngay=YYYY-MM-DD&gv=&lop=&phong=` (bỏ tham số rỗng).
 * [EN] The timetable link: `?xem=tuan|thang&ngay=YYYY-MM-DD&gv=&lop=&phong=` (empty parameters dropped).
 * @req 3E
 */
export function timetableHref(query: TimetableQuery): string {
  const params = new URLSearchParams();
  params.set("xem", query.view === "month" ? "thang" : "tuan");
  if (query.day) params.set("ngay", query.day);
  if (query.teacherId) params.set("gv", query.teacherId);
  if (query.classId) params.set("lop", query.classId);
  if (query.room) params.set("phong", query.room);
  return `${TIMETABLE_PAGE}?${params.toString()}`;
}

/**
 * [VI] Trang chi tiết một buổi. / [EN] One session's page.
 * @req 3E
 */
export function sessionHref(sessionId: string, done?: string): string {
  return `${TIMETABLE_PAGE}/${sessionId}${done ? `?xong=${done}` : ""}`;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const asDate = (at: Date | string) => (typeof at === "string" ? new Date(at) : at);

/**
 * [VI] Ngày "YYYY-MM-DD" theo giờ Việt Nam của một thời điểm. / [EN] The Vietnam-time "YYYY-MM-DD" of an instant.
 * @req 3E
 */
export function vnDay(at: Date | string): string {
  return new Date(asDate(at).getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * [VI] Giờ "18:30" theo giờ Việt Nam của một thời điểm. / [EN] The Vietnam-time "18:30" of an instant.
 * @req 3E
 */
export function vnClock(at: Date | string): string {
  return new Date(asDate(at).getTime() + VN_OFFSET_MS).toISOString().slice(11, 16);
}

/**
 * [VI] Khoảng giờ "18:30–20:00". / [EN] A time range "18:30–20:00".
 * @req 3E
 */
export function timeRange(start: Date | string, end: Date | string): string {
  return `${vnClock(start)}–${vnClock(end)}`;
}

const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
const WEEKDAY_LONG = [
  "Chủ nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
] as const;

/**
 * [VI] Ngày ngắn kèm thứ: "T2 01/03". / [EN] Short day with weekday: "T2 01/03".
 * @req 3E
 */
export function shortWhen(at: Date | string): string {
  const day = vnDay(at);
  const weekday = WEEKDAY_SHORT[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? "";
  return `${weekday} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

/**
 * [VI] Ngày đầy đủ: "Thứ Hai, 01/03/2027". / [EN] Full day: "Thứ Hai, 01/03/2027".
 * @req 3E
 */
export function longWhen(at: Date | string): string {
  const day = vnDay(at);
  const weekday = WEEKDAY_LONG[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? "";
  return `${weekday}, ${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

/** [VI] Một chỗ trùng, đã đổi sang chuỗi để gửi về trình duyệt. / [EN] One clash, as strings for the browser. */
export interface ClashLine {
  kind: "teacher" | "room";
  startsAt: string;
  endsAt: string;
  otherClassName: string;
  otherStartsAt: string;
  otherEndsAt: string;
}

/**
 * [VI] Đổi danh sách chỗ trùng của domain sang chuỗi. / [EN] Turns domain clashes into strings.
 * @req 3E
 */
export function toClashLines(
  clashes: readonly {
    kind: "teacher" | "room";
    startsAt: Date;
    endsAt: Date;
    otherClassName: string;
    otherStartsAt: Date;
    otherEndsAt: Date;
  }[],
): ClashLine[] {
  return clashes.map((clash) => ({
    kind: clash.kind,
    startsAt: clash.startsAt.toISOString(),
    endsAt: clash.endsAt.toISOString(),
    otherClassName: clash.otherClassName,
    otherStartsAt: clash.otherStartsAt.toISOString(),
    otherEndsAt: clash.otherEndsAt.toISOString(),
  }));
}

/**
 * [VI] Một dòng trùng: "T2 01/03 · 18:30–20:00 trùng GV với lớp “HSK3 Tối” (19:00–20:30)".
 * [EN] One clash line: "T2 01/03 · 18:30–20:00 clashes on teacher with class “HSK3 Tối” (19:00–20:30)".
 * @req 3E
 */
export function describeClash(line: ClashLine): string {
  const what = line.kind === "teacher" ? "trùng GV" : "trùng phòng";
  return `${shortWhen(line.startsAt)} · ${timeRange(line.startsAt, line.endsAt)} ${what} với lớp “${line.otherClassName}” (${timeRange(line.otherStartsAt, line.otherEndsAt)})`;
}

/**
 * [VI] Tóm tắt: "Trùng GV 3 buổi, trùng phòng 2 buổi." / [EN] Summary: "Teacher clash 3 sessions, room clash 2."
 * @req 3E
 */
export function clashSummary(lines: readonly ClashLine[]): string {
  const teacher = new Set(lines.filter((l) => l.kind === "teacher").map((l) => l.startsAt)).size;
  const room = new Set(lines.filter((l) => l.kind === "room").map((l) => l.startsAt)).size;
  const parts = [
    teacher > 0 ? `trùng GV ${String(teacher)} buổi` : "",
    room > 0 ? `trùng phòng ${String(room)} buổi` : "",
  ].filter(Boolean);
  const text = parts.join(", ");
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : "";
}

/** [VI] Thông tin để tô một buổi. / [EN] What a session needs to be drawn. */
export interface EntryLike {
  status: "SCHEDULED" | "CANCELLED";
  kind: "REGULAR" | "MAKEUP";
  moved: boolean;
  clash: { teacher: boolean; room: boolean } | null;
  /** [VI] HV học bù ở lớp khác (G2-20). / [EN] The student makes up in another class (G2-20). */
  guest?: boolean;
}

/**
 * [VI] Màu và nhãn của một buổi: đã nghỉ (xám, gạch tên) > trùng lịch (đỏ) > HV học bù ở lớp khác (xanh lá) > dạy bù
 *      (cam) > đã dời (xanh) > thường.
 * [EN] A session's tone and label: cancelled (grey, struck) > clash (red) > student make-up in another class (green) >
 *      make-up (orange) > moved (blue) > normal.
 * @req 3E
 */
export function entryLook(entry: EntryLike): { tone: Tone; note?: string; struck: boolean } {
  if (entry.status === "CANCELLED") return { tone: "neutral", note: "Đã nghỉ", struck: true };
  if (entry.clash) {
    const note =
      entry.clash.teacher && entry.clash.room
        ? "Trùng GV và phòng"
        : entry.clash.teacher
          ? "Trùng GV"
          : "Trùng phòng";
    return { tone: "danger", note, struck: false };
  }
  if (entry.guest) return { tone: "success", note: "Học bù", struck: false };
  if (entry.kind === "MAKEUP") return { tone: "warning", note: "Buổi bù", struck: false };
  if (entry.moved) return { tone: "info", note: "Đã dời", struck: false };
  return { tone: "brand", struck: false };
}

/** [VI] Chú thích màu trên trang lịch. / [EN] The colour legend on the timetable. */
export const TIMETABLE_LEGEND: readonly { tone: Tone; label: string }[] = [
  { tone: "danger", label: "Trùng lịch" },
  { tone: "warning", label: "Buổi dạy bù" },
  { tone: "info", label: "Đã dời giờ" },
  { tone: "success", label: "Học bù ở lớp khác" },
  { tone: "neutral", label: "Đã báo nghỉ" },
];

const FIELD_NAME: Record<string, string> = {
  reason: "Lý do",
  date: "Ngày",
  start: "Giờ bắt đầu",
  duration: "Thời lượng",
  room: "Phòng",
};

/**
 * [VI] Lời báo lỗi một ô của form buổi học. / [EN] One field error of a session form.
 * @req 3E
 */
export function scheduleFieldError(key: string, issue: string): string {
  const name = FIELD_NAME[key] ?? "Ô này";
  if (issue === "required") return `Vui lòng nhập ${name.toLowerCase()}.`;
  if (issue === "too_short") return `${name} quá ngắn (ít nhất 3 ký tự).`;
  if (issue === "too_long") return `${name} quá dài.`;
  if (issue === "past") return key === "start" ? "Giờ này đã qua." : "Ngày này đã qua.";
  if (key === "duration") return "Thời lượng từ 15 tới 480 phút, không qua nửa đêm.";
  if (key === "date") return "Chọn ngày trong vòng 1 năm tới.";
  return `${name} chưa đúng.`;
}

/** [VI] Lỗi của các thao tác trên buổi học. / [EN] Failures of session actions. */
export type ScheduleFailure =
  | { reason: "invalid"; errors: Record<string, string> }
  | { reason: "clashes"; clashes: ClashLine[] }
  | {
      reason:
        | "forbidden"
        | "not_found"
        | "conflict"
        | "finished"
        | "not_cancelled"
        | "has_makeup"
        | "no_suggestion"
        | "unavailable";
    };

/**
 * [VI] Lời báo khi một thao tác trên buổi học không được. / [EN] Notice when a session action fails.
 * @req 3E
 */
export function noticeForScheduleFailure(failure: ScheduleFailure): Notice {
  switch (failure.reason) {
    case "invalid": {
      const count = Object.keys(failure.errors).length;
      return {
        tone: "warning",
        title: count === 1 ? "Còn 1 ô cần sửa." : `Còn ${String(count)} ô cần sửa.`,
      };
    }
    case "clashes":
      return {
        tone: "warning",
        title: "Giờ này trùng lịch.",
        body: `${clashSummary(failure.clashes)} Chọn giờ hoặc phòng khác, hoặc bấm “Vẫn lưu” nếu chấp nhận trùng.`,
      };
    case "finished":
      return {
        tone: "warning",
        title: "Buổi này đã diễn ra.",
        body: "Không báo nghỉ hoặc dời được nữa.",
      };
    case "not_cancelled":
      return { tone: "warning", title: "Chỉ xếp dạy bù cho buổi đã báo nghỉ." };
    case "has_makeup":
      return { tone: "info", title: "Buổi này đã có buổi dạy bù.", body: "Tải lại trang để xem." };
    case "no_suggestion":
      return {
        tone: "warning",
        title: "Chưa tìm được giờ đề xuất.",
        body: "Mở trang buổi học và bấm “Dời buổi” để chọn giờ bằng tay.",
      };
    case "conflict":
      return {
        tone: "warning",
        title: "Buổi vừa được người khác thay đổi.",
        body: "Tải lại trang để xem thông tin mới rồi thử lại.",
      };
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm và Giáo vụ xếp lịch được." };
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
        body: "Hệ thống đang bận. Dữ liệu bạn nhập vẫn còn, thử lại sau ít phút.",
      };
  }
}

/** [VI] Lời báo sau khi làm xong (tham số `xong`). / [EN] Success notices (`xong` param). */
export const SCHEDULE_DONE: Record<string, string> = {
  nghi: "Đã báo nghỉ buổi này. Xếp buổi dạy bù khi có giờ.",
  doi: "Đã dời buổi học.",
  bu: "Đã xếp buổi dạy bù.",
};
