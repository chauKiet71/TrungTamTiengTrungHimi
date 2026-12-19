/**
 * [VI] Lùi hạn học phí rơi vào ngày nghỉ (mục S, G2-19). Khi quy tắc `shiftDueOnHolidays` đang bật:
 *      - Khoản thu mới: các hạn rơi vào ngày nghỉ đã chốt được lùi ngay lúc tạo.
 *      - Ngày nghỉ mới (`holiday.confirmed`): các đợt chưa đóng đủ có hạn trong khoảng nghỉ lùi sang ngày làm việc kế
 *        tiếp. Hạn gốc (`originalDueOn`) và số lần gia hạn giữ nguyên; ngày nhắc tự tính lại vì khóa nhắc theo hạn mới.
 *      "Ngày làm việc" = ngày không phải ngày nghỉ đã chốt (trung tâm học cả cuối tuần).
 * [EN] Shifts tuition due dates off days off (section S, G2-19). While `shiftDueOnHolidays` is on:
 *      - New charges: due dates on confirmed days off are shifted at creation.
 *      - A new day off (`holiday.confirmed`): unpaid installments due within it move to the next working day. The
 *        original due date and extension count stay; reminders re-key on the new due date by themselves.
 *      "Working day" = any day that is not a confirmed day off (the centre teaches at weekends too).
 * @req S, I.4
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import { daysOffBetween, nextWorkingDay, shiftIsoDay } from "../holidays";
import type { TxClient } from "../kernel/runtime";
import * as repo from "./repo";
import type { PlannedInstallment, TuitionSettingsData } from "./rules";

/** [VI] Đọc ngày nghỉ xa thêm bấy nhiêu ngày để vượt đợt nghỉ dài. / [EN] Extra days read to clear long breaks. */
const LOOKAHEAD_DAYS = 90;

const isoOf = (day: Date) => day.toISOString().slice(0, 10);
const dayOf = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/**
 * [VI] Lùi các hạn của kế hoạch chia đợt khỏi ngày nghỉ đã chốt (gọi khi tạo khoản thu, quy tắc đang bật).
 * [EN] Moves a plan's due dates off confirmed days off (at billing, while the rule is on).
 * @req S, I.1
 */
export async function shiftPlanOffHolidays(
  tx: TxClient,
  plan: readonly PlannedInstallment[],
): Promise<PlannedInstallment[]> {
  const first = plan[0];
  const last = plan[plan.length - 1];
  if (!first || !last) return [...plan];
  const daysOff = await daysOffBetween(
    tx,
    isoOf(first.dueOn),
    shiftIsoDay(isoOf(last.dueOn), LOOKAHEAD_DAYS),
  );
  if (daysOff.length === 0) return [...plan];
  const off = new Set(daysOff.map((item) => item.day));
  return plan.map((row) => ({ ...row, dueOn: dayOf(nextWorkingDay(isoOf(row.dueOn), off)) }));
}

/**
 * [VI] Consumer `tuition.shiftDueDates`: lùi hạn các đợt chưa đóng đủ rơi vào khoảng nghỉ [startDate, endDate]. Quy
 *      tắc (`settings`, người gọi đọc) đang tắt thì không làm gì. Mỗi đợt đổi hạn ghi audit `installment.dueShifted`. Trả số đợt đã lùi.
 * [EN] Consumer `tuition.shiftDueDates`: moves unpaid installments due within [startDate, endDate]. No-op while the rule
 *      (`settings`, read by the caller) is off. Each shifted installment is audited as `installment.dueShifted`. Returns how many moved.
 * @req S, I.4
 */
export async function shiftDueDatesForHoliday(
  tx: TxClient,
  input: { holidayId: string; startDate: string; endDate: string },
  settings: Pick<TuitionSettingsData, "shiftDueOnHolidays">,
): Promise<number> {
  if (!settings.shiftDueOnHolidays) return 0;
  const rows = await repo.installmentsDueBetween(tx, dayOf(input.startDate), dayOf(input.endDate));
  if (rows.length === 0) return 0;
  const daysOff = await daysOffBetween(
    tx,
    input.startDate,
    shiftIsoDay(input.endDate, LOOKAHEAD_DAYS),
  );
  const off = new Set(daysOff.map((item) => item.day));
  let moved = 0;
  for (const row of rows) {
    const from = isoOf(row.dueOn);
    const to = nextWorkingDay(from, off);
    if (to === from) continue;
    if ((await repo.shiftDueDate(tx, row, dayOf(to))) === 0) continue;
    moved += 1;
    await recordAudit(tx, {
      actor: { kind: "system", job: "tuition.shiftDueDates" },
      action: "installment.dueShifted",
      resource: { type: "Installment", id: row.id },
      metadata: { fromDue: from, toDue: to, holidayId: input.holidayId },
    });
  }
  return moved;
}
