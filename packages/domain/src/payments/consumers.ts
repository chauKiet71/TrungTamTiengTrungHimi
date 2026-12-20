/**
 * [VI] Consumer sự kiện của payments (G4-08, ADR-0003): `payments.signalPaymentPage` nghe `tuitionPayment.recorded`, báo
 *      trang chuyển khoản của HV qua Redis để tự chuyển sang trạng thái mới không cần tải lại. Chạy lại chỉ báo thêm một
 *      lần (trang đọc lại trạng thái thật). Worker gom vào `apps/worker/src/events/registry.ts`.
 * [EN] Payments event consumers (G4-08, ADR-0003): `payments.signalPaymentPage` listens to `tuitionPayment.recorded` and
 *      nudges the student's transfer page over Redis so it updates without a reload. A re-run only nudges once more (the
 *      page re-reads the real status). The worker lists it in `apps/worker/src/events/registry.ts`.
 * @req I.5, 11
 * @see ADR-0003
 */
import { defineConsumer } from "../kernel/consumers";
import { signalPaymentPage } from "./signal";

/** [VI] Ghi nhận khoản đóng thì báo trang của HV. / [EN] A recorded payment nudges the student's page. */
export const signalPaymentPageConsumer = defineConsumer({
  name: "payments.signalPaymentPage",
  type: "tuitionPayment.recorded",
  version: 1,
  handle: async (_tx, event) => {
    await signalPaymentPage({
      type: "tuition",
      userId: event.payload.userId,
      installmentId: event.payload.installmentId,
    });
  },
});

/** [VI] Mọi consumer của payments. / [EN] Every payments consumer. */
export const PAYMENTS_CONSUMERS = [signalPaymentPageConsumer] as const;
