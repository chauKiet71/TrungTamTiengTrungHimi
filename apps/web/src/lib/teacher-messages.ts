/**
 * [VI] Chữ tiếng Việt cho màn hình hồ sơ GV (3C, G2-02): nhãn trạng thái, loại bằng cấp, loại hợp đồng, tình trạng hợp
 *      đồng, đơn vị lương; cách viết tiền đồng; lời báo lỗi từng ô và lời báo khi thao tác không được. Hàm thuần, chạy
 *      được ở máy chủ và trình duyệt, để form và test dùng chung một nguồn chữ.
 * [EN] Vietnamese copy for the teacher profile screens (3C, G2-02): status, qualification kind, contract kind, contract
 *      state and pay unit labels; VND formatting; per-field errors and notices when an action fails. Pure functions for
 *      server and browser, so forms and tests share one source of text.
 * @req 3C, 10
 */
import type { Notice } from "./auth-messages";

/** [VI] Trang danh sách GV. / [EN] The teacher list page. */
export const TEACHERS_PAGE = "/quan-tri/giao-vien";

export type TeacherStatusKey = "ACTIVE" | "LEFT";
export type QualificationKindKey = "HSK" | "HSKK" | "DEGREE" | "TEACHING" | "OTHER";
export type ContractKindKey = "FULL_TIME" | "PART_TIME" | "COLLABORATOR";
export type ContractStateKey = "upcoming" | "active" | "expiring" | "expired";
export type PayUnitKey = "HOUR" | "SESSION";
type Tone = "success" | "warning" | "neutral" | "info" | "danger";

/** [VI] Nhãn trạng thái GV. / [EN] Teacher status labels. */
export const TEACHER_STATUS: Record<TeacherStatusKey, { label: string; tone: Tone; hint: string }> =
  {
    ACTIVE: { label: "Đang dạy", tone: "success", hint: "Được xếp lớp, đăng nhập bình thường." },
    LEFT: {
      label: "Đã nghỉ việc",
      tone: "neutral",
      hint: "Tài khoản bị vô hiệu, GV bị đăng xuất ngay. Hồ sơ giữ 12 tháng rồi ẩn danh.",
    },
  };

/** [VI] Tham số URL không dấu cho trạng thái. / [EN] Accent-free URL parameter per status. */
export const TEACHER_STATUS_PARAM: Record<TeacherStatusKey, string> = {
  ACTIVE: "dang-day",
  LEFT: "da-nghi",
};

/** [VI] Nhãn loại bằng cấp. / [EN] Qualification kind labels. */
export const QUALIFICATION_KIND: Record<QualificationKindKey, string> = {
  HSK: "HSK",
  HSKK: "HSKK",
  DEGREE: "Bằng đại học / sau đại học",
  TEACHING: "Chứng chỉ sư phạm",
  OTHER: "Khác",
};

/** [VI] Nhãn loại hợp đồng. / [EN] Contract kind labels. */
export const CONTRACT_KIND: Record<ContractKindKey, string> = {
  FULL_TIME: "Toàn thời gian",
  PART_TIME: "Bán thời gian",
  COLLABORATOR: "Cộng tác viên",
};

/** [VI] Nhãn tình trạng hợp đồng. / [EN] Contract state labels. */
export const CONTRACT_STATE: Record<ContractStateKey, { label: string; tone: Tone }> = {
  upcoming: { label: "Chưa bắt đầu", tone: "info" },
  active: { label: "Còn hiệu lực", tone: "success" },
  expiring: { label: "Sắp hết hạn", tone: "warning" },
  expired: { label: "Hết hạn", tone: "danger" },
};

/** [VI] Đơn vị lương. / [EN] Pay units. */
export const PAY_UNIT: Record<PayUnitKey, { label: string; per: string }> = {
  HOUR: { label: "Theo giờ", per: "giờ" },
  SESSION: { label: "Theo buổi", per: "buổi" },
};

const VND = new Intl.NumberFormat("vi-VN");

/**
 * [VI] Viết số tiền kiểu Việt Nam: 180000 → "180.000 đ". / [EN] Formats VND the Vietnamese way: 180000 → "180.000 đ".
 * @req 3C
 */
export function formatVnd(amount: number): string {
  return `${VND.format(amount)} đ`;
}

/**
 * [VI] Mức lương kèm đơn vị: "180.000 đ/giờ". / [EN] A pay rate with its unit: "180.000 đ/giờ".
 * @req 3C
 */
export function formatPayRate(rate: { unit: PayUnitKey; amountVnd: number }): string {
  return `${formatVnd(rate.amountVnd)}/${PAY_UNIT[rate.unit].per}`;
}

/** [VI] Tên ô trong lời báo lỗi. / [EN] Field names used in error text. */
const FIELD_NAME: Record<string, string> = {
  fullName: "Họ tên",
  phone: "Số điện thoại",
  email: "Email",
  specialization: "Chuyên môn",
  startedOn: "Ngày vào làm",
  kind: "Loại",
  title: "Tên bằng cấp",
  level: "Cấp độ / điểm",
  issuer: "Nơi cấp",
  issuedOn: "Ngày cấp",
  expiresOn: "Ngày hết hạn",
  startsOn: "Ngày bắt đầu",
  endsOn: "Ngày kết thúc",
  note: "Ghi chú",
  unit: "Đơn vị",
  amount: "Mức lương",
  effectiveFrom: "Ngày áp dụng",
};

