/**
 * [VI] Chữ và hằng số của Tin nhắn, Bạn bè và Giám sát chat (G3-14): đường dẫn trang, nhãn loại cuộc trò chuyện, nhãn
 *      cờ, câu báo lỗi khi gửi / thu hồi / kết bạn, lời báo sau thao tác, giờ ngắn trong danh sách theo giờ Việt Nam.
 * [EN] Copy and constants for Messages, Friends and Chat oversight (G3-14): page paths, conversation kind labels, flag
 *      labels, failure wording for send / recall / friend actions, notices after actions, and short list times in
 *      Vietnam time.
 * @req 4N, 4O, 6.5, 10
 */
import {
  SEND_BLOCKER_TEXT,
  type ConversationKindId,
  type MessageFlagId,
  type SendBlocker,
} from "@ttt/domain/chat/client";
import { FRIEND_BLOCKER_TEXT, type FriendBlocker } from "@ttt/domain/friendships/client";

/** [VI] Trang danh sách tin nhắn. / [EN] The messages list page. */
export const CHAT_PAGE = "/tin-nhan";
/** [VI] Trang Bạn bè của GV/HV. / [EN] The teacher/student friends page. */
export const FRIENDS_PAGE = "/ban-be";
/** [VI] Trang giám sát chat của Chủ TT. / [EN] The owner's chat oversight page. */
export const OVERSIGHT_PAGE = "/quan-tri/giam-sat-chat";
/** [VI] Trang quan hệ bạn bè của Chủ TT. / [EN] The owner's friendships page. */
export const FRIENDSHIP_ADMIN_PAGE = "/quan-tri/ban-be";

/**
 * [VI] Đường dẫn một cuộc trò chuyện. / [EN] Path of one conversation.
 * @req 4O
 */
export function chatHref(conversationId: string): string {
  return `${CHAT_PAGE}/${conversationId}`;
}

/**
 * [VI] Đường dẫn mở tệp đính kèm (qua máy chủ, chuyển sang link tạm). / [EN] Path that opens an attachment (via the
 *      server, which redirects to a short-lived link).
 * @req 4O
 */
export function attachmentHref(messageId: string): string {
  return `${CHAT_PAGE}/tep/${messageId}`;
}

/**
 * [VI] Đường dẫn Chủ TT đọc một cuộc trò chuyện (có audit). / [EN] Path where the owner reads a conversation (audited).
 * @req 6.5
 */
export function oversightHref(conversationId: string): string {
  return `${OVERSIGHT_PAGE}/${conversationId}`;
}

/**
 * [VI] Nhãn đọc màn hình cho nút Tin nhắn. / [EN] Screen-reader label for the Messages button.
 * @req 4O, 10
 */
export function chatButtonLabel(count: number): string {
  return count > 0 ? `Tin nhắn, ${String(count)} chưa đọc` : "Tin nhắn";
}

/** [VI] Nhãn loại cuộc trò chuyện. / [EN] Conversation kind labels. */
export const CONVERSATION_KIND_LABEL: Record<ConversationKindId, string> = {
  DIRECT: "Bạn bè",
  CLASS: "Nhóm lớp",
  CENTER: "Hộp thư Trung tâm",
};

/** [VI] Nhãn cờ của tin (mục 6.5). / [EN] Message flag labels (section 6.5). */
export const FLAG_LABEL: Record<MessageFlagId, string> = {
  PHONE_MASKED: "Che số điện thoại",
  CONTACT_MASKED: "Che liên lạc",
  SUSPICIOUS: "Nghi lách luật",
  OCR_HIT: "Liên lạc trong ảnh/tệp",
  RECALLED: "Đã thu hồi",
};

/** [VI] Lý do gửi không được (văn bản hoặc tệp). / [EN] Why a send failed (text or file). */
export type SendFailure =
  | SendBlocker
  | "notFound"
  | "empty"
  | "tooLong"
  | "file_missing"
  | "file_too_large"
  | "file_type"
  | "unavailable";

const SEND_FAILURE_EXTRA: Record<Exclude<SendFailure, SendBlocker>, string> = {
  notFound: "Không tìm thấy cuộc trò chuyện này.",
  empty: "Hãy nhập nội dung tin nhắn.",
  tooLong: "Tin nhắn dài quá 2.000 ký tự. Hãy chia thành nhiều tin.",
  file_missing: "Hãy chọn một tệp để gửi.",
  file_too_large: "Tệp lớn hơn 20 MB. Hãy chọn tệp nhỏ hơn.",
  file_type: "Chỉ gửi được ảnh, PDF, Word, Excel, PowerPoint hoặc âm thanh.",
  unavailable: "Chưa gửi được, hãy thử lại sau ít phút.",
};

