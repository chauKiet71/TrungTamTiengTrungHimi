/**
 * [VI] Hợp đồng sự kiện của module holidays (ADR-0003 danh mục v1, G2-19). Payload chỉ có ID và ngày; tên ngày nghỉ do
 *      người dùng gõ nên không đi theo sự kiện (ADR-0003 mục 6). Mọi schema đều `.strict()`.
 * [EN] Event contracts of the holidays module (ADR-0003 catalog v1, G2-19). Payloads carry only IDs and dates; the
 *      typed holiday name never travels with the event (ADR-0003 section 6). Every schema is `.strict()`.
 * @req S, I.4
 * @see ADR-0003
 */
import { z } from "zod";

/**
 * [VI] Một ngày nghỉ vừa có hiệu lực (Chủ TT/Giáo vụ thêm ngày riêng hoặc xác nhận ngày gợi ý). Hôm nay mỗi lần một
 *      ngày nên `startDate` = `endDate`; khoảng ngày để dành cho đợt nghỉ dài.
 * [EN] A day off just took effect (an admin added a custom day or confirmed a suggestion). Today it is one day at a
 *      time so `startDate` = `endDate`; the range is kept for longer breaks.
 */
export const HolidayConfirmedV1 = z.strictObject({
  holidayId: z.uuid(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
});
