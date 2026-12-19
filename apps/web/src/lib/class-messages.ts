/**
 * [VI] Chữ tiếng Việt cho màn hình lớp học và khóa học (3D, Q, G2-03): nhãn trạng thái lớp, hình thức học, thứ trong
 *      tuần, lý do rút HV, điều còn thiếu để mở lớp; cách viết lịch học ("T2, T4 · 18:30–20:00"); lời báo lỗi từng ô và
 *      lời báo khi thao tác không được. Hàm thuần, chạy được ở máy chủ và trình duyệt.
 * [EN] Vietnamese copy for the class and course screens (3D, Q, G2-03): class status, mode, weekday, removal reason
 *      and open-blocker labels; schedule formatting ("T2, T4 · 18:30–20:00"); per-field errors and notices when an
 *      action fails. Pure functions for server and browser.
 * @req 3D, Q, 10
 */
import type { Notice } from "./auth-messages";
import { clashSummary, type ClashLine } from "./schedule-messages";

/** [VI] Trang danh sách lớp. / [EN] The class list page. */
export const CLASSES_PAGE = "/quan-tri/lop-hoc";
/** [VI] Trang khóa học. / [EN] The course page. */
export const COURSES_PAGE = "/quan-tri/khoa-hoc";
/** [VI] Trang "Lớp của tôi" cho GV và HV. / [EN] The "My classes" page for teachers and students. */
export const MY_CLASSES_PAGE = "/lop-cua-toi";

export type ClassStatusKey = "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED";
export type ClassModeKey = "OFFLINE" | "ONLINE";
export type LeaveReasonKey = "WITHDRAWN" | "REMOVED_BY_ADMIN";
export type OpenBlockerKey = "not_recruiting" | "need_teacher" | "need_students";
export type EnrollmentStateKey = "studying" | "reserved" | "left" | "completed";
type Tone = "success" | "warning" | "neutral" | "info" | "danger";

/** [VI] Nhãn trạng thái lớp. / [EN] Class status labels. */
export const CLASS_STATUS: Record<ClassStatusKey, { label: string; tone: Tone; hint: string }> = {
  RECRUITING: {
    label: "Đang tuyển",
    tone: "info",
    hint: "Đang nhận HV. Có GV và đủ sĩ số tối thiểu thì mở lớp.",
  },
  ACTIVE: {
    label: "Đang học",
    tone: "success",
    hint: "Lớp đang chạy. Không đổi được khóa học, ngày bắt đầu, sĩ số tối thiểu và học phí.",
  },
  ENDED: { label: "Đã kết thúc", tone: "neutral", hint: "Lớp đã học xong. Chỉ xem, không sửa." },
  CANCELLED: { label: "Đã hủy", tone: "danger", hint: "Lớp không mở. Chỉ xem, không sửa." },
};

/** [VI] Tham số URL không dấu cho trạng thái. / [EN] Accent-free URL parameter per status. */
export const CLASS_STATUS_PARAM: Record<ClassStatusKey, string> = {
  RECRUITING: "dang-tuyen",
  ACTIVE: "dang-hoc",
  ENDED: "da-ket-thuc",
  CANCELLED: "da-huy",
};

/** [VI] Hình thức học. / [EN] Class modes. */
export const CLASS_MODE: Record<ClassModeKey, string> = {
  OFFLINE: "Tại trung tâm",
  ONLINE: "Trực tuyến",
};

/** [VI] Thứ trong tuần, 1 = thứ Hai … 7 = Chủ nhật. / [EN] Weekdays, 1 = Monday … 7 = Sunday. */
export const WEEKDAYS: readonly { value: number; short: string; long: string }[] = [
  { value: 1, short: "T2", long: "Thứ Hai" },
  { value: 2, short: "T3", long: "Thứ Ba" },
  { value: 3, short: "T4", long: "Thứ Tư" },
  { value: 4, short: "T5", long: "Thứ Năm" },
  { value: 5, short: "T6", long: "Thứ Sáu" },
  { value: 6, short: "T7", long: "Thứ Bảy" },
  { value: 7, short: "CN", long: "Chủ nhật" },
];

/** [VI] Nhãn trình độ khóa học. / [EN] Course level labels. */
export const COURSE_LEVEL: Record<string, string> = {
  HSK1: "HSK 1",
  HSK2: "HSK 2",
  HSK3: "HSK 3",
  HSK4: "HSK 4",
  HSK5: "HSK 5",
  HSK6: "HSK 6",
  CONVERSATION: "Giao tiếp",
};

