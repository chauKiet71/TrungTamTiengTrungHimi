/**
 * [VI] Chat trong phòng học trực tuyến phía trình duyệt (4P, 6, G4-05): đọc tin máy chủ phát qua LiveKit (chủ đề
 *      "chat"), bỏ gói sai dạng, bỏ tin trùng (người gửi nhận cả kết quả action lẫn tin phát lại), giữ 200 tin gần nhất.
 *      Thuần, có test riêng. Nội dung đã được máy chủ che liên lạc trước khi phát.
 * [EN] In-room chat on the browser side (4P, 6, G4-05): reads messages the server broadcasts through LiveKit (topic
 *      "chat"), drops malformed packets and duplicates (the sender gets both the action result and the broadcast),
 *      keeps the last 200. Pure, tested on its own. Contacts are masked by the server before broadcasting.
 * @req 4P, 6
 */

/** [VI] Chủ đề dữ liệu của chat, khớp module calls. / [EN] The chat data topic, mirroring calls. */
export const CHAT_TOPIC = "chat";

/** [VI] Số tin giữ trên màn hình. / [EN] Messages kept on screen. */
export const CHAT_KEEP = 200;

/** [VI] Tin dài tối đa, khớp module calls. / [EN] Longest message, mirroring calls. */
export const CHAT_MAX_LENGTH = 500;

/** [VI] Một tin chat. / [EN] One chat message. */
export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  host: boolean;
  text: string;
  at: string;
}

/** [VI] Câu báo cho người gửi khi tin bị che (mục 6.5). / [EN] The sender's notice when masked (section 6.5). */
export const CHAT_MASKED_NOTICE = "Hệ thống đã ẩn thông tin liên lạc theo quy định của trung tâm.";

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

/**
 * [VI] Đọc một gói dữ liệu LiveKit thành tin chat; sai chủ đề hay sai dạng thì null.
 * [EN] Reads one LiveKit data packet as a chat message; wrong topic or shape gives null.
 * @req 4P
 */
export function parseChatPacket(
  payload: Uint8Array,
  topic: string | undefined,
): ChatMessage | null {
  if (topic !== CHAT_TOPIC) return null;
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(payload));
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (
    !isText(row.id, 64) ||
    !isText(row.userId, 64) ||
    !isText(row.name, 200) ||
    typeof row.host !== "boolean" ||
    !isText(row.text, CHAT_MAX_LENGTH) ||
    !isText(row.at, 40)
  ) {
    return null;
  }
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    host: row.host,
    text: row.text,
    at: row.at,
  };
}

/**
 * [VI] Thêm tin vào danh sách: bỏ tin trùng mã, xếp theo giờ, giữ 200 tin cuối.
 * [EN] Adds a message: drops duplicate ids, keeps time order, keeps the last 200.
 * @req 4P
 */
export function appendChat(list: readonly ChatMessage[], message: ChatMessage): ChatMessage[] {
  if (list.some((row) => row.id === message.id)) return [...list];
  const next = [...list, message].sort((a, b) => a.at.localeCompare(b.at));
  return next.slice(-CHAT_KEEP);
}
