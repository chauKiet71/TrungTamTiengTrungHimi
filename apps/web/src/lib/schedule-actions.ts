/**
 * [VI] Server action cho trang buổi học (3E, G2-05): báo nghỉ, dời buổi, xếp dạy bù. Mọi kiểm tra thật (quyền, ngày giờ,
 *      trùng GV/phòng, trạng thái buổi) nằm trong module schedule; ở đây chỉ đọc form, gọi service, đổi chỗ trùng sang
 *      chuỗi có tên lớp, xong thì về trang buổi kèm `xong=...`.
 * [EN] Server actions for the session page (3E, G2-05): cancel, move, schedule a make-up. Every real check (permission,
 *      date and time, teacher/room clashes, session state) lives in the schedule module; this file reads the form, calls
 *      the service, turns clashes into strings with class names, then returns to the session page with `xong=...`.
 * @req 3E
 */
"use server";
import { classesRuntime, describeClashes } from "@ttt/domain/classes";
import {
  cancelSession,
  moveSession,
  scheduleMakeup,
  scheduleRuntime,
  type SessionActionResult,
} from "@ttt/domain/schedule";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CLASSES_PAGE } from "./class-messages";
import {
  sessionHref,
  TIMETABLE_PAGE,
  toClashLines,
  type ScheduleFailure,
} from "./schedule-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái chung của form buổi học. / [EN] Shared session form state. */
export interface ScheduleFormState {
  attempt: number;
  failure?: ScheduleFailure;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/**
 * [VI] Đổi lỗi của service thành lỗi giao diện (chỗ trùng kèm tên lớp). / [EN] Maps a service failure to a UI failure
 *      (clashes with class names).
 */
async function toFailure(
  result: Exclude<SessionActionResult, { ok: true }>,
): Promise<ScheduleFailure> {
  if (result.reason === "invalid") return { reason: "invalid", errors: result.errors };
  if (result.reason === "clashes") {
    const views = await describeClashes(classesRuntime().db, result.clashes);
    return { reason: "clashes", clashes: toClashLines(views) };
  }
  return { reason: result.reason };
}

/**
 * [VI] Chạy một thao tác: lỗi hệ thống thành "unavailable" (không ghi lý do nghỉ hay dữ liệu người dùng vào log), xong
 *      thì về trang buổi kèm lời báo.
 * [EN] Runs one action: system errors become "unavailable" (no reason text or user data in the log); on success,
 *      redirects to the session page with a notice.
 */
async function runScheduleAction(
  previous: ScheduleFormState,
  label: string,
  work: () => Promise<SessionActionResult>,
  done: string,
): Promise<ScheduleFormState> {
  const attempt = previous.attempt + 1;
  let result: SessionActionResult;
  let failure: ScheduleFailure | undefined;
  try {
    result = await work();
    if (!result.ok) failure = await toFailure(result);
  } catch (error) {
    console.error(
      `[web] schedule ${label} failed`,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (failure || !result.ok) return { attempt, failure: failure ?? { reason: "unavailable" } };
  revalidatePath(TIMETABLE_PAGE, "layout");
  revalidatePath(CLASSES_PAGE, "layout");
  redirect(sessionHref(result.sessionId, done));
}

/** [VI] Đọc ô giờ mới. / [EN] Reads the new-time fields. */
const timeOf = (form: FormData) => ({
  date: field(form, "date"),
  start: field(form, "start"),
  duration: field(form, "duration"),
  room: field(form, "room"),
});

/**
 * [VI] Báo nghỉ một buổi. / [EN] Cancels a session.
 * @req 3E
 */
export async function cancelSessionAction(
  previous: ScheduleFormState,
  form: FormData,
): Promise<ScheduleFormState> {
  const session = await requireSession();
  return runScheduleAction(
    previous,
    "cancel",
    () =>
      cancelSession(scheduleRuntime(), session, {
        sessionId: field(form, "sessionId"),
        reason: field(form, "reason"),
      }),
    "nghi",
  );
}

/**
 * [VI] Dời một buổi sang giờ khác; `acceptClashes=1` (nút "Vẫn lưu") thì lưu dù trùng.
 * [EN] Moves a session; `acceptClashes=1` (the "Save anyway" button) saves despite clashes.
 * @req 3E, S
 */
export async function moveSessionAction(
  previous: ScheduleFormState,
  form: FormData,
): Promise<ScheduleFormState> {
  const session = await requireSession();
  return runScheduleAction(
    previous,
    "move",
    () =>
      moveSession(scheduleRuntime(), session, {
        sessionId: field(form, "sessionId"),
        time: timeOf(form),
        acceptClashes: field(form, "acceptClashes") === "1",
      }),
    "doi",
  );
}

/**
 * [VI] Xếp buổi dạy bù cho buổi đã báo nghỉ, rồi mở trang buổi bù.
 * [EN] Schedules a make-up for a cancelled session, then opens the make-up's page.
 * @req 3E
 */
export async function scheduleMakeupAction(
  previous: ScheduleFormState,
  form: FormData,
): Promise<ScheduleFormState> {
  const session = await requireSession();
  return runScheduleAction(
    previous,
    "makeup",
    () =>
      scheduleMakeup(scheduleRuntime(), session, {
        sessionId: field(form, "sessionId"),
        time: timeOf(form),
        acceptClashes: field(form, "acceptClashes") === "1",
      }),
    "bu",
  );
}
