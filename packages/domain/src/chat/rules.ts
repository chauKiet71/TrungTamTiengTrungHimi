/**
 * [VI] Luật chat thuần (mục 4O, 6.5, G3-07), không đụng DB: giới hạn, kiểm nội dung tin, lý do không gửi được, câu
 *      hiển thị (cảnh báo che, tin đã thu hồi), xem trước tin cuối, ai được gửi vào loại cuộc trò chuyện nào.
 * [EN] Pure chat rules (section 4O, 6.5, G3-07), no DB: limits, message text checks, why sending is blocked, display
 *      wording (masking warning, recalled message), last-message previews, who may post in which conversation kind.
 * @req 4O, 6.5
 */

/** [VI] Loại cuộc trò chuyện. / [EN] Conversation kind. */
export type ConversationKindId = "DIRECT" | "CLASS" | "CENTER";

/** [VI] Cờ của tin (mục 6.5). / [EN] Message flags (section 6.5). */
export type MessageFlagId =
  "PHONE_MASKED" | "CONTACT_MASKED" | "SUSPICIOUS" | "OCR_HIT" | "RECALLED";

/** [VI] Giới hạn chat. / [EN] Chat limits. */
export const CHAT_LIMITS = {
  /** [VI] Số ký tự tối đa một tin. / [EN] Max characters per message. */
  bodyMax: 2000,
  /** [VI] Số tin mỗi lần tải. / [EN] Messages per page. */
  pageSize: 40,
  /** [VI] Số cuộc trò chuyện tối đa trong danh sách. / [EN] Max conversations listed. */
  listSize: 60,
  /** [VI] Ghép nhiều tin: số tin và khung phút (mục 6.3.4). / [EN] Multi-message join: count and window (6.3.4). */
  joinCount: 5,
  joinWindowMinutes: 10,
  /** [VI] Tự thu hồi tin của mình trong số giờ này. / [EN] Own messages can be recalled within these hours. */
  ownRecallHours: 24,
  /** [VI] Độ dài lý do thu hồi hộ. / [EN] Max length of an admin recall reason. */
  reasonMax: 300,
  /** [VI] Lý do thu hồi hộ tối thiểu. / [EN] Min length of an admin recall reason. */
  reasonMin: 5,
} as const;

/** [VI] Câu cảnh báo cho người gửi khi tin bị che (mục 6.5). / [EN] Sender warning when a message is masked (6.5). */
export const CHAT_WARNING = "Hệ thống đã ẩn thông tin liên lạc theo quy định của trung tâm.";

/** [VI] Câu thay cho tin đã thu hồi. / [EN] Text shown instead of a recalled message. */
export const RECALLED_TEXT = "Tin nhắn đã được thu hồi";

/** [VI] Tên hiển thị của hộp thư Trung tâm. / [EN] Display name of the centre inbox. */
export const CENTER_TITLE = "Trung tâm";

/** [VI] Kết quả đọc nội dung tin. / [EN] Result of reading message text. */
export type BodyParse = { ok: true; text: string } | { ok: false; issue: "empty" | "tooLong" };

/**
 * [VI] Đọc nội dung tin: bỏ khoảng trắng hai đầu, gộp xuống dòng quá 2 lần, không rỗng, không quá 2000 ký tự.
 * [EN] Reads message text: trims, collapses more than two blank lines, rejects empty and over-2000-character text.
 * @req 4O
 */
export function parseMessageBody(raw: unknown): BodyParse {
  if (typeof raw !== "string") return { ok: false, issue: "empty" };
  const text = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length === 0) return { ok: false, issue: "empty" };
  if (Array.from(text).length > CHAT_LIMITS.bodyMax) return { ok: false, issue: "tooLong" };
  return { ok: true, text };
}

/** [VI] Vì sao không gửi được. / [EN] Why a message cannot be sent. */
export type SendBlocker =
  | "notMember"
  | "readOnly"
  | "notFriends"
  | "ageRestricted"
  | "blocked"
  | "inactive"
  | "suspended"
  | "textOnly";

