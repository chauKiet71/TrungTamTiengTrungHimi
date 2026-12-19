/**
 * [VI] Cổng public của module holidays (mục S, G2-19): gợi ý ngày nghỉ (lễ cố định, Tết và Giỗ Tổ theo âm lịch), thêm/
 *      xác nhận/xóa ngày nghỉ, cổng `daysOffBetween` cho schedule và tuition. `holidaysRuntime()` nối sẵn DB cho app.
 * [EN] Public entry of the holidays module (section S, G2-19): day-off suggestions (fixed, lunar Tết and Hung Kings'
 *      day), add/confirm/remove days off, the `daysOffBetween` port for schedule and tuition. `holidaysRuntime()` wires
 *      the DB for apps.
 * @req S
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { HolidaysDeps } from "./service";

export { lunarToSolar } from "./lunar";
export {
  HOLIDAY_KINDS,
  HOLIDAY_LIMITS,
  holidaySuggestions,
  holidayYearOf,
  nextWorkingDay,
  parseHolidayInput,
  shiftIsoDay,
  type HolidayFieldIssue,
  type HolidayKindId,
  type HolidaySuggestion,
} from "./rules";
export {
  addHoliday,
  confirmSuggestion,
  daysOffBetween,
  holidayYear,
  removeHoliday,
  type AddHolidayResult,
  type DayOff,
  type HolidayFailure,
  type HolidaySession,
  type HolidaysDeps,
  type HolidayView,
  type HolidayYearView,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req S
 */
export function holidaysRuntime(): HolidaysDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