/** [VI] Lý do rút HV khỏi lớp. / [EN] Reasons for removing a student. */
export const LEAVE_REASON: Record<LeaveReasonKey, { label: string; hint: string }> = {
  WITHDRAWN: { label: "HV xin nghỉ lớp", hint: "HV hoặc phụ huynh báo không học lớp này nữa." },
  REMOVED_BY_ADMIN: {
    label: "Trung tâm rút ra",
    hint: "Xếp nhầm lớp hoặc trung tâm quyết định rút HV khỏi lớp.",
  },
};

/** [VI] Nhãn mọi lý do đã rời lớp. / [EN] Labels for every recorded leave reason. */
export const LEFT_REASON_LABEL: Record<LeaveReasonKey | "TRANSFERRED" | "RESERVED", string> = {
  WITHDRAWN: LEAVE_REASON.WITHDRAWN.label,
  REMOVED_BY_ADMIN: LEAVE_REASON.REMOVED_BY_ADMIN.label,
  TRANSFERRED: "Chuyển sang lớp khác",
  RESERVED: "Bảo lưu",
};

/** [VI] Điều còn thiếu để mở lớp. / [EN] What is missing to open a class. */
export const OPEN_BLOCKER: Record<OpenBlockerKey, string> = {
  not_recruiting: "Lớp không còn ở trạng thái “Đang tuyển”.",
  need_teacher: "Chưa có GV phụ trách đang dạy.",
  need_students: "Chưa đủ sĩ số tối thiểu.",
};

/** [VI] Tình trạng của HV trong một lớp. / [EN] A student's state in a class. */
export const ENROLLMENT_STATE: Record<EnrollmentStateKey, { label: string; tone: Tone }> = {
  studying: { label: "Đang học", tone: "success" },
  reserved: { label: "Bảo lưu", tone: "warning" },
  left: { label: "Đã rời lớp", tone: "neutral" },
  completed: { label: "Đã học xong", tone: "info" },
};

/**
 * [VI] Phút trong ngày thành giờ "18:30". / [EN] Minutes of the day as "18:30".
 * @req 3D
 */
