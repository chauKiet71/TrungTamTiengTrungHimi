/**
 * [VI] Chữ và hàm thuần cho trang Tuyển sinh (mục Q, G2B-01): đường dẫn, thẻ lọc theo trạng thái, màu trạng thái, câu
 *      lỗi theo ô, lời báo sau thao tác và khi lưu/đổi trạng thái thất bại, ngày giờ liên hệ.
 * [EN] Copy and pure helpers for the Enrolment pages (section Q, G2B-01): links, status filter chips, status tones,
 *      per-field error text, notices after actions and for failed saves/status changes, contact dates.
 * @req Q, 10
 */
import {
  APPOINTMENT_LIMITS,
  LEAD_LIMITS,
  type AppointmentFieldIssue,
  type AppointmentInput,
  PLACEMENT_LIMITS,
  type PlacementFieldIssue,
  type PlacementInput,
  type LeadFieldIssue,
  type LeadInput,
  type LeadStatusId,
  TRIAL_LIMITS,
  type TrialReviewInput,
  type TrialReviewIssue,
} from "@ttt/domain/leads/client";
import type { Notice } from "./auth-messages";
import { shortWhen, timeRange, vnClock, vnDay } from "./schedule-messages";

/** [VI] Trang danh sách lead. / [EN] The lead list page. */
export const LEADS_PAGE = "/quan-tri/tuyen-sinh";

/** [VI] Trang thêm lead. / [EN] The new-lead page. */
export const NEW_LEAD_PAGE = `${LEADS_PAGE}/moi`;

/** [VI] Trang báo cáo tuyển sinh (G2B-06). / [EN] The enrolment report page (G2B-06). */
export const REPORT_PAGE = `${LEADS_PAGE}/bao-cao`;

/**
 * [VI] Tỷ lệ 0..1 thành phần trăm làm tròn ("—" khi chưa có số). / [EN] A 0..1 rate as a rounded percent ("—" if none).
 * @req Q, 10
 */
export function percentText(rate: number | null): string {
  return rate === null ? "—" : `${String(Math.round(rate * 100))}%`;
}

/**
 * [VI] Đường dẫn chi tiết lead, kèm lời báo nếu có. / [EN] A lead detail link with an optional notice.
 * @req Q
 */
export function leadHref(leadId: string, done?: string): string {
  return done ? `${LEADS_PAGE}/${leadId}?xong=${done}` : `${LEADS_PAGE}/${leadId}`;
}

/** [VI] Đoạn đường dẫn của từng trạng thái (`?trang-thai=`). / [EN] URL slug per status. */
export const STATUS_SLUG: Record<LeadStatusId, string> = {
  NEW: "moi",
  CONTACTED: "da-lien-he",
  SCHEDULED: "da-hen",
  TRIED: "da-hoc-thu",
  ENROLLED: "da-dang-ky",
  LOST: "khong-dang-ky",
};

/**
 * [VI] Trạng thái theo đoạn đường dẫn; lạ thì undefined (xem tất cả). / [EN] Status for a slug; unknown → all.
 * @req Q
 */
export function statusOfSlug(slug: string | undefined): LeadStatusId | undefined {
  const found = Object.entries(STATUS_SLUG).find(([, value]) => value === slug);
  return found ? (found[0] as LeadStatusId) : undefined;
}

/**
 * [VI] Đường dẫn danh sách theo bộ lọc. / [EN] The list link for a filter.
 * @req Q
 */
