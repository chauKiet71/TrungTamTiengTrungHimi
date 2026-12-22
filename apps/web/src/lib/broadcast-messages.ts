/**
 * [VI] Chữ và đường dẫn của trang "Gửi thông báo" (3K, G6-05): nhãn phạm vi, lỗi từng ô, lời báo khi không gửi được,
 *      câu "sẽ gửi cho bao nhiêu người", tên đích và số người đã đọc trong lịch sử.
 * [EN] Copy and paths for the "Send a notice" page (3K, G6-05): scope labels, field errors, failure notices, the
 *      "this goes to N people" sentence, target names and reader counts in the history.
 * @req 3K, 10
 */
import type { BroadcastFailureReason } from "@ttt/domain/notifications";
import {
  BROADCAST_LIMITS,
  type BroadcastErrors,
  type BroadcastScopeId,
} from "@ttt/domain/notifications/client";
import type { NoticeTone } from "@ttt/ui";

/** [VI] Trang gửi thông báo của admin. / [EN] The admin send page. */
export const BROADCAST_PAGE = "/quan-tri/thong-bao";

/**
 * [VI] Mở trang gửi với một lớp đã chọn sẵn. / [EN] Opens the send page with a class preselected.
 * @req 3K
 */
export function broadcastHref(classId: string): string {
  return `${BROADCAST_PAGE}?lop=${encodeURIComponent(classId)}`;
}

/**
 * [VI] Gọi tên lớp trong câu; tên đã bắt đầu bằng "Lớp" thì không lặp chữ "lớp".
 * [EN] A class name inside a sentence; names already starting with "Lớp" do not repeat the word.
 * @req 3K, 10
 */
export function classPhrase(name: string): string {
  return /^lớp\s/i.test(name) ? name : `lớp ${name}`;
}

/** [VI] Nhãn và giải thích từng phạm vi. / [EN] Label and explanation per scope. */
export const SCOPE_COPY: Record<BroadcastScopeId, { label: string; hint: string }> = {
  CENTER: { label: "Toàn trung tâm", hint: "Mọi người có tài khoản đang hoạt động" },
  CLASS: { label: "Một lớp", hint: "Học viên đang học và giáo viên của lớp" },
  PERSON: { label: "Một người", hint: "Tìm theo tên hoặc tên đăng nhập" },
};

/**
 * [VI] Chữ lỗi của từng ô. / [EN] Error text per field.
 * @req 3K, 10
 */
export function broadcastErrorTexts(errors: BroadcastErrors): {
  scope?: string;
  classId?: string;
  userId?: string;
  title?: string;
  body?: string;
} {
  return {
    ...(errors.scope ? { scope: "Chọn nơi nhận thông báo." } : {}),
    ...(errors.classId ? { classId: "Chọn lớp nhận thông báo." } : {}),
    ...(errors.userId ? { userId: "Tìm và chọn người nhận." } : {}),
    ...(errors.title
      ? {
          title:
            errors.title === "missing"
              ? "Nhập tiêu đề."
              : `Tiêu đề tối đa ${String(BROADCAST_LIMITS.title)} ký tự.`,
        }
      : {}),
    ...(errors.body
      ? {
          body:
            errors.body === "missing"
              ? "Nhập nội dung."
              : `Nội dung tối đa ${String(BROADCAST_LIMITS.body)} ký tự.`,
        }
      : {}),
  };
}

/** [VI] Lý do không gửi được (phía giao diện). / [EN] Failure reasons (UI side). */
export type BroadcastUiFailure = BroadcastFailureReason | "unavailable";

/**
 * [VI] Lời báo khi không gửi được. / [EN] The notice when sending fails.
 * @req 3K, 10
 */
export function noticeForBroadcastFailure(reason: BroadcastUiFailure): {
  tone: NoticeTone;
  title: string;
  body?: string;
} {
  switch (reason) {
    case "forbidden":
      return { tone: "warning", title: "Bạn không có quyền gửi thông báo." };
    case "invalid":
      return { tone: "warning", title: "Chưa gửi. Kiểm tra lại các ô bị đánh dấu đỏ." };
    case "class_not_found":
      return {
        tone: "warning",
        title: "Chưa gửi. Lớp này đã kết thúc hoặc bị hủy.",
        body: "Chọn lớp khác rồi gửi lại.",
      };
    case "person_not_found":
      return {
        tone: "warning",
        title: "Chưa gửi. Người này không còn dùng được tài khoản.",
        body: "Tài khoản đã bị khóa hoặc chưa kích hoạt. Chọn người khác.",
      };
    case "no_recipients":
      return {
        tone: "warning",
        title: "Chưa gửi. Không có ai để nhận.",
        body: "Lớp chưa có học viên hay giáo viên nào có tài khoản đang hoạt động.",
      };
    case "already_sent":
      return {
        tone: "warning",
        title: "Bản sửa này chưa được gửi.",
        body: "Thông báo trước đó đã gửi đi rồi (xem mục Đã gửi). Tải lại trang nếu muốn gửi thêm bản mới.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa rõ đã gửi hay chưa.",
        body: "Hệ thống đang bận. Bấm gửi lại sau ít phút; nếu lần trước đã đi rồi thì không bị gửi trùng.",
      };
  }
}

/**
 * [VI] Tên đích trong lịch sử. / [EN] The target name in the history.
 * @req 3K
 */
export function broadcastTargetText(scope: BroadcastScopeId, targetName: string | null): string {
  if (scope === "CENTER") return SCOPE_COPY.CENTER.label;
  return targetName ?? (scope === "CLASS" ? "Lớp đã xóa" : "Tài khoản đã xóa");
}

/**
 * [VI] Số người đã đọc trong lịch sử. / [EN] Reader count in the history.
 * @req 3K
 */
export function readText(read: number, recipients: number): string {
  if (read >= recipients) return recipients === 1 ? "Đã đọc" : "Mọi người đã đọc";
  return recipients === 1 ? "Chưa đọc" : `${String(read)}/${String(recipients)} người đã đọc`;
}
