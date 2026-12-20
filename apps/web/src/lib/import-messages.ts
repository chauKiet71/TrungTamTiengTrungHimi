/**
 * [VI] Chữ và hàm thuần cho trang "Nhập dữ liệu từ Excel" (mục I.2, G2-22): đường dẫn, đường dẫn file mẫu theo loại,
 *      nhãn trạng thái lô, nhãn kết quả từng dòng, lời báo sau thao tác, lời báo khi tải lên/nhập/hủy thất bại.
 * [EN] Copy and pure helpers for the "Import from Excel" page (section I.2, G2-22): links, template links per kind,
 *      batch status labels, row outcome labels, success notices, and upload/commit/undo failure notices.
 * @req I.2, 10
 */
import type { ImportKindId, ImportStatusId, RowOutcome } from "@ttt/domain/imports/client";
import type { Notice } from "./auth-messages";
import { vnClock, vnDay } from "./schedule-messages";

/** [VI] Trang nhập dữ liệu. / [EN] The import page. */
export const IMPORTS_PAGE = "/quan-tri/nhap-du-lieu";

/** [VI] Đoạn đường dẫn của từng loại (file mẫu). / [EN] URL slug per kind (templates). */
export const KIND_SLUG: Record<ImportKindId, string> = {
  STUDENTS: "hoc-vien",
  TEACHERS: "giao-vien",
  COURSES: "khoa-hoc",
  CLASSES: "lop-hoc",
  ENROLLMENTS: "ghi-danh",
  LEADS: "lead",
};

/**
 * [VI] Loại theo đoạn đường dẫn; lạ thì null. / [EN] The kind for a slug; unknown → null.
 * @req I.2
 */
export function kindOfSlug(slug: string): ImportKindId | null {
  const found = Object.entries(KIND_SLUG).find(([, value]) => value === slug);
  return found ? (found[0] as ImportKindId) : null;
}

/**
 * [VI] Đường dẫn tải file mẫu. / [EN] The template download link.
 * @req I.2
 */
export function templateHref(kind: ImportKindId): string {
  return `${IMPORTS_PAGE}/mau/${KIND_SLUG[kind]}`;
}

/**
 * [VI] Đường dẫn chi tiết lô, kèm lời báo nếu có. / [EN] A batch detail link with an optional notice.
 * @req I.2
 */
export function importHref(batchId: string, done?: string): string {
  return done ? `${IMPORTS_PAGE}/${batchId}?xong=${done}` : `${IMPORTS_PAGE}/${batchId}`;
}

/** [VI] Lời báo sau thao tác (`?xong=`). / [EN] Notices after an action (`?xong=`). */
export const IMPORTS_DONE: Record<string, string> = {
  "da-nhap":
    "Đã nhập xong. Tài khoản mới ở trạng thái chưa kích hoạt: cấp mật khẩu đầu bằng nút Đặt lại mật khẩu.",
  "da-huy": "Đã hủy lô nhập. Dữ liệu của lô đã được xóa hoặc trả về như cũ.",
};

/** [VI] Nhãn và màu của trạng thái lô. / [EN] Batch status label and tone. */
export const IMPORT_STATUS: Record<
  ImportStatusId,
  { label: string; tone: "info" | "success" | "neutral" }
> = {
  PREVIEW: { label: "Chờ xác nhận", tone: "info" },
  COMMITTED: { label: "Đã nhập", tone: "success" },
  UNDONE: { label: "Đã hủy", tone: "neutral" },
};

/** [VI] Nhãn và màu của kết quả từng dòng. / [EN] Row outcome label and tone. */
export const ROW_OUTCOME: Record<
  RowOutcome,
  { label: string; tone: "success" | "info" | "neutral" | "danger" }
> = {
  create: { label: "Tạo mới", tone: "success" },
  update: { label: "Cập nhật", tone: "info" },
  skip: { label: "Bỏ qua", tone: "neutral" },
  error: { label: "Lỗi", tone: "danger" },
};

/**
 * [VI] Thời điểm "19/12/2026 14:05" giờ Việt Nam. / [EN] A Vietnam-time "19/12/2026 14:05".
 * @req I.2
 */
export function importWhen(at: Date | string): string {
  const day = vnDay(at);
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)} ${vnClock(at)}`;
}

/**
 * [VI] Tóm tắt kết quả: "3 tạo mới · 1 cập nhật · 2 bỏ qua · 1 lỗi" (bỏ mục bằng 0). / [EN] A tally summary.
 * @req I.2
 */
export function tallyText(tally: {
  create: number;
  update: number;
  skip: number;
  error: number;
}): string {
  const parts = [
    [tally.create, "tạo mới"],
    [tally.update, "cập nhật"],
    [tally.skip, "bỏ qua"],
    [tally.error, "lỗi"],
  ] as const;
  const text = parts
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${String(count)} ${label}`)
    .join(" · ");
  return text || "Không có dòng nào";
}

