/**
 * [VI] Server action của điểm danh (3F, G2-06): lưu điểm danh (GV), xác nhận một hoặc nhiều buổi, bỏ xác nhận (Chủ TT,
 *      Giáo vụ). Mọi kiểm tra thật (quyền, giờ buổi, đủ HV, đã xác nhận chưa) nằm trong module attendance; ở đây chỉ đọc
 *      form, gọi service, xong thì về trang kèm `xong=...`. Không ghi dữ liệu điểm danh vào log.
 * [EN] Attendance server actions (3F, G2-06): save attendance (teachers), confirm one or many sessions, unconfirm
 *      (owners, staff). Every real check (rights, session time, full roster, confirmation) lives in the attendance
 *      module; this file reads the form, calls the service, then redirects with `xong=...`. No attendance data is
 *      logged.
 * @req 3F
 */
"use server";
import {
  attendanceRuntime,
  confirmSessions,
  saveAttendance,
  unconfirmSession,
} from "@ttt/domain/attendance";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { attendanceHref, CONFIRM_PAGE, type AttendanceFailureReason } from "./attendance-messages";
import { TIMETABLE_PAGE } from "./schedule-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái chung của form điểm danh. / [EN] Shared attendance form state. */
export interface AttendanceFormState {
  attempt: number;
  failure?: AttendanceFailureReason;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

const MARK_PREFIX = "mark:";

/** [VI] Đọc các ô `mark:<mã HV>`. / [EN] Reads the `mark:<student id>` fields. */
function marksOf(form: FormData) {
  return [...form.entries()].flatMap(([key, value]) =>
    key.startsWith(MARK_PREFIX) && typeof value === "string"
      ? [{ studentId: key.slice(MARK_PREFIX.length), status: value }]
      : [],
  );
}

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] attendance ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/** [VI] Làm mới các trang có số liệu điểm danh. / [EN] Refreshes pages showing attendance. */
function refresh() {
  revalidatePath(TIMETABLE_PAGE, "layout");
  revalidatePath(CONFIRM_PAGE);
  revalidatePath("/");
}

/**
 * [VI] Lưu điểm danh cả buổi rồi ở lại trang điểm danh kèm lời báo. / [EN] Saves the whole session's attendance and
 *      stays on the attendance page with a notice.
 * @req 3F
 */
export async function saveAttendanceAction(
  previous: AttendanceFormState,
  form: FormData,
): Promise<AttendanceFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const sessionId = field(form, "sessionId");
  try {
    const result = await saveAttendance(attendanceRuntime(), session, {
      sessionId,
      marks: marksOf(form),
    });
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("save", error);
    return { attempt, failure: "unavailable" };
  }
  refresh();
  redirect(`${attendanceHref(sessionId)}?xong=diem-danh`);
}

/**
 * [VI] Xác nhận các buổi được chọn (ô `sessionId` lặp lại). Từ trang điểm danh thì về lại trang đó; từ trang xác nhận
 *      thì về trang xác nhận kèm số buổi đã xác nhận và bỏ qua.
 * [EN] Confirms the chosen sessions (repeated `sessionId` fields). From the attendance page it returns there; from the
 *      confirmation page it returns there with confirmed and skipped counts.
 * @req 3F, 3J
 */
export async function confirmSessionsAction(
  previous: AttendanceFormState,
  form: FormData,
): Promise<AttendanceFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const sessionIds = form.getAll("sessionId").filter((id): id is string => typeof id === "string");
  if (sessionIds.length === 0) return { attempt, failure: "empty" };
  let counts: { confirmed: number; skipped: number };
  try {
    const result = await confirmSessions(attendanceRuntime(), session, { sessionIds });
    if (!result.ok) return { attempt, failure: result.reason };
    counts = result;
  } catch (error) {
    logFailure("confirm", error);
    return { attempt, failure: "unavailable" };
  }
  refresh();
  const [only] = sessionIds;
  if (field(form, "from") === "sheet" && only) {
    redirect(`${attendanceHref(only)}?xong=xac-nhan`);
  }
  redirect(
    `${CONFIRM_PAGE}?xong=xac-nhan&so=${String(counts.confirmed)}&bo=${String(counts.skipped)}`,
  );
}

/**
 * [VI] Bỏ xác nhận một buổi để GV sửa điểm danh. / [EN] Unconfirms a session so the teacher can fix attendance.
 * @req 3F
 */
export async function unconfirmSessionAction(
  previous: AttendanceFormState,
  form: FormData,
): Promise<AttendanceFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const sessionId = field(form, "sessionId");
  try {
    const result = await unconfirmSession(attendanceRuntime(), session, { sessionId });
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("unconfirm", error);
    return { attempt, failure: "unavailable" };
  }
  refresh();
  redirect(`${attendanceHref(sessionId)}?xong=bo-xac-nhan`);
}
