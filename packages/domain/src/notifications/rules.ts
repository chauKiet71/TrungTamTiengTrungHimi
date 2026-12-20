/**
 * [VI] Luật thuần của thông báo trong tài khoản (G2-13): loại thông báo, giới hạn độ dài, kiểm đường dẫn chỉ trong app,
 *      cắt gọn tiêu đề/nội dung, gom người nhận trùng, con trỏ trang. Không chạm DB.
 * [EN] Pure rules for in-app notifications (G2-13): kinds, length limits, in-app-only links, title/body trimming,
 *      de-duplicated recipients and the page cursor. No DB access.
 * @req I.4, 3K
 */

/** [VI] Các loại thông báo (khớp enum `NotificationKind` trong DB). / [EN] Notification kinds (match the DB enum). */
export const NOTIFICATION_KINDS = [
  "TUITION_REMINDER",
  "TUITION_OVERDUE",
  "BANK_ACCOUNT_CHANGED",
  "AVATAR_APPROVED",
  "AVATAR_REJECTED",
  "PAYMENT_RECEIVED",
  "SCHEDULE_CHANGED",
  "HOLIDAY_ADDED",
  "GENERAL",
  // [VI] Chỉ dùng cho push tin chat (G4-06). / [EN] Only for chat message pushes (G4-06).
  "CHAT_MESSAGE",
] as const;

/** [VI] Một loại thông báo. / [EN] One notification kind. */
export type NotificationKindId = (typeof NOTIFICATION_KINDS)[number];

/** [VI] Giới hạn độ dài và cỡ trang. / [EN] Length limits and page size. */
export const NOTIFICATION_LIMITS = {
  title: 120,
  body: 500,
  href: 200,
  dedupeKey: 120,
  page: 30,
  home: 3,
} as const;

/** [VI] Yêu cầu gửi một thông báo tới một hoặc nhiều người. / [EN] A request to notify one or more people. */
export interface NotificationInput {
  userIds: readonly string[];
  kind: NotificationKindId;
  title: string;
  body: string;
  /** [VI] Đường dẫn trong app, bắt đầu bằng "/". / [EN] In-app path starting with "/". */
  href?: string | null;
  /**
   * [VI] Khóa chống trùng theo người nhận: cùng khóa thì chỉ lưu một lần (ví dụ `nhac:<đợt>:<hạn>`).
   * [EN] Per-recipient de-duplication key: the same key is stored once (e.g. `remind:<installment>:<due>`).
   */
  dedupeKey?: string | null;
}

/** [VI] Một dòng thông báo đã chuẩn hóa, sẵn để lưu. / [EN] One normalised row, ready to store. */
export interface PreparedNotification {
  userId: string;
  kind: NotificationKindId;
  title: string;
  body: string;
  href: string | null;
  dedupeKey: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * [VI] Đường dẫn có phải chỉ trong app không: bắt đầu bằng đúng một "/", không có khoảng trắng, không quá 200 ký tự.
 *      Chặn "//site-khac" và "https://…" để thông báo không đưa người dùng ra ngoài.
 * [EN] Whether a link stays inside the app: exactly one leading "/", no whitespace, at most 200 characters. Rejects
 *      "//other-site" and "https://…" so a notification never sends users outside.
 * @req 9
 */
export function isInAppHref(href: string): boolean {
  return href.length <= NOTIFICATION_LIMITS.href && /^\/(?![/\\])\S*$/.test(href);
}

/**
 * [VI] Gọn khoảng trắng và cắt đúng độ dài, thêm "…" khi bị cắt.
 * [EN] Collapses whitespace and cuts to length, adding "…" when cut.
 * @req 3K
 */
export function clipText(text: string, max: number): string {
  const tidy = text.replace(/\s+/g, " ").trim();
  return tidy.length <= max ? tidy : `${tidy.slice(0, max - 1).trimEnd()}…`;
}

/**
 * [VI] Chuẩn hóa yêu cầu gửi: bỏ người nhận trùng hoặc sai mã, cắt tiêu đề/nội dung, kiểm đường dẫn. Lỗi lập trình
 *      (tiêu đề rỗng, đường dẫn ra ngoài, khóa sai độ dài) thì ném lỗi để không lưu thông báo hỏng.
 * [EN] Normalises a request: drops duplicate or malformed recipients, clips title/body, checks the link. Programmer
 *      errors (blank title, outside link, bad key length) throw so a broken notification is never stored.
 * @req I.4, 3K
 */
export function prepareNotifications(input: NotificationInput): PreparedNotification[] {
  const title = clipText(input.title, NOTIFICATION_LIMITS.title);
  const body = clipText(input.body, NOTIFICATION_LIMITS.body);
  if (!title || !body)
    throw new Error("[notifications] tiêu đề/nội dung rỗng / blank title or body");
  const href = input.href ?? null;
  if (href !== null && !isInAppHref(href)) {
    throw new Error("[notifications] đường dẫn phải trong app / link must stay in the app");
  }
  const dedupeKey = input.dedupeKey ?? null;
  if (
    dedupeKey !== null &&
    (dedupeKey.length === 0 || dedupeKey.length > NOTIFICATION_LIMITS.dedupeKey)
  ) {
    throw new Error("[notifications] khóa chống trùng sai độ dài / bad dedupe key length");
  }
  const users = [...new Set(input.userIds.filter((id) => UUID_RE.test(id)))];
  return users.map((userId) => ({ userId, kind: input.kind, title, body, href, dedupeKey }));
}

/**
 * [VI] Đọc con trỏ trang "cũ hơn" dạng `<ISO>_<id>`; sai thì null (về trang đầu).
 * [EN] Reads the "older" page cursor `<ISO>_<id>`; null (first page) when malformed.
 * @req 3K
 */
export function parseCursor(
  raw: string | undefined | null,
): { createdAt: Date; id: string } | null {
  if (!raw) return null;
  const cut = raw.lastIndexOf("_");
  if (cut <= 0) return null;
  const createdAt = new Date(raw.slice(0, cut));
  const id = raw.slice(cut + 1);
  if (Number.isNaN(createdAt.getTime()) || !UUID_RE.test(id)) return null;
  return { createdAt, id };
}

/**
 * [VI] Tạo con trỏ trang từ dòng cuối. / [EN] Builds the page cursor from the last row.
 * @req 3K
 */
export function cursorOf(row: { createdAt: Date; id: string }): string {
  return `${row.createdAt.toISOString()}_${row.id}`;
}
