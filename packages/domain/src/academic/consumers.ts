/**
 * [VI] Consumer sự kiện của academic (G2-20, ADR-0003):
 *      - `academic.recheckMakeups` nghe `session.cancelled`: buổi đích bị nghỉ thì hủy các lượt bù xếp vào đó (lý do
 *        SESSION_CANCELLED), bỏ HV khỏi buổi, báo HV. Quyền bù tự trả lại vì lượt đã hủy không tính.
 *      - `academic.reviewMovedMakeups` nghe `session.rescheduled`: buổi đích bị dời thì đánh dấu lượt bù "cần xem lại"
 *        để Giáo vụ giữ hoặc đổi, và báo HV học bù giờ mới (notifications.notifyClass chỉ báo HV của lớp).
 *      Idempotent: hủy và đánh dấu đều có điều kiện, thông báo có khóa chống trùng.
 * [EN] Academic event consumers (G2-20, ADR-0003):
 *      - `academic.recheckMakeups` listens to `session.cancelled`: cancels bookings into that session (cause
 *        SESSION_CANCELLED), removes the guests, tells the students. The right returns because cancelled bookings do
 *        not count.
 *      - `academic.reviewMovedMakeups` listens to `session.rescheduled`: marks bookings "needs review" so staff keep or
 *        change them, and tells the make-up students the new time (notifications.notifyClass only tells the class).
 *      Idempotent: cancelling and flagging are conditional, notifications carry dedupe keys.
 * @req R, 3E
 * @see ADR-0003
 */
import { defineConsumer } from "../kernel/consumers";
import { cancelMakeupsInto, flagMakeupsInto } from "./service";

/** [VI] Buổi đích bị nghỉ: hủy lượt bù. / [EN] Target cancelled: cancel the bookings. */
export const recheckMakeupsConsumer = defineConsumer({
  name: "academic.recheckMakeups",
  type: "session.cancelled",
  version: 1,
  handle: async (tx, event) => {
    await cancelMakeupsInto(tx, {
      sessionId: event.payload.sessionId,
      at: new Date(event.occurredAt),
    });
  },
});

/** [VI] Buổi đích bị dời: cần Giáo vụ xem lại. / [EN] Target moved: staff should review. */
export const reviewMovedMakeupsConsumer = defineConsumer({
  name: "academic.reviewMovedMakeups",
  type: "session.rescheduled",
  version: 1,
  handle: async (tx, event) => {
    await flagMakeupsInto(tx, { sessionId: event.payload.sessionId, eventId: event.eventId });
  },
});

/**
 * [VI] Các consumer của academic, worker gom vào registry. / [EN] Academic consumers, listed by the worker registry.
 * @see ADR-0003
 */
export const ACADEMIC_CONSUMERS = [recheckMakeupsConsumer, reviewMovedMakeupsConsumer] as const;