/**
 * [VI] Câu giải thích khi gửi không được. / [EN] Wording when a send fails.
 * @req 4O
 */
export function sendFailureText(reason: SendFailure): string {
  return reason in SEND_BLOCKER_TEXT
    ? SEND_BLOCKER_TEXT[reason as SendBlocker]
    : SEND_FAILURE_EXTRA[reason as Exclude<SendFailure, SendBlocker>];
}

/** [VI] Lý do thu hồi không được. / [EN] Why a recall failed. */
export type RecallFailure =
  "notFound" | "notPermitted" | "tooLate" | "reasonRequired" | "alreadyRecalled" | "unavailable";

/** [VI] Câu giải thích khi thu hồi không được. / [EN] Wording when a recall fails. */
export const RECALL_FAILURE_TEXT: Record<RecallFailure, string> = {
  notFound: "Không tìm thấy tin nhắn này.",
  notPermitted: "Bạn không thu hồi được tin nhắn này.",
  tooLate: "Chỉ thu hồi được tin của mình trong 24 giờ sau khi gửi.",
  reasonRequired: "Hãy ghi lý do thu hồi (5–300 ký tự).",
  alreadyRecalled: "Tin nhắn này đã được thu hồi.",
  unavailable: "Chưa thu hồi được, hãy thử lại sau ít phút.",
};

/** [VI] Lý do mở cuộc trò chuyện không được (`?loi=`). / [EN] Why opening a chat failed (`?loi=`). */
export type OpenFailure = SendBlocker | "notFound" | "notPermitted" | "unavailable";

/**
 * [VI] Câu giải thích khi không mở được cuộc trò chuyện. / [EN] Wording when a chat cannot be opened.
 * @req 4N, 4O
 */
export function openFailureText(reason: string | undefined): string | null {
  if (!reason) return null;
  if (reason in SEND_BLOCKER_TEXT) return SEND_BLOCKER_TEXT[reason as SendBlocker];
  if (reason === "notPermitted") return "Bạn chưa được mở cuộc trò chuyện này.";
  if (reason === "notFound") return "Không tìm thấy người hoặc cuộc trò chuyện này.";
  return "Chưa mở được tin nhắn, hãy thử lại sau ít phút.";
}

/** [VI] Lời báo sau thao tác ở trang Bạn bè (`?xong=`). / [EN] Notices after friends-page actions (`?xong=`). */
export const FRIENDS_DONE: Record<string, string> = {
  "da-gui": "Đã gửi lời mời kết bạn.",
  "thanh-ban": "Hai bạn đã thành bạn bè. Giờ có thể nhắn tin riêng.",
  "da-tu-choi": "Đã từ chối lời mời.",
  "da-huy-loi-moi": "Đã hủy lời mời kết bạn.",
  "da-huy-ket-ban": "Đã hủy kết bạn. Cuộc trò chuyện cũ chỉ còn để đọc.",
  "da-chan": "Đã chặn. Người này không nhắn và không mời kết bạn với bạn được nữa.",
  "da-bo-chan": "Đã bỏ chặn.",
};

/** [VI] Lý do thao tác bạn bè không được. / [EN] Why a friend action failed. */
export type FriendFailure =
  FriendBlocker | "notFound" | "notPermitted" | "pending" | "gone" | "unavailable";

/**
 * [VI] Câu giải thích khi thao tác bạn bè không được. / [EN] Wording when a friend action fails.
 * @req 4N
 */
export function friendFailureText(reason: string | undefined): string | null {
  if (!reason) return null;
  if (reason in FRIEND_BLOCKER_TEXT) return FRIEND_BLOCKER_TEXT[reason as FriendBlocker];
  const extra: Record<string, string> = {
    notFound: "Không tìm thấy người hoặc lời mời này.",
    notPermitted: "Bạn chưa được làm việc này.",
    pending: "Lời mời đang chờ người kia trả lời.",
    gone: "Lời mời hoặc quan hệ này đã thay đổi. Hãy tải lại trang.",
  };
  return extra[reason] ?? "Chưa làm được, hãy thử lại sau ít phút.";
}

