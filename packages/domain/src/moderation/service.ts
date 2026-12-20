/**
 * [VI] Moderation (mục 6.5, G3-12):
 *      - Consumer `moderation.recordFlag` nghe `message.flagged`: tin bị che SĐT/liên lạc hoặc OCR trúng thì ghi một lần
 *        vi phạm. Đủ 3 lần trong 7 ngày thì báo mọi Chủ TT một lần cho mỗi cửa sổ 7 ngày.
 *      - Chủ TT tạm khóa chat của người vi phạm (1, 3, 7, 30 ngày hoặc đến khi mở lại), bắt buộc lý do, ghi audit, báo
 *        người bị khóa; mở khóa sớm cũng ghi audit. Không khóa được admin.
 *      - Module chat hỏi `chatSuspensionOf` trước khi cho gửi tin.
 * [EN] Moderation (section 6.5, G3-12):
 *      - Consumer `moderation.recordFlag` listens to `message.flagged`: a message masked for a phone/contact or an OCR
 *        hit records one violation. Three within 7 days alert every owner once per 7-day window.
 *      - The owner suspends someone's chat (1, 3, 7, 30 days or until lifted) with a mandatory reason, audited, and the
 *        person is told; lifting early is audited too. Admins cannot be suspended.
 *      - The chat module asks `chatSuspensionOf` before letting anyone send.
 * @req 6.5, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { accountsWithRole, toActor, userDisplayNames, type SessionView } from "../accounts";
import { defineConsumer } from "../kernel/consumers";
import type { DbClient, Transact, TxClient } from "../kernel/runtime";
import { notify } from "../notifications";
import * as repo from "./repo";
import {
  countsAsViolation,
  MODERATION_LIMITS,
  parseSuspension,
  reachesThreshold,
  suspensionEnd,
  suspensionInForce,
  suspensionNotice,
} from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface ModerationDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/** [VI] Trang Chủ TT xem tin bị gắn cờ. / [EN] The owner's flagged-messages page. */
export const FLAGGED_PAGE = "/quan-tri/giam-sat-chat";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

const windowStart = (now: Date) => new Date(now.getTime() - MODERATION_LIMITS.windowDays * DAY_MS);

/**
 * [VI] Ghi một tin bị gắn cờ; trả true nếu lần này kích hoạt báo Chủ TT. Idempotent theo mã tin.
 * [EN] Records a flagged message; true when this one triggers the owner alert. Idempotent per message id.
 * @req 6.5
 */
export async function recordFlag(
  tx: DbClient | TxClient,
  input: {
    messageId: string;
    senderUserId: string;
    flaggedAt: Date;
    phoneMasked: boolean;
    contactMasked: boolean;
    suspicious: boolean;
    ocrHit: boolean;
  },
): Promise<boolean> {
  if (!countsAsViolation(input)) return false;
  const added = await repo.insertViolation(tx, {
    userId: input.senderUserId,
    messageId: input.messageId,
    occurredAt: input.flaggedAt,
  });
  if (added === 0) return false;
  const since = windowStart(input.flaggedAt);
  const count = await repo.countViolationsSince(tx, input.senderUserId, since);
  if (!reachesThreshold(count)) return false;
  if (await repo.alertedSince(tx, input.senderUserId, since)) return false;
  await repo.markAlerted(tx, input.messageId, input.flaggedAt);
  const owners = await accountsWithRole(tx, "OWNER", []);
  const names = await userDisplayNames(tx, [input.senderUserId]);
  const who = names.get(input.senderUserId) ?? "Một tài khoản";
  await notify(tx, {
    userIds: owners.map((owner) => owner.id),
    kind: "GENERAL",
    title: "Có người vi phạm quy định chat",
    body: `${who} đã gửi thông tin liên lạc ${String(count)} lần trong ${String(MODERATION_LIMITS.windowDays)} ngày. Xem lại tin bị gắn cờ và cân nhắc tạm khóa chat.`,
    href: FLAGGED_PAGE,
    dedupeKey: `chat-violation:${input.senderUserId}:${input.messageId}`,
  });
  return true;
}

/**
 * [VI] Consumer: ghi vi phạm từ `message.flagged`. / [EN] Consumer: records violations from `message.flagged`.
 * @see ADR-0003
 */
export const recordFlagConsumer = defineConsumer({
  name: "moderation.recordFlag",
  type: "message.flagged",
  version: 1,
  handle: async (tx, event) => {
    const payload = event.payload;
    await recordFlag(tx, {
      messageId: payload.messageId,
      senderUserId: payload.senderUserId,
      flaggedAt: new Date(payload.flaggedAt),
      phoneMasked: payload.phoneMasked || payload.joined,
      contactMasked: payload.contactMasked,
      suspicious: payload.suspicious,
      ocrHit: payload.ocrHit,
    });
  },
});

/**
 * [VI] Các consumer của moderation, worker gom vào registry. / [EN] Moderation consumers, listed by the registry.
 * @see ADR-0003
 */
export const MODERATION_CONSUMERS = [recordFlagConsumer] as const;

/** [VI] Một lần khóa đang có hiệu lực. / [EN] A suspension in force. */
export interface SuspensionView {
  id: string;
  startsAt: Date;
  endsAt: Date | null;
  reason: string;
}

/**
 * [VI] Lần tạm khóa chat đang có hiệu lực của một người, không có thì null. / [EN] The chat suspension in force, or null.
 * @req 6.5
 */
