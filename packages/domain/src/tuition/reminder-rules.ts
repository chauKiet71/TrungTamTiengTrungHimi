/**
 * [VI] Luật thuần của nhắc học phí (I.4, G2-14). Mọi ngày tính theo giờ Việt Nam (UTC+7, không đổi giờ):
 *      - Giờ nhắc = `reminderHour`:00 ngày (hạn − `reminderDaysBefore`). Đến giờ đó mà đợt còn thiếu tiền thì nhắc.
 *      - Khoản tạo sau giờ nhắc thì nhắc ngay ở lượt chạy kế tiếp.
 *      - Hạn đã qua thì là "quá hạn": không nhắc thêm (trang Học phí đã tô đỏ).
 *      - Khóa chống trùng gồm mã đợt + hạn: mỗi đợt nhắc đúng 1 lần; gia hạn thì hạn mới sinh khóa mới nên nhắc lại theo
 *        hạn mới.
 * [EN] Pure tuition reminder rules (I.4, G2-14). All days follow Vietnam time (UTC+7, no DST):
 *      - Reminder time = `reminderHour`:00 on (due − `reminderDaysBefore`). From then on, a short installment is
 *        reminded.
 *      - Charges created after that time are reminded on the next run.
 *      - Past the due day it is "overdue": no more reminders (the tuition page already shows it red).
 *      - The dedupe key is installment id + due day: each installment is reminded exactly once; an extension gives a new
 *        due day, hence a new key, hence a reminder for the new date.
 * @req I.4, I.1
 */
import { vnToday } from "../kernel/vn";

const VN_OFFSET_HOURS = 7;
const DAY_MS = 86_400_000;

/** [VI] Cài đặt nhắc cần dùng. / [EN] The reminder settings used. */
export interface ReminderSettings {
  reminderDaysBefore: number;
  reminderHour: number;
}

/** [VI] Đợt cần xét. `dueOn` là ngày VN dạng Date 00:00 UTC. / [EN] An installment; `dueOn` is a VN day at 00:00 UTC. */
export interface ReminderInstallment {
  id: string;
  dueOn: Date;
  amountVnd: number;
  paidVnd: number;
}

/** [VI] Quyết định cho một đợt. / [EN] The decision for one installment. */
export type ReminderDecision = "remind" | "wait" | "overdue" | "paid";

/**
 * [VI] Thời điểm nhắc (UTC) của một hạn. / [EN] The reminder instant (UTC) for a due day.
 * @req I.4
 */
export function reminderAt(dueOn: Date, settings: ReminderSettings): Date {
  return new Date(
    dueOn.getTime() -
      settings.reminderDaysBefore * DAY_MS +
      (settings.reminderHour - VN_OFFSET_HOURS) * 3_600_000,
  );
}

/**
 * [VI] Có nhắc đợt này lúc `now` không. / [EN] Whether to remind this installment at `now`.
 * @req I.4
 */
export function reminderDecision(
  row: ReminderInstallment,
  settings: ReminderSettings,
  now: Date,
): ReminderDecision {
  if (row.paidVnd >= row.amountVnd) return "paid";
  if (row.dueOn.getTime() < vnToday(now).getTime()) return "overdue";
  return now.getTime() >= reminderAt(row.dueOn, settings).getTime() ? "remind" : "wait";
}

/**
 * [VI] Khoảng hạn cần quét ở lượt chạy `now`: từ hôm nay tới hôm nay + số ngày nhắc.
 * [EN] The due-day window scanned at `now`: today through today + days-before.
 * @req I.4
 */
export function reminderWindow(now: Date, settings: ReminderSettings): { from: Date; to: Date } {
  const from = vnToday(now);
  return { from, to: new Date(from.getTime() + settings.reminderDaysBefore * DAY_MS) };
}

/**
 * [VI] Khóa chống trùng `nhac:<mã đợt>:<hạn>`. / [EN] The dedupe key `nhac:<installment>:<due>`.
 * @req I.4
 */
export function reminderKey(installmentId: string, dueOn: Date): string {
  return `nhac:${installmentId}:${dueOn.toISOString().slice(0, 10)}`;
}

const VND = new Intl.NumberFormat("vi-VN");

/**
 * [VI] Chữ của thông báo nhắc: tên lớp, đợt (khi có nhiều đợt), số còn thiếu, hạn dd/MM. Đóng một phần thì nói "còn
 *      thiếu".
 * [EN] The reminder copy: class name, instalment (when there are several), the amount still owed, due dd/MM. A partly
 *      paid instalment says "still short".
 * @req I.4, I.3
 */
export function reminderText(input: {
  className: string;
  seq: number;
  count: number;
  amountVnd: number;
  paidVnd: number;
  dueOn: Date;
}): { title: string; body: string } {
  const left = input.amountVnd - input.paidVnd;
  const day = `${input.dueOn.toISOString().slice(8, 10)}/${input.dueOn.toISOString().slice(5, 7)}`;
  const part = input.count > 1 ? ` đợt ${String(input.seq)}/${String(input.count)}` : "";
  const owed =
    input.paidVnd > 0 ? `còn thiếu ${VND.format(left)}đ` : `cần đóng ${VND.format(left)}đ`;
  return {
    title: `Sắp đến hạn học phí ${day}`,
    body: `Lớp ${input.className}${part}: ${owed}, hạn ${day}. Bạn đóng tại quầy hoặc chuyển khoản theo hướng dẫn ở trang Học phí.`,
  };
}