/** [VI] Lời báo sau thao tác giám sát (`?xong=`). / [EN] Notices after oversight actions (`?xong=`). */
export const OVERSIGHT_DONE: Record<string, string> = {
  "da-thu-hoi": "Đã thu hồi tin nhắn. Người nhận chỉ còn thấy câu thu hồi.",
  "da-khoa": "Đã tạm khóa chat và báo cho người bị khóa.",
  "da-mo-khoa": "Đã mở lại chat và báo cho người được mở.",
  "da-huy-ban": "Đã hủy quan hệ bạn bè. Cuộc trò chuyện 1-1 chỉ còn để đọc.",
  "da-luu-tuoi": "Đã lưu ngưỡng tuổi mới.",
  "da-hien-tep": "Đã cho hiện tệp. Mọi người trong cuộc trò chuyện mở được tệp này.",
};

/**
 * [VI] Câu hiện thay tệp chưa mở được (G5-04). / [EN] Wording shown instead of a file that cannot open yet (G5-04).
 * @req 6.3.6
 */
export const FILE_STATE_TEXT: Record<"checking" | "held", string> = {
  checking: "Đang kiểm tra tệp…",
  held: "Tệp đang chờ Chủ trung tâm duyệt",
};

/** [VI] Câu lỗi khi tạm khóa / mở khóa không được. / [EN] Wording when a suspension action fails. */
export const SUSPEND_FAILURE_TEXT: Record<string, string> = {
  notPermitted: "Chỉ Chủ TT tạm khóa hoặc mở khóa chat được.",
  notFound: "Không tìm thấy người này hoặc họ không bị khóa.",
  isAdmin: "Không tạm khóa chat của tài khoản quản trị.",
  fileNotHeld: "Tệp này không còn chờ duyệt.",
  days: "Hãy chọn thời gian khóa.",
  reasonRequired: "Hãy ghi lý do (5–300 ký tự).",
  unavailable: "Chưa làm được, hãy thử lại sau ít phút.",
};

/** [VI] Nhãn số ngày khóa (0 = đến khi mở lại). / [EN] Suspension length labels (0 = until lifted). */
export const SUSPEND_DAY_LABEL: Record<number, string> = {
  1: "1 ngày",
  3: "3 ngày",
  7: "7 ngày",
  30: "30 ngày",
  0: "Đến khi Chủ TT mở lại",
};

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
 * [VI] Giờ ngắn trong danh sách cuộc trò chuyện: hôm nay "08:30", hôm qua "Hôm qua", cùng năm "15/12", khác năm
 *      "15/12/2025". Tính ngày theo giờ Việt Nam.
 * [EN] Short time in the conversation list: today "08:30", yesterday "Hôm qua", same year "15/12", other years
 *      "15/12/2025". Days follow Vietnam time.
 * @req 4O
 */
export function listTime(at: Date, now: Date): string {
  const [day, today] = [VN_DAY.format(at), VN_DAY.format(now)];
  if (day === today) return VN_TIME.format(at);
  if (day === VN_DAY.format(new Date(now.getTime() - 86_400_000))) return "Hôm qua";
  const [year, month, date] = day.split("-");
  return `${date ?? ""}/${month ?? ""}${year === today.slice(0, 4) ? "" : `/${year ?? ""}`}`;
}

/**
 * [VI] Giờ "HH:mm" theo giờ Việt Nam dưới mỗi tin. / [EN] "HH:mm" in Vietnam time under each message.
 * @req 4O
 */
export function messageTime(at: Date): string {
  return VN_TIME.format(at);
}

/**
 * [VI] Dòng ngày ngăn cách trong khung chat: "Hôm nay", "Hôm qua" hoặc "dd/mm/yyyy".
 * [EN] The day separator in the chat frame: "Hôm nay", "Hôm qua" or "dd/mm/yyyy".
 * @req 4O
 */
export function dayLabel(at: Date, now: Date): string {
  const [day, today] = [VN_DAY.format(at), VN_DAY.format(now)];
  if (day === today) return "Hôm nay";
  if (day === VN_DAY.format(new Date(now.getTime() - 86_400_000))) return "Hôm qua";
  const [year, month, date] = day.split("-");
  return `${date ?? ""}/${month ?? ""}/${year ?? ""}`;
}

/**
 * [VI] Khóa ngày (yyyy-mm-dd giờ VN) để gom tin theo ngày. / [EN] Day key (yyyy-mm-dd, Vietnam time) for grouping.
 * @req 4O
 */
export function dayKey(at: Date): string {
  return VN_DAY.format(at);
}