/** [VI] Câu riêng cho lỗi hay gặp. / [EN] Specific text for common errors. */
const SPECIFIC: Record<string, string> = {
  "fullName:too_short": "Họ tên cần ít nhất 2 ký tự.",
  "fullName:too_long": "Họ tên tối đa 80 ký tự.",
  "phone:invalid": "Số di động Việt Nam 10 số, ví dụ 0901 234 567.",
  "email:invalid": "Email chưa đúng, ví dụ ten@gmail.com.",
  "startedOn:invalid": "Ngày vào làm chưa đúng.",
  "issuedOn:invalid": "Ngày cấp không ở tương lai.",
  "expiresOn:invalid": "Ngày hết hạn không trước ngày cấp.",
  "endsOn:invalid": "Ngày kết thúc không trước ngày bắt đầu.",
  "nonSolicitation:required":
    "Chỉ lưu hợp đồng có điều khoản không lôi kéo HV và không trao đổi liên lạc riêng.",
  "amount:invalid": "Nhập số tiền từ 10.000 đ đến 50.000.000 đ, ví dụ 180.000.",
  "effectiveFrom:invalid": "Ngày áp dụng trong vòng 1 năm trước hoặc sau hôm nay.",
};

/**
 * [VI] Lời báo cho một lỗi ô. / [EN] Text for one field error.
 * @req 3C, 10
 */
export function teacherFieldError(key: string, issue: string): string {
  const specific = SPECIFIC[`${key}:${issue}`];
  if (specific) return specific;
  const name = FIELD_NAME[key] ?? "Ô này";
  if (issue === "required") return `Vui lòng nhập ${name.toLowerCase()}.`;
  if (issue === "too_short") return `${name} quá ngắn.`;
  if (issue === "too_long") return `${name} quá dài.`;
  return `${name} chưa đúng.`;
}

/** [VI] Lỗi chung của các thao tác trên hồ sơ GV. / [EN] Shared failures of teacher profile actions. */
export type TeacherFailure =
  | { reason: "invalid"; errors: Record<string, string> }
  | {
      reason:
        | "forbidden"
        | "not_found"
        | "file_missing"
        | "file_too_large"
        | "file_type"
        | "same_status"
        | "self"
        | "conflict"
        | "already_exists"
        | "unavailable";
    };

/**
 * [VI] Lời báo khi một thao tác trên hồ sơ GV không được. / [EN] Notice when a teacher profile action fails.
 * @req 3C
 */
export function noticeForTeacherFailure(failure: TeacherFailure): Notice {
  switch (failure.reason) {
    case "invalid": {
      const count = Object.keys(failure.errors).length;
      return {
        tone: "warning",
        title: count === 1 ? "Còn 1 ô cần sửa." : `Còn ${String(count)} ô cần sửa.`,
        body: "Các ô có lỗi được đánh dấu đỏ.",
      };
    }
    case "file_missing":
      return { tone: "warning", title: "Chưa chọn file scan." };
    case "file_too_large":
      return { tone: "warning", title: "File quá lớn.", body: "Chọn file tối đa 10 MB." };
    case "file_type":
      return {
        tone: "warning",
        title: "File không đúng loại.",
        body: "Chỉ nhận PDF, JPG, PNG hoặc WebP. Ảnh chụp từ điện thoại dùng được.",
      };
    case "same_status":
    case "conflict":
      return {
        tone: "warning",
        title: "Trạng thái vừa được người khác đổi.",
        body: "Tải lại trang để xem trạng thái mới.",
      };
    case "self":
      return { tone: "warning", title: "Bạn không tự đổi trạng thái của mình được." };
    case "already_exists":
      return { tone: "info", title: "Tài khoản này đã có hồ sơ GV." };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền làm việc này." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy GV.",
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

/** [VI] Lời báo sau khi làm xong, theo tham số `xong` trên URL. / [EN] Success notices, keyed by the `xong` URL param. */
export const TEACHER_DONE: Record<string, string> = {
  "ho-so": "Đã lưu hồ sơ.",
  "khong-doi": "Không có gì thay đổi.",
  "bang-cap": "Đã thêm bằng cấp.",
  "xoa-bang-cap": "Đã xóa bằng cấp.",
  "hop-dong": "Đã lưu hợp đồng.",
  luong: "Đã lưu mức lương.",
  "nghi-viec": "Đã chuyển sang “Đã nghỉ việc”. Tài khoản GV đã bị vô hiệu và đăng xuất.",
  "quay-lai": "GV đã quay lại dạy. Tài khoản đã mở lại.",
  "tao-ho-so": "Đã tạo hồ sơ GV. Bổ sung chuyên môn, bằng cấp và hợp đồng bên dưới.",
};
