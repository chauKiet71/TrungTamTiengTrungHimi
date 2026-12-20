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
} from "@ttt/domain/leads/client";
import type { Notice } from "./auth-messages";
import { vnClock, vnDay } from "./schedule-messages";

/** [VI] Trang danh sách lead. / [EN] The lead list page. */
export const LEADS_PAGE = "/quan-tri/tuyen-sinh";

/** [VI] Trang thêm lead. / [EN] The new-lead page. */
export const NEW_LEAD_PAGE = `${LEADS_PAGE}/moi`;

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
