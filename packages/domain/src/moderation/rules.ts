/**
 * [VI] Luật thuần của moderation (mục 6.5, G3-12): tin nào tính là vi phạm, ngưỡng 3 lần trong 7 ngày, các mức tạm khóa
 *      chat và lý do. Không đọc DB, dùng được ở trình duyệt.
 * [EN] Pure moderation rules (section 6.5, G3-12): which flags count as a violation, the 3-in-7-days threshold, the
 *      chat suspension lengths and reasons. No DB access, browser-safe.
 * @req 6.5, 7
 */

/** [VI] Giới hạn và mức. / [EN] Limits and levels. */
export const MODERATION_LIMITS = {
  /** [VI] Cửa sổ đếm vi phạm (ngày). / [EN] Violation counting window (days). */
  windowDays: 7,
  /** [VI] Số vi phạm trong cửa sổ thì báo Chủ TT. / [EN] Violations in the window that alert the owner. */
  threshold: 3,
  reasonMin: 5,
  reasonMax: 300,
} as const;

/**
 * [VI] Các mức tạm khóa chat (ngày); 0 = đến khi Chủ TT mở lại.
 * [EN] Chat suspension lengths (days); 0 = until the owner lifts it.
 */
export const SUSPEND_DAYS = [1, 3, 7, 30, 0] as const;

/** [VI] Một mức tạm khóa. / [EN] One suspension length. */
export type SuspendDays = (typeof SUSPEND_DAYS)[number];

/** [VI] Cờ của một tin bị gắn cờ. / [EN] Flags of a flagged message. */
export interface FlagFacts {
  phoneMasked: boolean;
  contactMasked: boolean;
  suspicious: boolean;
  ocrHit: boolean;
}

/**
 * [VI] Tin có tính là một lần vi phạm không: bị che SĐT/liên lạc hoặc OCR trúng. SUSPICIOUS chỉ để xem lại, không tính.
 * [EN] Whether a flagged message counts as a violation: a masked phone/contact or an OCR hit. SUSPICIOUS is for review
 *      only and does not count.
 * @req 6.5
 */
export function countsAsViolation(flags: FlagFacts): boolean {
  return flags.phoneMasked || flags.contactMasked || flags.ocrHit;
}

/**
 * [VI] Đủ ngưỡng báo Chủ TT chưa (đếm cả lần vừa ghi). / [EN] Whether the alert threshold is reached (counting this one).
 * @req 6.5
 */
export function reachesThreshold(countInWindow: number): boolean {
  return countInWindow >= MODERATION_LIMITS.threshold;
}

/** [VI] Kết quả đọc yêu cầu tạm khóa. / [EN] Parsed suspension request. */
export type SuspensionInput =
  { ok: true; days: SuspendDays; reason: string } | { ok: false; issue: "days" | "reason" };

/**
 * [VI] Đọc yêu cầu tạm khóa chat: mức ngày trong danh sách và lý do 5–300 ký tự.
 * [EN] Parses a chat suspension request: a listed length and a 5–300 character reason.
 * @req 6.5, 7
 */
export function parseSuspension(input: { days: unknown; reason: unknown }): SuspensionInput {
  const days = typeof input.days === "string" ? Number(input.days) : input.days;
  const listed = SUSPEND_DAYS.find((value) => value === days);
  if (listed === undefined) return { ok: false, issue: "days" };
  if (typeof input.reason !== "string") return { ok: false, issue: "reason" };
  const reason = input.reason.replace(/\s+/g, " ").trim();
  if (reason.length < MODERATION_LIMITS.reasonMin || reason.length > MODERATION_LIMITS.reasonMax) {
    return { ok: false, issue: "reason" };
  }
  return { ok: true, days: listed, reason };
}

/**
 * [VI] Thời điểm hết khóa từ lúc bắt đầu và số ngày (0 = không tự hết).
 * [EN] When a suspension ends, from its start and length (0 = never on its own).
 * @req 6.5
 */
export function suspensionEnd(startsAt: Date, days: SuspendDays): Date | null {
  return days === 0 ? null : new Date(startsAt.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * [VI] Lần khóa còn hiệu lực lúc `now` không (chưa mở, chưa hết hạn).
 * [EN] Whether a suspension is in force at `now` (not lifted, not expired).
 * @req 6.5
 */
export function suspensionInForce(
  row: { startsAt: Date; endsAt: Date | null; liftedAt: Date | null },
  now: Date,
): boolean {
  if (row.liftedAt) return false;
  if (row.startsAt.getTime() > now.getTime()) return false;
  return row.endsAt === null || row.endsAt.getTime() > now.getTime();
}

/**
 * [VI] Câu báo cho người bị khóa. / [EN] The notice for the suspended person.
 * @req 6.5
 */
export function suspensionNotice(endsAt: Date | null): string {
  if (!endsAt) return "Chat của bạn bị tạm khóa đến khi trung tâm mở lại.";
  const day = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(endsAt);
  return `Chat của bạn bị tạm khóa đến ${day}.`;
}
