/**
 * [VI] Admin gửi thông báo (3K, G6-05), chỉ Chủ TT và Giáo vụ (`notification.broadcast`):
 *      - Toàn trung tâm: mọi tài khoản đang hoạt động. Một lớp: HV đang học và GV đang phụ trách. Một người: đúng
 *        người đó. Người gửi không nhận thông báo của chính mình; tài khoản khóa hoặc chưa kích hoạt bị bỏ qua.
 *      - Lưu lần gửi, thông báo từng người, hàng đợi push và audit trong cùng một transaction. Mã lần gửi do form tạo
 *        sẵn: bấm hai lần hay mạng gửi lại thì chỉ gửi một lần.
 *      - Audit ghi phạm vi, lớp và số người nhận, không ghi nội dung.
 *      - Lịch sử: ai gửi, gửi cho ai, bao nhiêu người đã đọc.
 * [EN] Admin broadcasts (3K, G6-05), owners and staff only (`notification.broadcast`):
 *      - Whole centre: every active account. One class: active students and current teachers. One person: just them.
 *        Senders never notify themselves; locked or not-yet-active accounts are skipped.
 *      - The broadcast, each notification, the push queue and the audit row share one transaction. The form supplies the
 *        broadcast id, so a double click or a network retry sends once.
 *      - The audit row holds scope, class and recipient count, never the text.
 *      - History: who sent, to whom, and how many have read it.
 * @req 3K, 3M, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import {
  accountSummaries,
  activeAccountIds,
  searchActiveAccounts,
  toActor,
  userDisplayNames,
  type AccountPick,
  type SessionView,
} from "../accounts";
import { allLiveClassRefs, classMemberRefs, classNamesById } from "../classes";
import { isUniqueViolation, type DbClient, type Transact } from "../kernel/runtime";
import {
  BROADCAST_LIMITS,
  parseBroadcast,
  type BroadcastDraft,
  type BroadcastErrors,
  type BroadcastInput,
  type BroadcastScopeId,
} from "./broadcast-rules";
import * as repo from "./repo";
import { cursorOf, parseCursor } from "./rules";
import { notify } from "./service";

/** [VI] Phụ thuộc của việc gửi thông báo. / [EN] Broadcast dependencies. */
export interface BroadcastDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

const keyOf = (id: string) => `broadcast:${id}`;

const allowed = (deps: BroadcastDeps, session: SessionView) =>
  can(toActor(session, deps.now()), "notification.broadcast").allowed;

/** [VI] Lựa chọn cho form gửi. / [EN] Choices for the broadcast form. */
export interface BroadcastOptions {
  /** [VI] Số người nhận nếu gửi toàn trung tâm. / [EN] Recipients of a centre-wide notice. */
  centerCount: number;
  /** [VI] Lớp đang tuyển hoặc đang học, kèm số người nhận. / [EN] Live classes with their recipient counts. */
  classes: { id: string; name: string; count: number }[];
}

/** [VI] Giữ người còn dùng được tài khoản, bỏ người gửi. / [EN] Keeps active accounts, drops the sender. */
async function reachable(
  db: DbClient,
  userIds: readonly string[],
  senderId: string,
): Promise<string[]> {
  const accounts = await accountSummaries(db, [...new Set(userIds)]);
  return [...accounts.values()]
    .filter((account) => account.status === "ACTIVE" && account.id !== senderId)
    .map((account) => account.id);
}

/**
 * [VI] Số người nhận của từng lựa chọn, để form nói rõ sẽ gửi cho bao nhiêu người. Không phải admin thì null.
 * [EN] Recipient counts per choice, so the form states how many people will get it. Null for non-admins.
 * @req 3K, 7
 */
