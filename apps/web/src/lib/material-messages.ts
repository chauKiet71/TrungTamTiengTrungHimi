/**
 * [VI] Chữ của tài liệu học tập (3H, G2-08): đường dẫn trang tài liệu, nhãn loại file, dung lượng "1,5 MB", lời báo
 *      khi tải lên/xóa không được và khi xong, ghi chú lớp đã kết thúc. Thuần, không đụng máy chủ, có test riêng.
 * [EN] Learning-material copy (3H, G2-08): links to the materials pages, file-type labels, sizes like "1,5 MB",
 *      failure and success notices, the ended-class note. Pure, no server access, tested on its own.
 * @req 3H, 5
 */
import type { MaterialAccess, MaterialKind } from "@ttt/domain/materials/client";
import type { Tone } from "@ttt/ui";
import type { Notice } from "./auth-messages";

/** [VI] Trang tổng hợp tài liệu. / [EN] The materials overview page. */
export const MATERIALS_PAGE = "/tai-lieu";

/**
 * [VI] Đường dẫn trang tài liệu của một lớp, kèm lời báo `xong` nếu có. / [EN] Link to a class's materials page.
 * @req 3H
 */
export function classMaterialsHref(classId: string, done?: string): string {
  const base = `${MATERIALS_PAGE}/${classId}`;
  return done ? `${base}?xong=${done}` : base;
}

/** [VI] Nhãn và màu theo nhóm file. / [EN] Label and tone per file group. */
export const KIND_LOOK: Readonly<Record<MaterialKind, { label: string; tone: Tone }>> = {
  pdf: { label: "PDF", tone: "danger" },
  image: { label: "Ảnh", tone: "info" },
  doc: { label: "Word", tone: "info" },
  sheet: { label: "Excel", tone: "success" },
  slides: { label: "PowerPoint", tone: "warning" },
  audio: { label: "Âm thanh", tone: "brand" },
};

/**
 * [VI] Dung lượng dễ đọc: "820 KB", "1,5 MB". / [EN] Human-readable size: "820 KB", "1,5 MB".
 * @req 3H
 */
export function sizeText(bytes: number): string {
  if (bytes < 1024 * 1024) return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** [VI] "dd/mm/yyyy" của một ngày lịch (Date 00:00 UTC). / [EN] "dd/mm/yyyy" of a calendar day. */
function dayText(day: Date): string {
  const [year, month, date] = day.toISOString().slice(0, 10).split("-");
  return `${date ?? ""}/${month ?? ""}/${year ?? ""}`;
}

/**
 * [VI] Ghi chú về trạng thái lớp trên trang tài liệu, null khi lớp đang mở.
 * [EN] A note on the class state for the materials page; null while the class is open.
 * @req 5
 */
export function accessNote(access: MaterialAccess, readableUntil: Date | null): string | null {
  if (access === "open") return null;
  if (access === "readonly") {
    return readableUntil
      ? `Lớp đã kết thúc. Tài liệu còn xem được đến hết ngày ${dayText(readableUntil)}.`
      : "Lớp đã kết thúc. Tài liệu chỉ còn xem được.";
  }
  return "Lớp đã kết thúc quá 90 ngày hoặc đã hủy. Học viên và giáo viên không còn xem được tài liệu.";
}

/** [VI] Lý do thao tác tài liệu không được (phía giao diện). / [EN] Material failure reasons (UI side). */
export type MaterialFailureReason =
  | "forbidden"
  | "not_found"
  | "closed"
  | "invalid"
  | "file_missing"
  | "file_too_large"
  | "file_type"
  | "unavailable";

/**
 * [VI] Lời báo khi thao tác tài liệu không được. / [EN] Notice when a material action fails.
 * @req 3H
 */
export function noticeForMaterialFailure(reason: MaterialFailureReason): Notice {
  switch (reason) {
    case "file_missing":
      return { tone: "warning", title: "Chưa chọn file." };
    case "file_too_large":
      return { tone: "warning", title: "File quá lớn.", body: "Chọn file tối đa 20 MB." };
    case "file_type":
      return {
        tone: "warning",
        title: "File không đúng loại.",
        body: "Nhận PDF, ảnh JPG/PNG/WebP, Word, Excel, PowerPoint, âm thanh MP3/M4A.",
      };
    case "invalid":
      return { tone: "warning", title: "Kiểm tra lại các ô được đánh dấu." };
    case "closed":
      return {
        tone: "warning",
        title: "Lớp đã kết thúc.",
        body: "Không tải thêm tài liệu cho lớp đã kết thúc hoặc đã hủy.",
      };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền làm việc này." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy tài liệu.",
        body: "Có thể tài liệu vừa bị xóa. Tải lại trang để xem danh sách mới.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Hệ thống đang bận.",
        body: "Chưa lưu được. Thử lại sau ít phút.",
      };
  }
}

/** [VI] Lỗi từng ô. / [EN] Per-field errors. */
export const MATERIAL_FIELD_ERROR = {
  title: { required: "Nhập tên tài liệu.", too_long: "Tên tối đa 120 ký tự." },
  description: { required: "Nhập mô tả.", too_long: "Mô tả tối đa 500 ký tự." },
} as const;

/** [VI] Lời báo khi xong (tham số `xong`). / [EN] Success notices (`xong` param). */
export const MATERIAL_DONE: Readonly<Record<string, string>> = {
  "tai-len": "Đã tải tài liệu lên lớp.",
  "tai-len-che":
    "Đã tải lên. Số điện thoại, email hoặc link liên lạc trong tên, mô tả đã được che.",
  xoa: "Đã xóa tài liệu.",
};
