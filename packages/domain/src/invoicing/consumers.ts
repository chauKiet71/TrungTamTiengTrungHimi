/**
 * [VI] Consumer của module invoicing (mục U, G2B-07):
 *      - `invoicing.draftForPayment` nghe `tuitionPayment.recorded` (tiền mặt, chuyển khoản SePay, trừ số dư): tạo đúng
 *        một hóa đơn nháp cho khoản đóng (sự kiện lặp lại không tạo thêm).
 *      - `invoicing.adjustmentForRefund` nghe `refund.paid`: tạo một hóa đơn điều chỉnh giảm cho mỗi lần hoàn phí.
 *      Phát hành không làm ở đây (không gọi ra ngoài trong transaction): tác vụ tự phát hành hoặc người bấm làm sau.
 * [EN] Consumers of the invoicing module (section U, G2B-07):
 *      - `invoicing.draftForPayment` listens to `tuitionPayment.recorded` (cash, SePay transfer, balance): creates
 *        exactly one draft per payment (a replayed event adds nothing).
 *      - `invoicing.adjustmentForRefund` listens to `refund.paid`: one downward adjustment per refund.
 *      Issuing never happens here (no outside calls inside a transaction): the auto-issue job or a click does it.
 * @req U, I.2, I.5
 */
import { defineConsumer } from "../kernel/consumers";
import { adjustmentForRefund, draftForPayment } from "./draft-service";

/** [VI] Khoản đóng được ghi nhận thì tạo hóa đơn nháp. / [EN] A recorded payment creates a draft invoice. */
export const draftForPaymentConsumer = defineConsumer({
  name: "invoicing.draftForPayment",
  type: "tuitionPayment.recorded",
  version: 1,
  handle: async (tx, event) => {
    await draftForPayment(tx, event.payload);
  },
});

/** [VI] Hoàn phí đã chi thì tạo hóa đơn điều chỉnh giảm. / [EN] A paid refund creates a downward adjustment. */
export const adjustmentForRefundConsumer = defineConsumer({
  name: "invoicing.adjustmentForRefund",
  type: "refund.paid",
  version: 1,
  handle: async (tx, event) => {
    await adjustmentForRefund(tx, event.payload);
  },
});

/** [VI] Mọi consumer của invoicing. / [EN] Every invoicing consumer. */
export const INVOICING_CONSUMERS = [draftForPaymentConsumer, adjustmentForRefundConsumer] as const;
