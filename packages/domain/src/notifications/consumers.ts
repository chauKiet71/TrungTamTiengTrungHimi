/**
 * [VI] Consumer sự kiện của notifications (G2-13, ADR-0003):
 *      - `notifications.notifyOwners` nghe `bankAccount.changed`: báo mọi Chủ TT còn dùng tài khoản rằng tài khoản nhận
 *        học phí vừa đổi, kèm tên người đổi và giờ đổi, không kèm số tài khoản (I.1).
 *      - `notifications.photoReviewed` nghe `profilePhoto.reviewed`: báo người gửi ảnh kết quả duyệt (6.1).
 *      Cả hai idempotent nhờ khóa chống trùng theo sự kiện/ảnh. Worker gom vào `apps/worker/src/events/registry.ts`.
 * [EN] Notification event consumers (G2-13, ADR-0003):
 *      - `notifications.notifyOwners` listens to `bankAccount.changed`: tells every usable owner account that the
 *        tuition bank account changed, with who and when, never the account number (I.1).
 *      - `notifications.photoReviewed` listens to `profilePhoto.reviewed`: tells the submitter the review outcome (6.1).
 *      Both are idempotent through per-event/per-photo dedupe keys. The worker lists them in the registry.
 * @req I.1, I.4, 6.1, 11
 * @see ADR-0003
 */
import { accountSummaries, accountsWithRole, userDisplayNames } from "../accounts";
import { defineConsumer } from "../kernel/consumers";
import { notify } from "./service";

/** [VI] Đường dẫn trang liên quan. / [EN] Related pages. */
const TUITION_SETTINGS_PAGE = "/quan-tri/hoc-phi/cai-dat";
const ACCOUNT_PAGE = "/tai-khoan";

/**
 * [VI] Giờ và ngày theo giờ Việt Nam, ví dụ "14:05 19/12". / [EN] Vietnam time and day, e.g. "14:05 19/12".
 */
function vnStamp(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("day")}/${get("month")}`;
}

/** [VI] Báo mọi Chủ TT khi tài khoản nhận tiền đổi. / [EN] Alerts every owner when the bank account changes. */
export const notifyOwnersConsumer = defineConsumer({
  name: "notifications.notifyOwners",
  type: "bankAccount.changed",
  version: 1,
  handle: async (tx, event) => {
    const owners = await accountsWithRole(tx, "OWNER", []);
    const names = await userDisplayNames(tx, [event.payload.changedById]);
    const who = names.get(event.payload.changedById) ?? "Một Chủ trung tâm";
    await notify(tx, {
      userIds: owners.map((owner) => owner.id),
      kind: "BANK_ACCOUNT_CHANGED",
      title: "Tài khoản nhận học phí vừa thay đổi",
      body: `${who} đã đổi tài khoản ngân hàng nhận học phí lúc ${vnStamp(event.occurredAt)}. Nếu bạn không biết việc này, hãy kiểm tra lại ngay.`,
      href: TUITION_SETTINGS_PAGE,
      dedupeKey: `bank:${event.eventId}`,
    });
  },
});

/** [VI] Báo người gửi ảnh kết quả duyệt. / [EN] Tells the submitter how the avatar review went. */
export const photoReviewedConsumer = defineConsumer({
  name: "notifications.photoReviewed",
  type: "profilePhoto.reviewed",
  version: 1,
  handle: async (tx, event) => {
    // [VI] Tài khoản đã bị xóa trước khi sự kiện tới thì bỏ qua. / [EN] Skip if the account was deleted meanwhile.
    const known = await accountSummaries(tx, [event.payload.userId]);
    if (!known.has(event.payload.userId)) return;
    const approved = event.payload.decision === "approved";
    await notify(tx, {
      userIds: [event.payload.userId],
      kind: approved ? "AVATAR_APPROVED" : "AVATAR_REJECTED",
      title: approved ? "Ảnh đại diện đã được duyệt" : "Ảnh đại diện chưa được duyệt",
      body: approved
        ? "Ảnh mới của bạn đã hiện với mọi người trong trung tâm."
        : "Ảnh bạn gửi chưa được duyệt. Xem lý do và gửi ảnh khác ở trang Tài khoản.",
      href: ACCOUNT_PAGE,
      dedupeKey: `photo:${event.payload.photoId}`,
    });
  },
});

/** [VI] Mọi consumer của notifications. / [EN] Every notifications consumer. */
export const NOTIFICATIONS_CONSUMERS = [notifyOwnersConsumer, photoReviewedConsumer] as const;