/** [VI] Câu giải thích từng lý do. / [EN] Wording per blocker. */
export const SEND_BLOCKER_TEXT: Record<SendBlocker, string> = {
  notMember: "Bạn không ở trong cuộc trò chuyện này.",
  readOnly: "Cuộc trò chuyện chỉ còn để đọc.",
  notFriends: "Hai bạn không còn là bạn bè. Muốn nhắn lại phải kết bạn lại khi còn chung lớp.",
  ageRestricted:
    "Theo quy định của trung tâm, GV không nhắn riêng với HV nhỏ tuổi. Hãy dùng nhóm chat lớp hoặc hộp thư Trung tâm.",
  blocked: "Không nhắn được cho người này.",
  inactive: "Tài khoản bên kia không còn hoạt động, cuộc trò chuyện chỉ còn để đọc.",
  suspended: "Tài khoản của bạn đang bị tạm khóa chat.",
  textOnly: "Ở đây chỉ gửi được tin văn bản.",
};

/** [VI] Dữ kiện chat 1-1. / [EN] 1-1 chat facts. */
export interface DirectFacts {
  friends: boolean;
  blocked: boolean;
  ageRestricted: boolean;
  otherActive: boolean;
}

/**
 * [VI] Lý do không gửi được tin 1-1, theo thứ tự hiển thị; null là gửi được. Lớp kết thúc không ảnh hưởng chat 1-1.
 * [EN] Why a 1-1 message is blocked, in display order; null means allowed. Classes ending do not affect 1-1 chat.
 * @req 4N, 4O, 5
 */
export function directBlocker(facts: DirectFacts): SendBlocker | null {
  if (!facts.otherActive) return "inactive";
  if (facts.blocked) return "blocked";
  if (!facts.friends) return "notFriends";
  if (facts.ageRestricted) return "ageRestricted";
  return null;
}

/** [VI] Một tin để làm xem trước. / [EN] A message for previews. */
export interface PreviewSource {
  kind: "TEXT" | "IMAGE" | "FILE";
  body: string;
  recalledAt: Date | null;
}

/**
 * [VI] Dòng xem trước tin cuối trong danh sách (tối đa 80 ký tự, đã che, thu hồi thì câu thu hồi).
 * [EN] The last-message preview in the list (max 80 characters, masked, recalled wording when recalled).
 * @req 4O
 */
export function previewOf(message: PreviewSource | null): string {
  if (!message) return "Chưa có tin nhắn";
  if (message.recalledAt) return RECALLED_TEXT;
  if (message.kind === "IMAGE") return "[Hình ảnh]";
  if (message.kind === "FILE") return "[Tệp đính kèm]";
  const flat = message.body.replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  return chars.length > 80 ? `${chars.slice(0, 79).join("")}…` : flat;
}

/**
 * [VI] Tin có bị che thông tin liên lạc (để hiện cảnh báo cho người gửi). / [EN] Whether contact details were masked.
 * @req 6.5
 */
export function wasMasked(flags: readonly MessageFlagId[]): boolean {
  return flags.includes("PHONE_MASKED") || flags.includes("CONTACT_MASKED");
}

/**
 * [VI] Gộp cờ không trùng, theo thứ tự mục 6.5. / [EN] Merges flags without duplicates, in section 6.5 order.
 * @req 6.5
 */
export function mergeFlags(...lists: readonly (readonly MessageFlagId[])[]): MessageFlagId[] {
  const order: MessageFlagId[] = [
    "PHONE_MASKED",
    "CONTACT_MASKED",
    "SUSPICIOUS",
    "OCR_HIT",
    "RECALLED",
  ];
  const seen = new Set(lists.flat());
  return order.filter((flag) => seen.has(flag));
}

/**
 * [VI] Tự thu hồi còn trong hạn 24 giờ không. / [EN] Whether an own recall is still within 24 hours.
 * @req 4O
 */
export function ownRecallOpen(sentAt: Date, now: Date): boolean {
  return now.getTime() - sentAt.getTime() <= CHAT_LIMITS.ownRecallHours * 60 * 60 * 1000;
}

/**
 * [VI] Đọc lý do thu hồi hộ (5–300 ký tự), sai thì null. / [EN] Parses an admin recall reason (5–300 chars).
 * @req 4O, 7
 */
export function parseRecallReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\s+/g, " ").trim();
  return text.length >= CHAT_LIMITS.reasonMin && text.length <= CHAT_LIMITS.reasonMax ? text : null;
}
