/**
 * [VI] Consumer sự kiện của tuition (G2-07, ADR-0003): `tuition.createCharge` nghe `enrollment.added` (chỉ
 *      `billing=auto`), `tuition.billOpenedClass` nghe `class.opened`. Cả hai idempotent: khoản thu unique theo
 *      `enrollmentId`, đã có thì bỏ qua. G2-19: `tuition.shiftDueDates` nghe `holiday.confirmed`, lùi hạn rơi vào ngày
 *      nghỉ (chạy lại không lùi thêm vì hạn mới không còn là ngày nghỉ). Worker gom vào `apps/worker/src/events/registry.ts`.
 * [EN] Tuition event consumers (G2-07, ADR-0003): `tuition.createCharge` listens to `enrollment.added` (only
 *      `billing=auto`), `tuition.billOpenedClass` to `class.opened`. Both are idempotent: charges are unique per
 *      `enrollmentId` and existing ones are skipped. G2-19: `tuition.shiftDueDates` listens to `holiday.confirmed` and
 *      shifts due dates off the day off (re-runs move nothing, the new date is no longer a day off). The worker lists
 *      them in `apps/worker/src/events/registry.ts`.
 * @req I.2, Q, 11, S
 * @see ADR-0003
 */
import { defineConsumer } from "../kernel/consumers";
import { shiftDueDatesForHoliday } from "./holiday-service";
import { billEnrollment, billOpenedClass, loadSettings } from "./service";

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

/**
 * [VI] Ngày nghỉ mới thì lùi hạn học phí rơi vào đó (G2-19, khi quy tắc đang bật).
 * [EN] A new day off shifts tuition due dates falling on it (G2-19, while the rule is on).
 */
export const shiftDueDatesConsumer = defineConsumer({
  name: "tuition.shiftDueDates",
  type: "holiday.confirmed",
  version: 1,
  handle: async (tx, event) => {
    await shiftDueDatesForHoliday(tx, event.payload, await loadSettings(tx));
  },
});

/** [VI] Mọi consumer của tuition. / [EN] Every tuition consumer. */
export const TUITION_CONSUMERS = [
  createChargeConsumer,
  billOpenedClassConsumer,
  shiftDueDatesConsumer,
] as const;