/** [VI] Lý do tải lên thất bại. / [EN] Upload failure reasons. */
export type UploadFailureKey =
  | "forbidden"
  | "invalid_kind"
  | "no_file"
  | "too_large"
  | "not_xlsx"
  | "unreadable"
  | "empty"
  | "too_many_rows"
  | "wrong_template"
  | "unavailable";

/**
 * [VI] Lời báo khi tải file lên thất bại. `missing` là các cột bắt buộc còn thiếu.
 * [EN] Notice for a failed upload. `missing` lists the required columns that are absent.
 * @req I.2
 */
export function noticeForUploadFailure(
  reason: UploadFailureKey,
  missing: readonly string[] = [],
): Notice {
  switch (reason) {
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm và Giáo vụ nhập dữ liệu được." };
    case "invalid_kind":
      return { tone: "warning", title: "Hãy chọn loại dữ liệu cần nhập." };
    case "no_file":
      return { tone: "warning", title: "Hãy chọn file Excel cần nhập." };
    case "too_large":
      return {
        tone: "warning",
        title: "File lớn hơn 5 MB.",
        body: "Chia nhỏ file rồi nhập từng phần.",
      };
    case "not_xlsx":
      return {
        tone: "warning",
        title: "Chỉ nhận file .xlsx.",
        body: "Trong Excel chọn Lưu thành → Excel Workbook (.xlsx).",
      };
    case "unreadable":
      return {
        tone: "warning",
        title: "Không mở được file.",
        body: "File có thể bị hỏng hoặc có mật khẩu.",
      };
    case "empty":
      return {
        tone: "warning",
        title: "File chưa có dòng dữ liệu nào.",
        body: "Điền từ dòng 2 của trang Dữ liệu.",
      };
    case "too_many_rows":
      return {
        tone: "warning",
        title: "File có hơn 1000 dòng.",
        body: "Chia thành nhiều file nhỏ hơn.",
      };
    case "wrong_template":
      return {
        tone: "warning",
        title: "File không đúng mẫu.",
        body:
          missing.length > 0
            ? `Thiếu cột: ${missing.join(", ")}. Tải file mẫu và chép dữ liệu sang.`
            : undefined,
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa tải lên được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút.",
      };
  }
}

/** [VI] Lý do nhập hoặc hủy lô thất bại. / [EN] Commit or undo failure reasons. */
export type BatchFailureKey =
  | "forbidden"
  | "not_found"
  | "not_preview"
  | "file_missing"
  | "has_errors"
  | "not_undoable"
  | "in_use"
  | "unavailable";

/**
 * [VI] Lời báo khi nhập hoặc hủy lô thất bại. `rowNo` là dòng đang được dùng (khi hủy).
 * [EN] Notice for a failed commit or undo. `rowNo` is the row still in use (undo).
 * @req I.2
 */
export function noticeForBatchFailure(reason: BatchFailureKey, rowNo?: number | null): Notice {
  switch (reason) {
    case "forbidden":
      return { tone: "danger", title: "Chỉ Chủ trung tâm và Giáo vụ nhập dữ liệu được." };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy lô nhập.",
        body: "Tải lại trang rồi thử lại.",
      };
    case "not_preview":
      return {
        tone: "info",
        title: "Lô này đã được nhập hoặc đã hủy.",
        body: "Tải lại trang để xem trạng thái mới.",
      };
    case "file_missing":
      return {
        tone: "warning",
        title: "File của lô không còn.",
        body: "Tải file lên lại để nhập.",
      };
    case "has_errors":
      return {
        tone: "warning",
        title: "Còn dòng lỗi nên chưa nhập gì.",
        body: "Sửa các dòng báo lỗi trong file rồi tải lên lại.",
      };
    case "not_undoable":
      return {
        tone: "info",
        title: "Lô này không còn hủy được.",
        body: "Chỉ hủy được lô đã nhập trong 7 ngày.",
      };
    case "in_use":
      return {
        tone: "warning",
        title: "Dữ liệu của lô đã được dùng nên không hủy được.",
        body:
          rowNo != null
            ? `Dòng ${String(rowNo)} đã phát sinh dữ liệu (đã đăng nhập, xếp lớp, điểm danh hoặc đóng tiền). Sửa tay bản ghi đó.`
            : "Có bản ghi đã phát sinh dữ liệu (đã đăng nhập, xếp lớp, điểm danh hoặc đóng tiền). Sửa tay bản ghi đó.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa xong được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút.",
      };
  }
}
