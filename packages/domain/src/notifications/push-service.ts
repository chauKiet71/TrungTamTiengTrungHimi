/**
 * [VI] Thông báo đẩy (4O, I.4, 13, G4-06):
 *      - `pushChannel`: kênh thứ hai của `notify`. Trong transaction của nơi gọi, chỉ ghi hàng đợi `PushDelivery` cho
 *        người đã bật push (loại thông báo, đường dẫn, khóa chống trùng); không gọi ra ngoài (ADR-0003).
 *      - `sendPendingPushes`: tác vụ worker mỗi phút gửi hàng đợi tới mọi trình duyệt của người nhận. Push chỉ có câu
 *        chung theo loại, không có nội dung. Trình duyệt đã bỏ đăng ký (404/410) hay lỗi 5 lần liền thì bị xóa; lỗi
 *        tạm thì thử lại tối đa 5 lần. Dọn hàng đợi cũ.
 *      - Người dùng tự bật/tắt push trên trình duyệt của mình; chỉ gỡ được đăng ký của chính mình.
 *      - `queueChatPush`: module chat gọi trong transaction gửi tin, xếp push "Bạn có tin nhắn mới từ [tên]" cho người
 *        nhận đã bật push. Lúc gửi, nhiều tin của một cuộc trò chuyện gộp thành một push; người nhận đã xem thì bỏ.
 * [EN] Push notifications (4O, I.4, 13, G4-06):
 *      - `pushChannel`: `notify`'s second channel. Inside the caller's transaction it only queues `PushDelivery` rows
 *        for people who turned push on (kind, link, de-dup key); it never calls out (ADR-0003).
 *      - `sendPendingPushes`: the per-minute worker job sending the queue to every browser of the recipient. A push
 *        carries only the generic line for its kind, never content. Browsers that unsubscribed (404/410) or failed 5
 *        times in a row are removed; transient errors retry up to 5 times. Old queue rows are purged.
 *      - People turn push on/off on their own browser; they can only remove their own subscriptions.
 *      - `queueChatPush`: the chat module calls it inside the send transaction to queue "Bạn có tin nhắn mới từ [name]"
 *        for subscribed recipients. When sending, several messages of one conversation collapse into one push, and
 *        recipients who already saw them are skipped.
 * @req 4O, I.4, 13, 9
 * @see ADR-0003
 */
import type { SessionView } from "../accounts";
import type { DbClient, TxClient } from "../kernel/runtime";
import type { PushSender } from "./push";
import { parsePushSubscription, PUSH_LIMITS, pushPayload } from "./push-rules";
import * as repo from "./repo";
import type { PreparedNotification } from "./rules";

const DAY = 86_400_000;

/**
 * [VI] Kênh push: xếp hàng gửi cho những người nhận đã bật push. Trả số dòng đã xếp.
 * [EN] The push channel: queues deliveries for recipients who turned push on. Returns the rows queued.
 * @req 4O, I.4
 */
export const pushChannel = {
  name: "push",
  async record(db: DbClient | TxClient, rows: readonly PreparedNotification[]): Promise<number> {
    const subscribed = new Set(
      await repo.subscribedUserIds(db, [...new Set(rows.map((row) => row.userId))]),
    );
    return repo.insertDeliveries(
      db,
      rows
        .filter((row) => subscribed.has(row.userId))
        .map((row) => ({
          userId: row.userId,
          kind: row.kind,
          href: row.href,
          dedupeKey: row.dedupeKey,
        })),
    );
  },
};

/** [VI] Tin chat cần báo push. / [EN] A chat message to announce by push. */
export interface ChatPushInput {
  conversationId: string;
  /** [VI] Người nhận (không gồm người gửi). / [EN] Recipients (sender excluded). */
  recipientIds: readonly string[];
  /** [VI] Tên người gửi đã che liên lạc. / [EN] The sender name, contacts already masked. */
  senderName: string;
}

/**
 * [VI] Xếp push cho một tin chat mới (gọi trong transaction gửi tin). Chỉ người đã bật push; không khóa chống trùng nên
 *      hàng đợi được dọn sau 7 ngày. Trả số dòng đã xếp.
 * [EN] Queues pushes for a new chat message (inside the send transaction). Subscribed recipients only; no de-dup key so
 *      rows are purged after 7 days. Returns the rows queued.
 * @req 4O, 13
 */
export async function queueChatPush(
  db: DbClient | TxClient,
  input: ChatPushInput,
): Promise<number> {
  const subscribed = await repo.subscribedUserIds(db, [...new Set(input.recipientIds)]);
  const senderName = input.senderName.trim().slice(0, PUSH_LIMITS.senderName) || null;
  return repo.insertDeliveries(
    db,
    subscribed.map((userId) => ({
      userId,
      kind: "CHAT_MESSAGE" as const,
      href: `/tin-nhan/${input.conversationId}`,
      dedupeKey: null,
      conversationId: input.conversationId,
      senderName,
    })),
  );
}

/** [VI] Phụ thuộc khi lưu đăng ký. / [EN] Dependencies for saving subscriptions. */
export interface PushSubscribeDeps {
  db: DbClient;
}

