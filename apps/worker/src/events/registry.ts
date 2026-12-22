/**
 * [VI] Danh sách consumer sự kiện mà worker chạy (G2-04). Mỗi module nghiệp vụ khai báo consumer của mình bằng
 *      `defineConsumer` và xuất từ index.ts; thêm vào đây khi module đó ra đời: `chat.syncClassMembers` (G3),
 *      `tuition.createCharge`, `tuition.billOpenedClass` (G2 học phí)… Danh sách rỗng thì dispatcher vẫn chạy và đánh
 *      dấu sự kiện đã phát.
 * [EN] The event consumers the worker runs (G2-04). Each business module declares its consumers with `defineConsumer`
 *      and exports them from its index.ts; add them here when that module lands: `chat.syncClassMembers` (G3),
 *      `tuition.createCharge`, `tuition.billOpenedClass` (G2 tuition)… With an empty list the dispatcher still runs and
 *      marks events dispatched.
 * @req 11
 * @see ADR-0003
 */
import { ACADEMIC_CONSUMERS } from "@ttt/domain/academic";
import { CHAT_CONSUMERS } from "@ttt/domain/chat";
import type { EventConsumer } from "@ttt/domain/events";
import { INVOICING_CONSUMERS } from "@ttt/domain/invoicing";
import { LEADS_CONSUMERS } from "@ttt/domain/leads";
import { MODERATION_CONSUMERS } from "@ttt/domain/moderation";
import { NOTIFICATIONS_CONSUMERS } from "@ttt/domain/notifications";
import { PAYMENTS_CONSUMERS } from "@ttt/domain/payments";
import { SCANS_CONSUMERS } from "@ttt/domain/scans";
import { TUITION_CONSUMERS } from "@ttt/domain/tuition";

/**
 * [VI] Mọi consumer đang chạy. `tuition.createCharge`, `tuition.billOpenedClass` có từ G2-07;
 *      `notifications.notifyOwners`, `notifications.photoReviewed` từ G2-13; `tuition.shiftDueDates`,
 *      `notifications.notifyClass`, `notifications.holidayAdded` từ G2-19; `academic.recheckMakeups`,
 *      `academic.reviewMovedMakeups` từ G2-20; `leads.waitlistSeatFreed*` (báo danh sách chờ khi lớp có chỗ) từ G2B-05;
 *      `invoicing.draftForPayment`, `invoicing.adjustmentForRefund` (nháp hóa đơn điện tử) từ G2B-07;
 *      `chat.groupOn*` (nhóm chat lớp theo sự kiện lớp) từ G3-09; `moderation.recordFlag` (đếm vi phạm chat) từ G3-12;
 *      `payments.signalPaymentPage` (trang chuyển khoản cập nhật realtime) từ G4-08;
 *      `scans.scanProfilePhoto` (quét ảnh đại diện) từ G5-04.
 * [EN] Every live consumer. `tuition.createCharge` and `tuition.billOpenedClass` arrived with G2-07;
 *      `notifications.notifyOwners` and `notifications.photoReviewed` with G2-13; `tuition.shiftDueDates`,
 *      `notifications.notifyClass` and `notifications.holidayAdded` with G2-19; `academic.recheckMakeups` and
 *      `academic.reviewMovedMakeups` with G2-20; `leads.waitlistSeatFreed*` (waiting-list seat notices) with G2B-05;
 *      `invoicing.draftForPayment` and `invoicing.adjustmentForRefund` (e-invoice drafts) with G2B-07;
 *      `chat.groupOn*` (class chat groups from class events) with G3-09; `moderation.recordFlag` (chat violations) with
 *      G3-12; `payments.signalPaymentPage` (live transfer page) with G4-08;
 *      `scans.scanProfilePhoto` (avatar scanning) with G5-04.
 */
export const CONSUMERS: readonly EventConsumer[] = [
  ...TUITION_CONSUMERS,
  ...NOTIFICATIONS_CONSUMERS,
  ...ACADEMIC_CONSUMERS,
  ...LEADS_CONSUMERS,
  ...INVOICING_CONSUMERS,
  ...CHAT_CONSUMERS,
  ...MODERATION_CONSUMERS,
  ...PAYMENTS_CONSUMERS,
  ...SCANS_CONSUMERS,
];
