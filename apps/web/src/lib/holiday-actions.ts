/**
 * [VI] Server action của trang "Ngày nghỉ" (mục S, G2-19): thêm ngày nghỉ riêng, xác nhận ngày gợi ý, xóa ngày nghỉ, dời
 *      buổi học theo đề xuất. Mọi kiểm tra thật (quyền, ngày đã qua, trùng ngày, trùng GV/phòng) nằm trong module
 *      holidays và schedule; ở đây chỉ đọc form, gọi service, xong thì về trang kèm `xong=...`. Lỗi hệ thống chỉ ghi
 *      thông điệp lỗi, không ghi dữ liệu người dùng nhập.
 * [EN] Server actions of the "Days off" page (section S, G2-19): add a custom day off, confirm a suggestion, remove a day
 *      off, move a session as suggested. Every real check (permission, past days, duplicates, teacher/room clashes)
 *      lives in the holidays and schedule modules; this file reads the form, calls the service, then returns to the
 *      page with `xong=...`. System errors log only the error message, never what the user typed.
 * @req S, 3E
 */
"use server";
import { classesRuntime, describeClashes } from "@ttt/domain/classes";
import {
  addHoliday,
  confirmSuggestion,
  holidaysRuntime,
  removeHoliday,
  type AddHolidayResult,
  type HolidayFailure,
} from "@ttt/domain/holidays";
import { moveForHoliday, scheduleRuntime } from "@ttt/domain/schedule";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  holidayFieldError,
  holidaysHref,
  HOLIDAYS_PAGE,
  type HolidayFailureKey,
} from "./holiday-messages";
import { TIMETABLE_PAGE, toClashLines, type ScheduleFailure } from "./schedule-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái form ngày nghỉ. / [EN] Day-off form state. */
export interface HolidayFormState {
  attempt: number;
  failure?: HolidayFailureKey;
  errors?: Record<string, string>;
}

/** [VI] Trạng thái nút dời buổi. / [EN] Move button state. */
export interface HolidayMoveState {
  attempt: number;
  failure?: ScheduleFailure;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const yearOf = (day: string) => {
  const year = Number(day.slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : new Date().getFullYear();
};

/** [VI] Đổi lỗi của module sang trạng thái form. / [EN] Maps a module failure to form state. */
function toState(attempt: number, failure: HolidayFailure): HolidayFormState {
  if (failure.reason === "invalid") {
    return {
      attempt,
      failure: "invalid",
      errors: Object.fromEntries(
        Object.entries(failure.errors).map(([key, issue]) => [key, holidayFieldError(key, issue)]),
      ),
    };
  }
  return { attempt, failure: failure.reason };
}

/** [VI] Chạy thao tác thêm/xác nhận rồi về trang năm đó. / [EN] Runs add/confirm then returns to that year. */
async function runAdd(
  previous: HolidayFormState,
  label: string,
  work: () => Promise<AddHolidayResult>,
  done: string,
): Promise<HolidayFormState> {
  const attempt = previous.attempt + 1;
  let result: AddHolidayResult;
  try {
    result = await work();
  } catch (error) {
    console.error(
      `[web] holiday ${label} failed`,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) return toState(attempt, result);
  revalidatePath(HOLIDAYS_PAGE);
  revalidatePath(TIMETABLE_PAGE, "layout");
  redirect(holidaysHref(yearOf(result.day), done));
}

/**
 * [VI] Thêm ngày nghỉ riêng của trung tâm. / [EN] Adds a custom day off.
 * @req S
 */
export async function addHolidayAction(
  previous: HolidayFormState,
  form: FormData,
): Promise<HolidayFormState> {
  const session = await requireSession();
  return runAdd(
    previous,
    "add",
    () =>
      addHoliday(holidaysRuntime(), session, {
        day: field(form, "day"),
        name: field(form, "name"),
      }),
    "them",
  );
}

/**
 * [VI] Xác nhận một ngày gợi ý (lễ cố định, Tết, Giỗ Tổ). / [EN] Confirms a suggested day (fixed, Tết, Hung Kings).
 * @req S
 */
export async function confirmSuggestionAction(
  previous: HolidayFormState,
  form: FormData,
): Promise<HolidayFormState> {
  const session = await requireSession();
  return runAdd(
    previous,
    "confirm",
    () => confirmSuggestion(holidaysRuntime(), session, { day: field(form, "day") }),
    "xac-nhan",
  );
}

/**
 * [VI] Xóa một ngày nghỉ chưa qua. / [EN] Removes a day off that is not past.
 * @req S
 */
export async function removeHolidayAction(
  previous: HolidayFormState,
  form: FormData,
): Promise<HolidayFormState> {
  const session = await requireSession();
  const attempt = previous.attempt + 1;
  let result: Awaited<ReturnType<typeof removeHoliday>>;
  try {
    result = await removeHoliday(holidaysRuntime(), session, {
      holidayId: field(form, "holidayId"),
    });
  } catch (error) {
    console.error(
      "[web] holiday remove failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) return toState(attempt, result);
  revalidatePath(HOLIDAYS_PAGE);
  redirect(holidaysHref(yearOf(result.day), "xoa"));
}

/**
 * [VI] Dời một buổi rơi vào ngày nghỉ sang giờ đề xuất; `acceptClashes=1` thì dời dù trùng.
 * [EN] Moves a session on a day off to its suggestion; `acceptClashes=1` moves despite clashes.
 * @req S, 3E
 */
export async function moveForHolidayAction(
  previous: HolidayMoveState,
  form: FormData,
): Promise<HolidayMoveState> {
  const session = await requireSession();
  const attempt = previous.attempt + 1;
  try {
    const result = await moveForHoliday(scheduleRuntime(), session, {
      sessionId: field(form, "sessionId"),
      acceptClashes: field(form, "acceptClashes") === "1",
    });
    if (!result.ok) {
      if (result.reason === "invalid")
        return { attempt, failure: { reason: "invalid", errors: result.errors } };
      if (result.reason === "clashes") {
        const views = await describeClashes(classesRuntime().db, result.clashes);
        return { attempt, failure: { reason: "clashes", clashes: toClashLines(views) } };
      }
      return { attempt, failure: { reason: result.reason } };
    }
  } catch (error) {
    console.error("[web] holiday move failed", error instanceof Error ? error.message : "unknown");
    return { attempt, failure: { reason: "unavailable" } };
  }
  revalidatePath(HOLIDAYS_PAGE);
  revalidatePath(TIMETABLE_PAGE, "layout");
  redirect(holidaysHref(yearOf(field(form, "year")), "doi"));
}