/**
 * [VI] Lưu đăng ký push của trình duyệt đang dùng cho người đang đăng nhập. Sai dạng thì từ chối.
 * [EN] Saves the current browser's push subscription for the signed-in user. Malformed input is refused.
 * @req 4O, 9
 */
export async function savePushSubscription(
  deps: PushSubscribeDeps,
  session: SessionView,
  input: unknown,
): Promise<{ ok: true } | { ok: false; reason: "invalid" }> {
  const keys = parsePushSubscription(input);
  if (!keys) return { ok: false, reason: "invalid" };
  await repo.upsertSubscription(deps.db, { userId: session.user.id, ...keys });
  return { ok: true };
}

/**
 * [VI] Gỡ đăng ký push của trình duyệt đang dùng (chỉ của chính mình). / [EN] Removes the current browser's
 *      subscription (one's own only).
 * @req 4O
 */
export async function removePushSubscription(
  deps: PushSubscribeDeps,
  session: SessionView,
  endpoint: string,
): Promise<{ ok: true; removed: boolean }> {
  const removed = await repo.deleteSubscription(deps.db, session.user.id, endpoint);
  return { ok: true, removed: removed > 0 };
}

/** [VI] Phụ thuộc của tác vụ gửi push. / [EN] Dependencies of the push job. */
export interface PushDeps {
  db: DbClient;
  now: () => Date;
  sender: PushSender;
  /**
   * [VI] Người nhận đã xem cuộc trò chuyện từ lúc đó chưa (module chat cung cấp ở worker). Không có thì luôn gửi.
   * [EN] Whether the recipient has seen the conversation since then (provided by chat in the worker). Absent: always send.
   */
  chatSeen?: (userId: string, conversationId: string, since: Date) => Promise<boolean>;
}

/** [VI] Kết quả một lượt gửi. / [EN] One sending round's outcome. */
export interface PushRunResult {
  sent: number;
  /** [VI] Push tin chat bỏ qua (đã xem hoặc gộp vào push mới hơn). / [EN] Chat pushes skipped (seen or collapsed). */
  skipped: number;
  dropped: number;
  retried: number;
  purged: number;
}

/**
 * [VI] Gửi hàng đợi push (tác vụ worker mỗi phút). Một thông báo xong khi có trình duyệt nhận, khi người nhận không còn
 *      trình duyệt nào, hoặc sau 5 lần thử.
 * [EN] Sends the push queue (per-minute worker job). A notification is done once a browser accepts it, when the
 *      recipient has no browser left, or after 5 tries.
 * @req 4O, I.4, 13
 */
export async function sendPendingPushes(deps: PushDeps): Promise<PushRunResult> {
  const now = deps.now();
  const result: PushRunResult = { sent: 0, skipped: 0, dropped: 0, retried: 0, purged: 0 };
  const queue = await repo.pendingDeliveries(deps.db, PUSH_LIMITS.batch, PUSH_LIMITS.maxAttempts);
  // [VI] Tin chat: chỉ giữ push mới nhất của mỗi (người nhận, cuộc trò chuyện). / [EN] Chat: keep the newest per pair.
  const newest = new Map<string, string>();
  for (const delivery of queue) {
    if (delivery.conversationId)
      newest.set(`${delivery.userId}:${delivery.conversationId}`, delivery.id);
  }
  for (const delivery of queue) {
    if (delivery.conversationId) {
      const collapsed = newest.get(`${delivery.userId}:${delivery.conversationId}`) !== delivery.id;
      const seen =
        !collapsed &&
        deps.chatSeen !== undefined &&
        (await deps.chatSeen(delivery.userId, delivery.conversationId, delivery.createdAt));
      if (collapsed || seen) {
        await repo.finishDelivery(deps.db, delivery.id, now);
        result.skipped += 1;
        continue;
      }
    }
    const payload = pushPayload(delivery.kind, delivery.href, delivery.senderName);
    let delivered = false;
    let failed = false;
    for (const sub of await repo.subscriptionsOf(deps.db, delivery.userId)) {
      const outcome = await deps.sender.send(sub, payload);
      if (outcome === "sent") {
        delivered = true;
        await repo.subscriptionSucceeded(deps.db, sub.id, now);
      } else if (outcome === "gone") {
        await repo.dropSubscription(deps.db, sub.id);
        result.dropped += 1;
      } else {
        failed = true;
        const { failures } = await repo.subscriptionFailed(deps.db, sub.id);
        if (failures >= PUSH_LIMITS.maxFailures) {
          await repo.dropSubscription(deps.db, sub.id);
          result.dropped += 1;
        }
      }
    }
    if (delivered) result.sent += 1;
    if (failed && !delivered) {
      const { attempts } = await repo.retryDelivery(deps.db, delivery.id);
      if (attempts < PUSH_LIMITS.maxAttempts) {
        result.retried += 1;
        continue;
      }
    }
    await repo.finishDelivery(deps.db, delivery.id, now);
  }
  result.purged = await repo.purgeDeliveries(
    deps.db,
    new Date(now.getTime() - PUSH_LIMITS.keepDays * DAY),
    new Date(now.getTime() - PUSH_LIMITS.keepKeyedDays * DAY),
  );
  return result;
}
