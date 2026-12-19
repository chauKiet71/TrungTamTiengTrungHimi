/**
 * [VI] Consumer sự kiện của tuition (G2-07, ADR-0003): `tuition.createCharge` nghe `enrollment.added` (chỉ
 *      `billing=auto`), `tuition.billOpenedClass` nghe `class.opened`. Cả hai idempotent: khoản thu unique theo
 *      `enrollmentId`, đã có thì bỏ qua. Worker gom vào `apps/worker/src/events/registry.ts`.
 * [EN] Tuition event consumers (G2-07, ADR-0003): `tuition.createCharge` listens to `enrollment.added` (only
 *      `billing=auto`), `tuition.billOpenedClass` to `class.opened`. Both are idempotent: charges are unique per
 *      `enrollmentId` and existing ones are skipped. The worker lists them in `apps/worker/src/events/registry.ts`.
 * @req I.2, Q, 11
 * @see ADR-0003
 */
import { defineConsumer } from "../kernel/consumers";
import { billEnrollment, billOpenedClass } from "./service";

/** [VI] HV vào lớp đang học thì tạo khoản thu. / [EN] Bills a student joining a running class. */
export const createChargeConsumer = defineConsumer({
  name: "tuition.createCharge",
  type: "enrollment.added",
  version: 1,
  handle: async (tx, event) => {
    if (event.payload.billing !== "auto") return;
    await billEnrollment(tx, event.payload.enrollmentId);
  },
});

/** [VI] Lớp mở thì tạo khoản thu cho HV đang chờ. / [EN] Bills waiting students when a class opens. */
export const billOpenedClassConsumer = defineConsumer({
  name: "tuition.billOpenedClass",
  type: "class.opened",
  version: 1,
  handle: async (tx, event) => {
    await billOpenedClass(tx, event.payload.classId);
  },
});

/** [VI] Mọi consumer của tuition. / [EN] Every tuition consumer. */
export const TUITION_CONSUMERS = [createChargeConsumer, billOpenedClassConsumer] as const;