export function clock(minute: number): string {
  const hours = Math.floor(minute / 60);
  return `${String(hours).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/** [VI] Một buổi trong tuần. / [EN] One weekly slot. */
export interface SlotLike {
  weekday: number;
  startMinute: number;
  durationMinutes: number;
}

/**
 * [VI] Một buổi: "T2 18:30–20:00". / [EN] One slot: "T2 18:30–20:00".
 * @req 3D
 */
export function formatSlot(slot: SlotLike): string {
  const day = WEEKDAYS.find((item) => item.value === slot.weekday)?.short ?? "?";
  return `${day} ${clock(slot.startMinute)}–${clock(slot.startMinute + slot.durationMinutes)}`;
}

/**
 * [VI] Lịch cả tuần, gom các buổi cùng giờ: "T2, T4 · 18:30–20:00". Không có buổi nào thì "Chưa có lịch".
 * [EN] The weekly schedule, grouping slots with the same time: "T2, T4 · 18:30–20:00". No slot gives "Chưa có lịch".
 * @req 3D
 */
export function formatSchedule(slots: readonly SlotLike[]): string {
  if (slots.length === 0) return "Chưa có lịch";
  const groups = new Map<string, number[]>();
  for (const slot of [...slots].sort((a, b) => a.weekday - b.weekday)) {
    const time = `${clock(slot.startMinute)}–${clock(slot.startMinute + slot.durationMinutes)}`;
    groups.set(time, [...(groups.get(time) ?? []), slot.weekday]);
  }
  return [...groups.entries()]
    .map(([time, days]) => {
      const names = days.map((day) => WEEKDAYS.find((item) => item.value === day)?.short ?? "?");
      return `${names.join(", ")} · ${time}`;
    })
    .join("; ");
}

/** [VI] Tên ô trong lời báo lỗi. / [EN] Field names used in error text. */
const FIELD_NAME: Record<string, string> = {
  courseId: "Khóa học",
  name: "Tên",
  mode: "Hình thức học",
  room: "Phòng học",
  startsOn: "Ngày bắt đầu",
  endsOn: "Ngày kết thúc",
  minStudents: "Sĩ số tối thiểu",
  maxStudents: "Sĩ số tối đa",
  tuition: "Học phí",
  note: "Ghi chú",
  slots: "Lịch học",
  teacherId: "GV phụ trách",
  branchId: "Cơ sở",
  code: "Mã khóa",
  level: "Trình độ",
  sessionCount: "Số buổi",
  sessionMinutes: "Thời lượng mỗi buổi",
  description: "Mô tả",
};

/** [VI] Câu riêng cho lỗi hay gặp. / [EN] Specific text for common errors. */
const SPECIFIC: Record<string, string> = {
  "courseId:required": "Chọn khóa học cho lớp.",
  "courseId:unavailable": "Khóa học này đã ngừng dùng. Chọn khóa khác.",
  "name:required": "Nhập tên, ví dụ “HSK3 Tối 2-4”.",
  "name:too_short": "Tên cần ít nhất 2 ký tự.",
  "room:required": "Lớp học tại trung tâm cần ghi phòng học.",
  "startsOn:invalid": "Ngày bắt đầu không sớm hơn 1 năm trước hôm nay.",
  "endsOn:invalid": "Ngày kết thúc không trước ngày bắt đầu và không quá 3 năm sau đó.",
  "minStudents:invalid": "Sĩ số tối thiểu từ 1 và không lớn hơn sĩ số tối đa.",
  "maxStudents:invalid": "Sĩ số tối đa từ 1 đến 200.",
  "maxStudents:below_enrolled": "Sĩ số tối đa không thấp hơn số HV đang học trong lớp.",
  "tuition:invalid": "Nhập học phí bằng số, ví dụ 4.500.000.",
  "slots:required": "Thêm ít nhất một buổi học trong tuần.",
  "slots:too_long": "Tối đa 7 buổi mỗi tuần.",
  "teacherId:unavailable": "GV này không còn dạy. Chọn GV khác.",
  "branchId:required": "Chọn cơ sở của lớp.",
  "branchId:invalid": "Chọn cơ sở của lớp.",
  "code:invalid": "Mã khóa chỉ gồm chữ không dấu, số và dấu gạch, ví dụ HSK3-TOI.",
  "sessionCount:invalid": "Số buổi từ 1 đến 300.",
  "sessionMinutes:invalid": "Mỗi buổi từ 15 đến 480 phút.",
};

/**
 * [VI] Lời báo cho một lỗi ô. Lỗi của một buổi học có khóa `slots.<i>`.
 * [EN] Text for one field error. A single slot's error is keyed `slots.<i>`.
 * @req 3D, 10
 */
export function classFieldError(key: string, issue: string): string {
  if (key.startsWith("slots.")) {
    return issue === "overlap"
      ? "Buổi này trùng giờ với một buổi khác cùng ngày."
      : "Chọn thứ, giờ bắt đầu và thời lượng 15–480 phút, kết thúc trước nửa đêm.";
  }
  const specific = SPECIFIC[`${key}:${issue}`];
  if (specific) return specific;
  const name = FIELD_NAME[key] ?? "Ô này";
  if (issue === "locked") return `${name} không đổi được khi lớp đang học.`;
  if (issue === "required") return `Vui lòng nhập ${name.toLowerCase()}.`;
  if (issue === "too_short") return `${name} quá ngắn.`;
  if (issue === "too_long") return `${name} quá dài.`;
  return `${name} chưa đúng.`;
}

/** [VI] Lỗi chung của các thao tác trên lớp và khóa học. / [EN] Shared failures of class and course actions. */
export type ClassFailure =
  | { reason: "invalid"; errors: Record<string, string> }
  | { reason: "blocked"; blockers: OpenBlockerKey[] }
  | { reason: "clashes"; clashes: ClashLine[] }
  | {
      reason:
        | "forbidden"
        | "not_found"
        | "conflict"
        | "code_taken"
        | "has_students"
        | "class_closed"
        | "class_full"
        | "already_enrolled"
        | "student_not_studying"
        | "no_account"
        | "teacher_unavailable"
        | "teacher_required"
        | "invalid_reason"
        | "unavailable";
    };

/**
 * [VI] Lời báo khi một thao tác trên lớp/khóa học không được. / [EN] Notice when a class/course action fails.
 * @req 3D, Q
 */
export function noticeForClassFailure(failure: ClassFailure): Notice {
  switch (failure.reason) {
    case "invalid": {
      const count = Object.keys(failure.errors).length;
      return {
        tone: "warning",
        title: count === 1 ? "Còn 1 ô cần sửa." : `Còn ${String(count)} ô cần sửa.`,
        body: "Các ô có lỗi được đánh dấu đỏ.",
      };
    }
    case "blocked":
      return {
        tone: "warning",
        title: "Chưa mở lớp được.",
        body: failure.blockers.map((blocker) => OPEN_BLOCKER[blocker]).join(" "),
      };
    case "clashes":
      return {
        tone: "warning",
        title: "Lịch này trùng với lớp khác.",
        body: `${clashSummary(failure.clashes)} Sửa giờ, phòng hoặc GV; hoặc bấm “Vẫn lưu” nếu chấp nhận trùng.`,
      };
    case "code_taken":
      return { tone: "warning", title: "Mã khóa này đã có.", body: "Chọn mã khác." };
    case "has_students":
      return {
        tone: "warning",
        title: "Lớp còn HV nên chưa hủy được.",
        body: "Rút hết HV khỏi lớp (hoặc chuyển sang lớp khác) rồi hủy lớp.",
      };
    case "class_closed":
      return { tone: "warning", title: "Lớp đã kết thúc hoặc đã hủy, không thay đổi được." };
    case "class_full":
      return {
        tone: "warning",
        title: "Lớp đã đủ sĩ số tối đa.",
        body: "Tăng sĩ số tối đa trong “Sửa lớp” nếu muốn nhận thêm HV.",
      };
    case "already_enrolled":
      return { tone: "info", title: "HV này đã ở trong lớp." };
    case "student_not_studying":
      return {
        tone: "warning",
        title: "HV không ở trạng thái “Đang học”.",
        body: "HV bảo lưu, đã nghỉ hoặc đã hoàn thành không thêm vào lớp được. Đổi trạng thái HV trước.",
      };
    case "no_account":
      return {
        tone: "warning",
        title: "HV chưa có tài khoản.",
        body: "Tạo tài khoản cho HV (và ghi nhận đồng ý phụ huynh nếu dưới 18) rồi thêm vào lớp.",
      };
    case "teacher_unavailable":
      return { tone: "warning", title: "GV này không còn dạy.", body: "Chọn GV khác." };
    case "teacher_required":
      return {
        tone: "warning",
        title: "Lớp đang học phải luôn có GV.",
        body: "Chọn GV mới thay vì bỏ GV.",
      };
    case "invalid_reason":
      return { tone: "warning", title: "Chọn lý do rút HV." };
    case "conflict":
      return {
        tone: "warning",
        title: "Lớp vừa được người khác thay đổi.",
        body: "Tải lại trang để xem thông tin mới rồi thử lại.",
      };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền làm việc này." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy.",
        body: "Có thể người khác vừa sửa. Tải lại trang rồi thử lại.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Dữ liệu bạn nhập vẫn còn, thử lại sau ít phút.",
      };
  }
}

/** [VI] Lời báo sau khi làm xong trên trang lớp (tham số `xong`). / [EN] Class page success notices (`xong` param). */
export const CLASS_DONE: Record<string, string> = {
  "tao-lop": "Đã tạo lớp. Thêm HV và GV phụ trách để mở lớp.",
  luu: "Đã lưu thông tin lớp.",
  "mo-lop": "Lớp đã chuyển sang “Đang học”.",
  "ket-thuc": "Lớp đã kết thúc.",
  huy: "Đã hủy lớp.",
  "gan-gv": "Đã cập nhật GV phụ trách.",
  "bo-gv": "Đã bỏ GV khỏi lớp.",
  "them-hv": "Đã thêm HV vào lớp.",
  "rut-hv": "Đã rút HV khỏi lớp. HV vẫn có trong mục “Đã rời lớp”.",
};

/** [VI] Lời báo trên trang khóa học (tham số `xong`). / [EN] Course page success notices (`xong` param). */
export const COURSE_DONE: Record<string, string> = {
  tao: "Đã thêm khóa học.",
  luu: "Đã lưu khóa học.",
  ngung: "Đã ngừng dùng khóa học. Các lớp cũ giữ nguyên.",
  "dung-lai": "Khóa học dùng lại được.",
};
