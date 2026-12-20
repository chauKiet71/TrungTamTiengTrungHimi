/**
 * [VI] Chữ và hằng số của thông báo trong tài khoản (G2-13): đường dẫn trang, nhãn loại, số trên chuông, giờ tương đối
 *      theo giờ Việt Nam, lời báo sau khi đánh dấu đã đọc.
 * [EN] Copy and constants for in-app notifications (G2-13): page path, kind labels, the bell count, relative time in
 *      Vietnam time, and the notice after marking everything read.
 * @req 3K, I.4, 10
 */
import type { NotificationKindId } from "@ttt/domain/notifications";

/** [VI] Trang danh sách thông báo. / [EN] The notifications page. */
export const NOTIFICATIONS_PAGE = "/thong-bao";

/** [VI] Nhãn ngắn của từng loại. / [EN] Short label per kind. */
export const KIND_LABEL: Record<NotificationKindId, string> = {
  TUITION_REMINDER: "Nhắc học phí",
  TUITION_OVERDUE: "Quá hạn học phí",
  BANK_ACCOUNT_CHANGED: "Bảo mật",
  AVATAR_APPROVED: "Ảnh đại diện",
  AVATAR_REJECTED: "Ảnh đại diện",
  PAYMENT_RECEIVED: "Đã nhận học phí",
  SCHEDULE_CHANGED: "Đổi lịch học",
  HOLIDAY_ADDED: "Ngày nghỉ",
  GENERAL: "Thông báo",
  CHAT_MESSAGE: "Tin nhắn",
};

/** [VI] Lời báo sau thao tác (`?xong=`). / [EN] Notices after an action (`?xong=`). */
export const NOTIFICATIONS_DONE: Record<string, string> = {
  "da-doc": "Đã đánh dấu đọc tất cả thông báo.",
};

/**
 * [VI] Số hiện trên chuông: không hiện khi 0, quá 99 thì "99+".
 * [EN] The bell count: hidden at 0, "99+" above 99.
 * @req 3K
 */
export function unreadBadge(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

/**
 * [VI] Nhãn đọc màn hình cho chuông. / [EN] Screen-reader label for the bell.
 * @req 3K, 10
 */
export function bellLabel(count: number): string {
  return count > 0 ? `Thông báo, ${String(count)} chưa đọc` : "Thông báo";
}

const VN_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const VN_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * [VI] Giờ tương đối dễ đọc: "Vừa xong", "5 phút trước", "3 giờ trước", "Hôm qua 08:00", "15/12 08:00", năm khác thì
 *      thêm năm. Tính ngày theo giờ Việt Nam.
 * [EN] Friendly relative time: "just now", "5 minutes ago", "3 hours ago", "yesterday 08:00", "15/12 08:00", adding the
 *      year when it differs. Days follow Vietnam time.
 * @req 3K
 */
export function timeAgo(at: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${String(minutes)} phút trước`;
  const [day, today] = [VN_DAY.format(at), VN_DAY.format(now)];
  if (day === today) return `${String(Math.floor(minutes / 60))} giờ trước`;
  const time = VN_TIME.format(at);
  const yesterday = VN_DAY.format(new Date(now.getTime() - 86_400_000));
  if (day === yesterday) return `Hôm qua ${time}`;
  const [year, month, date] = day.split("-");
  const sameYear = year === today.slice(0, 4);
  return `${date ?? ""}/${month ?? ""}${sameYear ? "" : `/${year ?? ""}`} ${time}`;
}