export async function chatSuspensionOf(
  db: DbClient | TxClient,
  userId: string,
  now: Date,
): Promise<SuspensionView | null> {
  const row = await repo.findOpenSuspension(db, userId);
  if (!row || !suspensionInForce(row, now)) return null;
  return { id: row.id, startsAt: row.startsAt, endsAt: row.endsAt, reason: row.reason };
}

/** [VI] Dữ kiện kiểm duyệt của một người (trang tin bị gắn cờ). / [EN] A person's moderation facts. */
export interface ModerationFacts {
  /** [VI] Số vi phạm trong 7 ngày. / [EN] Violations in the last 7 days. */
  violations: number;
  suspension: SuspensionView | null;
}

/**
 * [VI] Số vi phạm 7 ngày và lần khóa đang có hiệu lực của nhiều người (cho trang Chủ TT).
 * [EN] 7-day violation counts and suspensions in force for several people (owner pages).
 * @req 6.5
 */
export async function moderationFacts(
  db: DbClient,
  userIds: readonly string[],
  now: Date,
): Promise<Map<string, ModerationFacts>> {
  const ids = [...new Set(userIds)];
  const counts = await repo.violationCounts(db, ids, windowStart(now));
  const open = await repo.openSuspensions(db, ids);
  const out = new Map<string, ModerationFacts>();
  for (const id of ids) out.set(id, { violations: counts.get(id) ?? 0, suspension: null });
  for (const row of open) {
    if (!suspensionInForce(row, now)) continue;
    const facts = out.get(row.userId);
    if (facts) {
      facts.suspension = {
        id: row.id,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        reason: row.reason,
      };
    }
  }
  return out;
}

/** [VI] Kết quả tạm khóa / mở khóa. / [EN] Suspend / lift result. */
export type SuspendResult =
  | { ok: true; endsAt: Date | null }
  | { ok: false; reason: "notPermitted" | "notFound" | "isAdmin" | "days" | "reasonRequired" };

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "OWNER",
});

/**
 * [VI] Chủ TT tạm khóa chat của một GV/HV (thay lần khóa cũ nếu có), ghi audit và báo người bị khóa.
 * [EN] The owner suspends a teacher's/student's chat (replacing any open one), audited, and the person is told.
 * @req 6.5, 7
 */
export async function suspendChat(
  deps: ModerationDeps,
  session: SessionView,
  userId: string,
  input: { days: unknown; reason: unknown },
): Promise<SuspendResult> {
  const now = deps.now();
  if (!can(toActor(session, now), "chat.suspend").allowed) {
    return { ok: false, reason: "notPermitted" };
  }
  if (!UUID_RE.test(userId)) return { ok: false, reason: "notFound" };
  const parsed = parseSuspension(input);
  if (!parsed.ok) return { ok: false, reason: parsed.issue === "days" ? "days" : "reasonRequired" };
  const names = await userDisplayNames(deps.db, [userId]);
  if (!names.has(userId)) return { ok: false, reason: "notFound" };
  const admins = [
    ...(await accountsWithRole(deps.db, "OWNER", [])),
    ...(await accountsWithRole(deps.db, "STAFF", [])),
  ];
  if (admins.some((row) => row.id === userId)) return { ok: false, reason: "isAdmin" };
  const endsAt = suspensionEnd(now, parsed.days);
  await deps.transact(async (tx) => {
    const open = await repo.findOpenSuspension(tx, userId);
    if (open) await repo.liftSuspension(tx, open.id, { at: now, byId: session.user.id });
    const created = await repo.insertSuspension(tx, {
      userId,
      startsAt: now,
      endsAt,
      reason: parsed.reason,
      createdById: session.user.id,
    });
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "chat.suspended",
      resource: { type: "ChatSuspension", id: created.id },
      metadata: { userId, days: parsed.days },
    });
    await notify(tx, {
      userIds: [userId],
      kind: "GENERAL",
      title: "Chat của bạn bị tạm khóa",
      body: `${suspensionNotice(endsAt)} Lý do: ${parsed.reason}`,
      href: "/tin-nhan",
      dedupeKey: `chat-suspended:${created.id}`,
    });
  });
  return { ok: true, endsAt };
}

/**
 * [VI] Chủ TT mở khóa chat sớm, ghi audit và báo người được mở. / [EN] The owner lifts a suspension early, audited.
 * @req 6.5, 7
 */
export async function liftChatSuspension(
  deps: ModerationDeps,
  session: SessionView,
  userId: string,
): Promise<SuspendResult> {
  const now = deps.now();
  if (!can(toActor(session, now), "chat.suspend").allowed) {
    return { ok: false, reason: "notPermitted" };
  }
  if (!UUID_RE.test(userId)) return { ok: false, reason: "notFound" };
  return deps.transact(async (tx) => {
    const open = await repo.findOpenSuspension(tx, userId);
    if (!open) return { ok: false, reason: "notFound" } as const;
    await repo.liftSuspension(tx, open.id, { at: now, byId: session.user.id });
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "chat.suspensionLifted",
      resource: { type: "ChatSuspension", id: open.id },
      metadata: { userId },
    });
    await notify(tx, {
      userIds: [userId],
      kind: "GENERAL",
      title: "Chat của bạn đã được mở lại",
      body: "Trung tâm đã mở lại chat cho bạn. Hãy giữ đúng quy định khi nhắn tin.",
      href: "/tin-nhan",
      dedupeKey: `chat-lifted:${open.id}`,
    });
    return { ok: true, endsAt: now } as const;
  });
}