export function leadsHref(filter: {
  status?: LeadStatusId;
  mine?: boolean;
  q?: string;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (filter.status) params.set("trang-thai", STATUS_SLUG[filter.status]);
  if (filter.mine) params.set("cua-toi", "1");
  if (filter.q) params.set("q", filter.q);
  if (filter.page && filter.page > 1) params.set("trang", String(filter.page));
  const query = params.toString();
  return query ? `${LEADS_PAGE}?${query}` : LEADS_PAGE;
}

/** [VI] Màu huy hiệu theo trạng thái. / [EN] Badge tone per status. */
export const STATUS_TONE: Record<
  LeadStatusId,
  "neutral" | "brand" | "success" | "warning" | "danger" | "info"
> = {
  NEW: "brand",
  CONTACTED: "info",
  SCHEDULED: "warning",
  TRIED: "info",
  ENROLLED: "success",
  LOST: "neutral",
};

/** [VI] Lời báo sau thao tác (`?xong=`). / [EN] Notices after an action (`?xong=`). */
export const LEADS_DONE: Record<string, string> = {
  "da-them": "Đã thêm lead. Đổi trạng thái mỗi lần liên hệ để hạn lưu dữ liệu được tính lại.",
  "da-luu": "Đã lưu thay đổi.",
  "da-doi": "Đã cập nhật trạng thái và ghi lần liên hệ.",
  "da-hen": "Đã đặt lịch hẹn. Người được giao sẽ được nhắc trong tài khoản đúng giờ hẹn.",
  "da-hen-chuyen":
    "Đã đặt lịch hẹn và chuyển lead sang “Hẹn test/học thử”. Người được giao sẽ được nhắc đúng giờ.",
  "hen-xong": "Đã ghi lịch hẹn là xong và ghi lần liên hệ.",
  "hen-huy": "Đã hủy lịch hẹn.",
  "da-test": "Đã ghi kết quả test xếp lớp. Xem lớp gợi ý bên dưới.",
  "da-test-chuyen":
    "Đã ghi kết quả test và chuyển lead sang “Đã test/học thử”. Xem lớp gợi ý bên dưới.",
  "hoc-thu": "Đã gắn buổi học thử. GV của buổi được báo và chỉ thấy tên người học thử.",
  "hoc-thu-chuyen":
    "Đã gắn buổi học thử và chuyển lead sang “Hẹn test/học thử”. GV của buổi chỉ thấy tên người học thử.",
  "bo-hoc-thu": "Đã bỏ buổi học thử.",
  "cho-lop": "Đã đưa lead vào danh sách chờ. Bạn được báo khi lớp có chỗ trống.",
  "bo-cho": "Đã bỏ khỏi danh sách chờ.",
};

const FIELD_LABEL: Record<keyof LeadInput, string> = {
  fullName: "Họ và tên",
  phone: "Số điện thoại",
  email: "Email",
  birthYear: "Năm sinh",
  source: "Nguồn",
  need: "Nhu cầu",
  preferredTime: "Khung giờ mong muốn",
  note: "Ghi chú",
  assigneeId: "Người phụ trách",
  consentMethod: "Cách đồng ý",
};

/**
 * [VI] Câu lỗi dưới một ô. / [EN] The error under one field.
 * @req Q, 10
 */
export function leadFieldError(field: keyof LeadInput, issue: LeadFieldIssue): string {
  switch (issue) {
    case "required":
      if (field === "consentMethod") return "Chọn cách lead đã đồng ý cho lưu thông tin.";
      return `Chưa điền ${FIELD_LABEL[field].toLowerCase()}.`;
    case "contact_required":
      return "Cần số điện thoại hoặc email để liên hệ lại.";
    case "too_short":
      return `${FIELD_LABEL[field]} cần ít nhất ${String(LEAD_LIMITS.nameMin)} ký tự.`;
    case "too_long":
      return `${FIELD_LABEL[field]} quá dài.`;
    case "range":
      return "Năm sinh không hợp lý, kiểm tra lại.";
    case "invalid":
      if (field === "phone") return "Số di động chưa đúng, ví dụ 0912345678.";
      if (field === "email") return "Email chưa đúng dạng, ví dụ ten@gmail.com.";
      if (field === "birthYear") return "Năm sinh gồm 4 chữ số, ví dụ 1998.";
      if (field === "assigneeId") return "Người này không còn là Chủ TT hoặc Giáo vụ.";
      return `${FIELD_LABEL[field]} không hợp lệ.`;
  }
}

/** [VI] Lý do lưu thất bại (ngoài lỗi từng ô). / [EN] Save failure reasons (besides field errors). */
export type LeadSaveFailureKey =
  "forbidden" | "not_found" | "locked" | "invalid" | "duplicate" | "unavailable";

/**
 * [VI] Lời báo khi lưu lead không được. / [EN] The notice for a failed lead save.
 * @req Q, 10
 */
export function noticeForLeadSave(
  reason: LeadSaveFailureKey,
  duplicate?: { code: string; fullName: string },
): Notice {
  switch (reason) {
    case "invalid":
      return { tone: "warning", title: "Còn ô cần sửa, xem dòng đỏ bên dưới." };
    case "duplicate":
      return {
        tone: "warning",
        title: `Đã có lead cùng SĐT hoặc email: ${duplicate?.code ?? ""} · ${duplicate?.fullName ?? ""}.`,
        body: "Mở lead đó để cập nhật, hoặc bấm “Vẫn lưu” nếu đây là người khác.",
      };
    case "locked":
      return {
        tone: "info",
        title: "Lead này đã đăng ký học nên không sửa được.",
        body: "Sửa thông tin ở hồ sơ học viên.",
      };
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không tìm thấy lead hoặc bạn không có quyền." };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
  }
}

/** [VI] Lý do đổi trạng thái thất bại. / [EN] Status change failure reasons. */
export type LeadStatusFailureKey =
  | "forbidden"
  | "not_found"
  | "locked"
  | "manual_enroll"
  | "reason_required"
  | "invalid"
  | "conflict"
  | "unavailable";

/**
 * [VI] Lời báo khi đổi trạng thái không được. / [EN] The notice for a failed status change.
 * @req Q, 10
 */
export function noticeForLeadStatus(reason: LeadStatusFailureKey): Notice {
  switch (reason) {
    case "reason_required":
      return {
        tone: "warning",
        title: "Chọn lý do không đăng ký để báo cáo tuyển sinh chính xác.",
      };
    case "manual_enroll":
      return {
        tone: "info",
        title: "“Đã đăng ký” được đặt khi chuyển lead thành học viên.",
      };
    case "locked":
      return { tone: "info", title: "Lead đã đăng ký học, không đổi trạng thái được nữa." };
    case "conflict":
      return {
        tone: "warning",
        title: "Người khác vừa đổi trạng thái lead này.",
        body: "Tải lại trang để xem trạng thái mới.",
      };
    case "invalid":
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không đổi được trạng thái này." };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
  }
}

/**
 * [VI] Thời điểm liên hệ dạng "14:05 · 20/12/2026". / [EN] A contact time like "14:05 · 20/12/2026".
 * @req Q
 */
export function leadWhen(date: Date): string {
  return `${vnClock(date)} · ${leadDay(date)}`;
}

/**
 * [VI] Ngày theo giờ VN dạng dd/mm/yyyy. / [EN] A Vietnam-time date as dd/mm/yyyy.
 * @req Q
 */
export function leadDay(date: Date): string {
  const day = vnDay(date);
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

/**
 * [VI] Câu hạn xóa: "Tự xóa ngày 20/12/2027 nếu không liên hệ thêm". / [EN] The purge sentence.
 * @req 8.1
 */
export function purgeText(purgeOn: Date | null): string {
  return purgeOn
    ? `Tự xóa ngày ${leadDay(purgeOn)} nếu không liên hệ thêm (lưu 12 tháng từ lần liên hệ cuối).`
    : "Đã đăng ký học: thông tin chuyển sang hồ sơ học viên.";
}

/**
 * [VI] Câu lỗi dưới một ô của form đặt lịch hẹn (G2B-02). / [EN] The error under one booking field (G2B-02).
 * @req Q, 10
 */
export function appointmentFieldError(
  field: keyof AppointmentInput,
  issue: AppointmentFieldIssue,
): string {
  switch (issue) {
    case "required":
      if (field === "kind") return "Chọn loại lịch hẹn.";
      if (field === "day") return "Chọn ngày hẹn.";
      if (field === "time") return "Chọn giờ hẹn.";
      return "Chọn người được nhắc.";
    case "past":
      return "Giờ hẹn đã qua, chọn giờ muộn hơn.";
    case "too_far":
      return `Chỉ hẹn trong vòng ${String(APPOINTMENT_LIMITS.daysAhead)} ngày tới.`;
    case "too_long":
      return `Ghi chú tối đa ${String(APPOINTMENT_LIMITS.noteMax)} ký tự.`;
    case "invalid":
      if (field === "day") return "Ngày hẹn chưa đúng.";
      if (field === "time") return "Giờ hẹn chưa đúng, ví dụ 18:30.";
      if (field === "assigneeId") return "Người này không còn là Chủ TT hoặc Giáo vụ.";
      return "Loại lịch hẹn không hợp lệ.";
  }
}

/** [VI] Lý do đặt lịch thất bại. / [EN] Booking failure reasons. */
export type AppointmentFailureKey =
  "forbidden" | "not_found" | "locked" | "too_many" | "invalid" | "unavailable";

/**
 * [VI] Lời báo khi đặt lịch hẹn không được. / [EN] The notice for a failed booking.
 * @req Q, 10
 */
export function noticeForAppointment(reason: AppointmentFailureKey): Notice {
  switch (reason) {
    case "invalid":
      return { tone: "warning", title: "Còn ô cần sửa, xem dòng đỏ bên dưới." };
    case "too_many":
      return {
        tone: "warning",
        title: `Lead này đã có ${String(APPOINTMENT_LIMITS.plannedPerLead)} lịch đang hẹn.`,
        body: "Đóng bớt lịch đã xong hoặc không còn cần trước khi đặt thêm.",
      };
    case "locked":
      return { tone: "info", title: "Lead đã đăng ký học, đặt lịch ở hồ sơ học viên." };
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không tìm thấy lead hoặc bạn không có quyền." };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
  }
}

/** [VI] Lý do đóng lịch thất bại. / [EN] Close failure reasons. */
export type AppointmentCloseFailureKey =
  "forbidden" | "not_found" | "invalid" | "closed" | "unavailable";

/**
 * [VI] Lời báo khi đóng lịch hẹn không được. / [EN] The notice for a failed close.
 * @req Q, 10
 */
export function noticeForAppointmentClose(reason: AppointmentCloseFailureKey): Notice {
  switch (reason) {
    case "closed":
      return {
        tone: "warning",
        title: "Lịch hẹn này đã được đóng trước đó.",
        body: "Tải lại trang để xem tình trạng mới.",
      };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
    case "forbidden":
    case "not_found":
    case "invalid":
      return { tone: "danger", title: "Không đóng được lịch hẹn này." };
  }
}

/**
 * [VI] Giờ mặc định cho lịch hẹn mới: đầu giờ kế tiếp theo giờ VN (ngày, giờ).
 * [EN] The default slot for a new appointment: the next whole hour in Vietnam time (day, time).
 * @req Q
 */
export function nextHourSlot(now: Date): { day: string; time: string } {
  const next = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  return { day: vnDay(next), time: vnClock(next) };
}

/**
 * [VI] Câu lỗi dưới một ô của form test xếp lớp (G2B-03). / [EN] The error under one placement field (G2B-03).
 * @req Q, 10
 */
export function placementFieldError(
  field: keyof PlacementInput,
  issue: PlacementFieldIssue,
): string {
  switch (issue) {
    case "no_score":
      return "Nhập điểm ít nhất một kỹ năng.";
    case "invalid":
      if (field === "level") return "Trình độ không hợp lệ.";
      return "Điểm là số nguyên từ 0 đến 100.";
    case "range":
      return `Điểm tối đa ${String(PLACEMENT_LIMITS.scoreMax)}.`;
    case "required":
      return "Chọn trình độ đề xuất.";
    case "too_long":
      return `Ghi chú tối đa ${String(PLACEMENT_LIMITS.noteMax)} ký tự.`;
  }
}

/** [VI] Lý do ghi kết quả test thất bại. / [EN] Placement failure reasons. */
export type PlacementFailureKey = "forbidden" | "not_found" | "locked" | "invalid" | "unavailable";

/**
 * [VI] Lời báo khi ghi kết quả test không được. / [EN] The notice for a failed placement save.
 * @req Q, 10
 */
export function noticeForPlacement(reason: PlacementFailureKey): Notice {
  switch (reason) {
    case "invalid":
      return { tone: "warning", title: "Còn ô cần sửa, xem dòng đỏ bên dưới." };
    case "locked":
      return { tone: "info", title: "Lead đã đăng ký học, không ghi thêm kết quả test." };
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không tìm thấy lead hoặc bạn không có quyền." };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
  }
}

/**
 * [VI] Số chỗ còn lại dạng "Còn 3 chỗ". / [EN] Seats left as "Còn 3 chỗ".
 * @req Q
 */
export function seatsText(seatsLeft: number): string {
  return seatsLeft === 1 ? "Còn 1 chỗ cuối" : `Còn ${String(seatsLeft)} chỗ`;
}

/**
 * [VI] Nhãn một buổi học thử: "Lớp HSK 2 · Bài 5 · T3 22/12 18:30–20:00". / [EN] A trial session label.
 * @req Q
 */
export function trialSessionLabel(session: {
  className: string;
  lessonNo: number;
  startsAt: Date;
  endsAt: Date;
}): string {
  return `${session.className} · Bài ${String(session.lessonNo)} · ${shortWhen(session.startsAt)} ${timeRange(session.startsAt, session.endsAt)}`;
}

/** [VI] Lý do gắn/bỏ học thử thất bại. / [EN] Trial booking/removal failure reasons. */
export type TrialFailureKey =
  | "forbidden"
  | "not_found"
  | "locked"
  | "session_closed"
  | "duplicate"
  | "limit"
  | "reviewed"
  | "invalid"
  | "unavailable";

/**
 * [VI] Lời báo khi gắn/bỏ học thử không được (G2B-04). / [EN] The notice for a failed trial booking/removal (G2B-04).
 * @req Q, 10
 */
export function noticeForTrial(reason: TrialFailureKey): Notice {
  switch (reason) {
    case "invalid":
      return { tone: "warning", title: "Bạn chọn một buổi học trong danh sách nhé." };
    case "locked":
      return {
        tone: "info",
        title: "Lead đã chốt (đăng ký hoặc không đăng ký), không gắn học thử mới.",
      };
    case "session_closed":
      return {
        tone: "warning",
        title: "Buổi này không còn nhận học thử.",
        body: "Buổi đã nghỉ, đã bắt đầu hoặc quá 30 ngày tới. Chọn buổi khác nhé.",
      };
    case "duplicate":
      return { tone: "info", title: "Lead đã được gắn vào buổi này rồi." };
    case "limit":
      return {
        tone: "warning",
        title: `Mỗi lead có tối đa ${String(TRIAL_LIMITS.bookedPerLead)} buổi học thử đang hẹn.`,
        body: "Bỏ bớt buổi cũ hoặc chờ GV ghi nhận xét rồi gắn tiếp.",
      };
    case "reviewed":
      return { tone: "info", title: "GV đã ghi nhận xét buổi này, không bỏ được nữa." };
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không tìm thấy lead hoặc bạn không có quyền." };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
  }
}

/** [VI] Lời báo sau khi GV lưu nhận xét (`?xong=` ở trang điểm danh). / [EN] Notices on the attendance page. */
export const TRIAL_REVIEW_DONE: Record<string, string> = {
  "hoc-thu": "Đã lưu nhận xét học thử. Giáo vụ thấy nhận xét này trên hồ sơ tuyển sinh.",
};

/** [VI] Lý do lưu nhận xét học thử thất bại. / [EN] Trial review failure reasons. */
export type TrialReviewFailureKey =
  "forbidden" | "not_found" | "cancelled" | "not_started" | "invalid" | "unavailable";

/**
 * [VI] Lời báo khi lưu nhận xét học thử không được. / [EN] The notice for a failed trial review.
 * @req Q, 10
 */
export function noticeForTrialReview(reason: TrialReviewFailureKey): Notice {
  switch (reason) {
    case "invalid":
      return { tone: "warning", title: "Còn ô cần sửa, xem dòng đỏ bên dưới." };
    case "not_started":
      return { tone: "info", title: "Tới giờ vào lớp mới ghi được nhận xét học thử." };
    case "cancelled":
      return { tone: "info", title: "Buổi này đã nghỉ, không ghi nhận xét học thử." };
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không tìm thấy buổi học thử hoặc bạn không có quyền." };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
  }
}

/**
 * [VI] Câu lỗi dưới một ô của form nhận xét học thử. / [EN] The error under one trial review field.
 * @req Q, 10
 */
export function trialReviewError(field: keyof TrialReviewInput, issue: TrialReviewIssue): string {
  if (field === "outcome") return "Chọn người học thử có đến hay không.";
  return issue === "too_long"
    ? `Nhận xét tối đa ${String(TRIAL_LIMITS.commentMax)} ký tự.`
    : "Viết vài dòng nhận xét để Giáo vụ tư vấn tiếp.";
}

/** [VI] Lý do đăng ký học thất bại (ngoài lỗi tài khoản). / [EN] Enrolment failure reasons (besides account ones). */
export type ConvertFailureKey =
  "forbidden" | "not_found" | "already_enrolled" | "class_unavailable" | "unavailable";

/**
 * [VI] Lời báo khi đăng ký học không được (G2B-05). / [EN] The notice for a failed enrolment (G2B-05).
 * @req Q, 10
 */
export function noticeForConvert(reason: ConvertFailureKey): Notice {
  switch (reason) {
    case "already_enrolled":
      return { tone: "info", title: "Lead này đã đăng ký học và có hồ sơ HV rồi." };
    case "class_unavailable":
      return {
        tone: "warning",
        title: "Lớp này không còn nhận đăng ký.",
        body: "Lớp đã kết thúc hoặc đã hủy. Chọn lớp khác hoặc để trống để xếp lớp sau.",
      };
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không tìm thấy lead hoặc bạn không có quyền." };
    case "unavailable":
      return { tone: "danger", title: "Chưa đăng ký được, bạn thử lại sau ít phút nhé." };
  }
}

/** [VI] Lỗi bước xếp lớp sau khi đã tạo HV. / [EN] Class-step failures after the student exists. */
const CLASS_STEP: Record<string, string> = {
  class_closed: "lớp vừa kết thúc hoặc bị hủy",
  student_not_studying: "HV chưa ở trạng thái đang học",
  no_account: "HV chưa có tài khoản",
  already_enrolled: "HV đã ở trong lớp",
  forbidden: "bạn không có quyền xếp lớp",
  not_found: "không tìm thấy lớp",
};

/**
 * [VI] Câu nói kết quả xếp lớp sau khi đăng ký. / [EN] The placement sentence after enrolment.
 * @req Q, 10
 */
export function enrolPlacementLine(created: {
  placement: "enrolled" | "waitlisted" | "none";
  className: string | null;
  recruiting: boolean;
  classFailure: string | null;
}): { tone: "success" | "info" | "warning"; text: string } {
  const name = created.className ?? "";
  if (created.placement === "enrolled") {
    return created.recruiting
      ? {
          tone: "success",
          text: `Đã xếp vào lớp ${name}. Lớp đang tuyển nên học phí sinh khi lớp mở đủ sĩ số tối thiểu.`,
        }
      : { tone: "success", text: `Đã xếp vào lớp ${name} và sinh khoản học phí.` };
  }
  if (created.placement === "waitlisted") {
    return {
      tone: "info",
      text: `Lớp ${name} đã đầy nên HV vào danh sách chờ. Bạn được báo khi lớp có chỗ trống.`,
    };
  }
  if (created.classFailure) {
    return {
      tone: "warning",
      text: `HV đã được tạo nhưng chưa xếp được vào lớp ${name}: ${CLASS_STEP[created.classFailure] ?? "lỗi không rõ"}. Xếp lại ở trang lớp.`,
    };
  }
  return { tone: "info", text: "Chưa xếp lớp. Thêm HV vào lớp ở trang lớp khi đã chọn được." };
}

/**
 * [VI] Nhãn một lớp khi chọn để đăng ký: tên, lịch tuần, chỗ còn lại hoặc "đã đầy". / [EN] A class option label.
 * @req Q
 */
export function enrolClassLabel(choice: {
  name: string;
  seatsLeft: number;
  status: string;
  schedule: string;
}): string {
  const seats = choice.seatsLeft > 0 ? seatsText(choice.seatsLeft) : "Đã đầy, vào danh sách chờ";
  const status = choice.status === "RECRUITING" ? "Đang tuyển" : "Đang học";
  return `${choice.name} · ${choice.schedule} · ${status} · ${seats}`;
}

/** [VI] Lý do thao tác danh sách chờ thất bại. / [EN] Waiting-list failure reasons. */
export type WaitlistFailureKey =
  | "forbidden"
  | "not_found"
  | "locked"
  | "class_unavailable"
  | "has_seats"
  | "duplicate"
  | "is_lead"
  | "class_full"
  | "class_closed"
  | "student_not_studying"
  | "no_account"
  | "already_enrolled"
  | "invalid"
  | "unavailable";

/**
 * [VI] Lời báo khi thao tác danh sách chờ không được (G2B-05). / [EN] The notice for a failed waiting-list action.
 * @req Q, 10
 */
export function noticeForWaitlist(reason: WaitlistFailureKey): Notice {
  switch (reason) {
    case "has_seats":
      return { tone: "info", title: "Lớp còn chỗ, đăng ký thẳng vào lớp thay vì chờ." };
    case "duplicate":
      return { tone: "info", title: "Người này đã có trong danh sách chờ của lớp." };
    case "locked":
      return { tone: "info", title: "Lead đã đăng ký học, không cần vào danh sách chờ." };
    case "class_unavailable":
    case "class_closed":
      return { tone: "warning", title: "Lớp đã kết thúc hoặc đã hủy." };
    case "class_full":
      return { tone: "warning", title: "Lớp vẫn chưa có chỗ trống." };
    case "is_lead":
      return { tone: "info", title: "Người này còn là lead: mở hồ sơ tuyển sinh để đăng ký học." };
    case "student_not_studying":
      return { tone: "warning", title: "HV không ở trạng thái đang học (bảo lưu hoặc đã nghỉ)." };
    case "no_account":
      return { tone: "warning", title: "HV chưa có tài khoản." };
    case "already_enrolled":
      return { tone: "info", title: "HV đã ở trong lớp." };
    case "invalid":
      return { tone: "warning", title: "Bạn chọn một lớp trong danh sách nhé." };
    case "forbidden":
    case "not_found":
      return { tone: "danger", title: "Không tìm thấy hoặc bạn không có quyền." };
    case "unavailable":
      return { tone: "danger", title: "Chưa lưu được, bạn thử lại sau ít phút nhé." };
  }
}
