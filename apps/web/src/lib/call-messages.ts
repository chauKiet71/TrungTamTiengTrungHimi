/**
 * [VI] Chữ của gọi video lớp (4P, G4-02..05): đường dẫn phòng học, lời báo vì sao chưa mở được, lời báo khi thao tác
 *      không được, tên vai trò. Thuần, không đụng máy chủ, có test riêng.
 * [EN] Class video call copy (4P, G4-02..05): the room link, why a call cannot open yet, failure notices, role names.
 *      Pure, no server access, tested on its own.
 * @req 4P
 */
import type { Notice } from "./auth-messages";
import { sessionHref, vnClock } from "./schedule-messages";

/** [VI] Lý do thất bại, khớp `CallFailureReason` của module calls. / [EN] Failure reasons, mirroring calls. */
export type CallFailureReason =
  | "not_found"
  | "forbidden"
  | "busy"
  | "not_open"
  | "not_student"
  | "empty_message"
  | "message_too_long"
  | "session_cancelled"
  | "class_closed"
  | "holiday"
  | "too_early"
  | "too_late"
  | "unavailable";

/**
 * [VI] Đường dẫn phòng học trực tuyến của một buổi. / [EN] Link to a session's online room.
 * @req 4P
 */
export function callRoomHref(sessionId: string): string {
  return `${sessionHref(sessionId)}/phong-hoc`;
}

/**
 * [VI] Một dòng giải thích vì sao chưa vào/mở được, cho thẻ trên trang buổi.
 * [EN] One line saying why the call is not available, for the session page card.
 * @req 4P, S
 */
export function callBlockLine(
  reason: CallFailureReason,
  window: { opensAt: Date | string; closesAt: Date | string },
): string {
  switch (reason) {
    case "too_early":
      return `Phòng học mở từ ${vnClock(window.opensAt)} (15 phút trước giờ học).`;
    case "too_late":
      return `Phòng học đã đóng lúc ${vnClock(window.closesAt)}.`;
    case "holiday":
      return "Hôm nay là ngày nghỉ của trung tâm, không mở phòng học.";
    case "session_cancelled":
      return "Buổi này đã nghỉ, không mở phòng học.";
    case "class_closed":
      return "Lớp không còn học, không mở phòng học.";
    case "busy":
      return "Đang có 2 lớp học trực tuyến cùng lúc, chưa mở thêm được. Thử lại sau ít phút.";
    case "not_open":
      return "Giáo viên chưa mở phòng học.";
    case "empty_message":
      return "Tin nhắn trống.";
    case "message_too_long":
      return "Tin nhắn dài quá 500 ký tự, chia nhỏ ra rồi gửi lại.";
    case "not_student":
      return "Chỉ điều khiển được học viên của buổi này.";
    case "forbidden":
    case "not_found":
      return "Bạn không vào được phòng học của buổi này.";
    case "unavailable":
      return "Chưa kết nối được máy chủ gọi video. Thử lại sau ít phút.";
  }
}

/**
 * [VI] Lời báo khi mở/vào/kết thúc không được. / [EN] Notice when opening, joining or ending fails.
 * @req 4P
 */
export function noticeForCallFailure(
  reason: CallFailureReason,
  window: { opensAt: Date | string; closesAt: Date | string },
): Notice {
  const tone = reason === "unavailable" || reason === "busy" ? "warning" : "danger";
  return { tone, title: "Chưa vào được phòng học", body: callBlockLine(reason, window) };
}

/** [VI] Lời báo xong việc, theo `xong=...`. / [EN] Success notices by `xong=...`. */
export const CALL_DONE: Readonly<Record<string, string>> = {
  "da-ket-thuc": "Đã kết thúc buổi học trực tuyến. Mọi người đã rời phòng.",
};