export async function broadcastOptions(
  deps: BroadcastDeps,
  session: SessionView,
): Promise<BroadcastOptions | null> {
  if (!allowed(deps, session)) return null;
  const [active, classes] = await Promise.all([
    activeAccountIds(deps.db),
    allLiveClassRefs(deps.db),
  ]);
  const usable = new Set(active);
  usable.delete(session.user.id);
  const members = await classMemberRefs(
    deps.db,
    classes.map((row) => row.id),
  );
  const counts = new Map<string, number>();
  for (const member of members) {
    if (usable.has(member.userId)) {
      counts.set(member.classId, (counts.get(member.classId) ?? 0) + 1);
    }
  }
  return {
    centerCount: usable.size,
    classes: classes
      .map((row) => ({ id: row.id, name: row.name, count: counts.get(row.id) ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
  };
}

/**
 * [VI] Tìm người nhận theo tên hoặc tên đăng nhập (tài khoản đang hoạt động, trừ chính mình). Không phải admin thì rỗng.
 * [EN] Finds a recipient by name or username (active accounts, except oneself). Empty for non-admins.
 * @req 3K, 7
 */
export async function searchBroadcastPeople(
  deps: BroadcastDeps,
  session: SessionView,
  text: string,
): Promise<AccountPick[]> {
  if (!allowed(deps, session)) return [];
  const found = await searchActiveAccounts(deps.db, text, BROADCAST_LIMITS.people + 1);
  return found.filter((row) => row.id !== session.user.id).slice(0, BROADCAST_LIMITS.people);
}

/** [VI] Lý do không gửi được. / [EN] Why a broadcast was refused. */
export type BroadcastFailureReason =
  | "forbidden"
  | "invalid"
  | "class_not_found"
  | "person_not_found"
  | "no_recipients"
  | "already_sent";

/** [VI] Kết quả gửi. / [EN] Broadcast outcome. */
export type BroadcastResult =
  | { ok: true; recipients: number }
  | { ok: false; reason: BroadcastFailureReason; errors?: BroadcastErrors };

/** [VI] Người nhận theo phạm vi. / [EN] Recipients for the scope. */
async function recipientsOf(
  deps: BroadcastDeps,
  draft: BroadcastDraft,
  senderId: string,
): Promise<string[] | "class_not_found" | "person_not_found"> {
  if (draft.classId !== null) {
    const live = await allLiveClassRefs(deps.db);
    if (!live.some((row) => row.id === draft.classId)) return "class_not_found";
    const members = await classMemberRefs(deps.db, [draft.classId]);
    return reachable(
      deps.db,
      members.map((member) => member.userId),
      senderId,
    );
  }
  if (draft.targetUserId !== null) {
    const found = await reachable(deps.db, [draft.targetUserId], senderId);
    return found.length > 0 ? found : "person_not_found";
  }
  return (await activeAccountIds(deps.db)).filter((id) => id !== senderId);
}

/**
 * [VI] Gửi thông báo. Gửi lại đúng mã đã gửi (bấm hai lần) thì trả kết quả cũ, không gửi thêm; cùng mã mà
 *      nội dung đã khác thì báo `already_sent`.
 * [EN] Sends a broadcast. Re-sending an id already sent (a double click) returns the first result and sends nothing;
 *      the same id with different content is `already_sent`.
 * @req 3K, 3M, 7
 */
export async function sendBroadcast(
  deps: BroadcastDeps,
  session: SessionView,
  input: BroadcastInput,
): Promise<BroadcastResult> {
  if (!allowed(deps, session)) return { ok: false, reason: "forbidden" };
  const parsed = parseBroadcast(input);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const { draft } = parsed;
  const senderId = session.user.id;
  const userIds = await recipientsOf(deps, draft, senderId);
  if (typeof userIds === "string") return { ok: false, reason: userIds };
  if (userIds.length === 0) return { ok: false, reason: "no_recipients" };
  try {
    await deps.transact(async (tx) => {
      await repo.insertBroadcast(tx, {
        ...draft,
        recipients: userIds.length,
        sentById: senderId,
        sentAt: deps.now(),
      });
      await notify(tx, {
        userIds,
        kind: "GENERAL",
        title: draft.title,
        body: draft.body,
        dedupeKey: keyOf(draft.id),
      });
      await recordAudit(tx, {
        actor: { kind: "user", userId: senderId, role: session.user.roles[0] as Role },
        action: "notification.broadcast",
        resource: { type: "Broadcast", id: draft.id },
        metadata: {
          scope: draft.scope,
          recipients: userIds.length,
          ...(draft.classId ? { classId: draft.classId } : {}),
          ...(draft.targetUserId ? { userId: draft.targetUserId } : {}),
        },
      });
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const earlier = await repo.findBroadcast(deps.db, draft.id);
    if (earlier?.sentById !== senderId) {
      return { ok: false, reason: "invalid", errors: { scope: "invalid" } };
    }
    // [VI] Mạng rớt sau khi đã gửi rồi admin sửa chữ và bấm lại: phải nói bản sửa chưa được gửi.
    // [EN] The reply was lost, then the admin edited and pressed send again: say the edited text was not sent.
    const same =
      earlier.scope === draft.scope &&
      earlier.classId === draft.classId &&
      earlier.targetUserId === draft.targetUserId &&
      earlier.title === draft.title &&
      earlier.body === draft.body;
    return same
      ? { ok: true, recipients: earlier.recipients }
      : { ok: false, reason: "already_sent" };
  }
  return { ok: true, recipients: userIds.length };
}

/** [VI] Một lần gửi trong lịch sử. / [EN] One broadcast in the history. */
export interface BroadcastView {
  id: string;
  scope: BroadcastScopeId;
  /** [VI] Tên lớp hoặc tên người nhận; toàn trung tâm hay đã bị xóa thì null. / [EN] Class or person name; else null. */
  targetName: string | null;
  title: string;
  body: string;
  recipients: number;
  read: number;
  senderName: string;
  sentAt: Date;
}

/** [VI] Một trang lịch sử gửi. / [EN] One page of the history. */
export interface BroadcastHistory {
  items: BroadcastView[];
  older: string | null;
}

/**
 * [VI] Các lần gửi của mọi admin, mới trước, 20 dòng/trang, kèm số người đã đọc. Không phải admin thì null.
 * [EN] Every admin's broadcasts, newest first, 20 per page, with reader counts. Null for non-admins.
 * @req 3K, 7
 */
export async function sentBroadcasts(
  deps: BroadcastDeps,
  session: SessionView,
  options: { older?: string | null } = {},
): Promise<BroadcastHistory | null> {
  if (!allowed(deps, session)) return null;
  const take = BROADCAST_LIMITS.page;
  const rows = await repo.listBroadcasts(deps.db, take + 1, parseCursor(options.older));
  const page = rows.slice(0, take);
  const [reads, names, classes] = await Promise.all([
    repo.readCountsByKey(
      deps.db,
      page.map((row) => keyOf(row.id)),
    ),
    userDisplayNames(
      deps.db,
      page.flatMap((row) => [row.sentById, row.targetUserId]),
    ),
    classNamesById(
      deps.db,
      page.flatMap((row) => (row.classId ? [row.classId] : [])),
    ),
  ]);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      scope: row.scope,
      targetName: row.classId
        ? (classes.get(row.classId) ?? null)
        : row.targetUserId
          ? (names.get(row.targetUserId) ?? null)
          : null,
      title: row.title,
      body: row.body,
      recipients: row.recipients,
      read: reads.get(keyOf(row.id)) ?? 0,
      senderName: names.get(row.sentById) ?? "Tài khoản đã xóa",
      sentAt: row.sentAt,
    })),
    older: rows.length > take && last ? cursorOf({ createdAt: last.sentAt, id: last.id }) : null,
  };
}
